import type { FanqieClient } from '../upstream/client.js';
import { DRAGON_UA, reading724 } from './discover.js';
import { asArray, asObject, int, str, type JsonObject } from './util.js';

const HOST = 'https://api5-normal-sinfonlineb.fqnovel.com';
const REVIEW_HOST = 'https://api3-normal-sinfonlineb.fqnovel.com';
const REVIEW_PATH = '/reading/ugc/novel_comment/book/v/';
const IDEA_PATH = '/novel/commentapi/idea/list/';
const COMMENT_PATH = '/novel/commentapi/comment/list/';
const COMMENT_REPLIES_PATH = '/novel/commentapi/reply/list/';

const JSON_HEADERS = {
  'user-agent': DRAGON_UA,
  'content-type': 'application/json; charset=utf-8',
};

export interface FanqieReview {
  id: string;
  text: string;
  score: number;
  diggCount: number;
  replyCount: number;
  readSeconds: number;
  createdAt: number;
  userId: string;
  userName: string;
  userAvatar: string;
  isAuthor: boolean;
}

export interface FanqieReviewPage {
  items: FanqieReview[];
  total: number;
  scoreCount: number;
  context: string;
  hasMore: boolean;
  nextOffset: number;
}

export interface FanqieParagraphIdea {
  index: number;
  count: number;
  userCount: number;
  isAuthor: boolean;
}

export interface FanqieChapterIdeas {
  itemVersion: string;
  paragraphs: FanqieParagraphIdea[];
}

export interface FanqieParagraphComment {
  id: string;
  text: string;
  diggCount: number;
  replyCount: number;
  createdAt: number;
  userId: string;
  userName: string;
  userAvatar: string;
  isAuthor: boolean;
}

export interface FanqieParagraphCommentPage {
  items: FanqieParagraphComment[];
  total: number;
  hasMore: boolean;
  cursor: string;
}

export interface FanqieCommentReply {
  id: string;
  text: string;
  diggCount: number;
  replyCount: number;
  createdAt: number;
  userId: string;
  userName: string;
  userAvatar: string;
  isAuthor: boolean;
  /** 上游顺手带回来的子回复预览；完整子回复仍走同一个接口。 */
  subReplies: FanqieCommentReply[];
}

export interface FanqieCommentReplyPage {
  items: FanqieCommentReply[];
  total: number;
  hasMore: boolean;
  cursor: string;
}

function toMillis(value: unknown): number {
  const raw = int(value);
  if (raw <= 0) return 0;
  return raw > 100_000_000_000 ? raw : raw * 1000;
}

function httpsUrl(value: string): string {
  return value.startsWith('http://') ? `https://${value.slice(7)}` : value;
}

export function normalizeReview(value: unknown): FanqieReview | null {
  const review = asObject(value);
  if (!review) return null;
  const text = str(review.text);
  if (!text) return null;
  const user = asObject(review.user_info);
  const base = asObject(user?.base_info) ?? user;
  return {
    id: str(review.comment_id),
    text,
    score: int(review.score),
    diggCount: int(review.digg_count),
    replyCount: int(review.reply_count, int(review.reply_cnt)),
    readSeconds: int(review.read_duration),
    createdAt: toMillis(review.create_timestamp),
    userId: str(base?.user_id) || str(user?.user_id),
    userName: str(base?.user_name) || str(user?.user_name),
    userAvatar: httpsUrl(
      str(base?.user_avatar) || str(user?.user_avatar),
    ),
    isAuthor: user?.is_author === true,
  };
}

export async function getBookReviews(
  client: FanqieClient,
  bookId: string,
  offset = 0,
  count = 10,
): Promise<FanqieReviewPage> {
  const params = new URLSearchParams({
    app_name: 'novelapp',
    channel: '0',
    book_id: bookId,
    device_type: 'Honor10',
    aid: '1967',
    version_name: '5.1.5.32',
    count: String(count),
    os_version: '9.3.5',
    device_platform: 'android',
    version_code: '515',
    device_id: '{device_id}',
    offset: String(offset),
  });
  const { data } = await client.json<JsonObject>(
    `${REVIEW_HOST}${REVIEW_PATH}?${params.toString()}`,
    { headers: { 'user-agent': DRAGON_UA } },
  );
  const root = asObject(data.data) ?? data;
  const items = asArray(root.comment)
    .map((entry) => normalizeReview(entry))
    .filter((entry): entry is FanqieReview => Boolean(entry));
  return {
    items,
    total: int(root.comment_cnt),
    scoreCount: int(root.score_cnt),
    context: str(root.context),
    hasMore: root.has_more === true,
    nextOffset: int(root.next_offset, offset + items.length),
  };
}

export async function getChapterIdeas(
  client: FanqieClient,
  chapterId: string,
  version = '',
): Promise<FanqieChapterIdeas> {
  const body: JsonObject = {
    comment_source: 3,
    compliance_status: 0,
    item_id: chapterId,
    server_channel: 7,
  };
  if (version) body.item_version = version;
  const { data } = await client.json<JsonObject>(
    `${HOST}${IDEA_PATH}${encodeURIComponent(chapterId)}/v1/?${reading724({}).toString()}`,
    {
      method: 'POST',
      body: new TextEncoder().encode(JSON.stringify(body)),
      headers: JSON_HEADERS,
    },
  );
  const code = int(data.code, 0);
  if (code !== 0 && code !== 200) {
    return { itemVersion: version, paragraphs: [] };
  }
  const root = asObject(data.data) ?? data;
  const buckets = asObject(root.data);
  const paragraphs: FanqieParagraphIdea[] = [];
  for (const [key, value] of Object.entries(buckets ?? {})) {
    const index = Number.parseInt(key, 10);
    const idea = asObject(value);
    if (!Number.isFinite(index) || !idea) continue;
    const count = int(idea.count);
    if (count <= 0) continue;
    paragraphs.push({
      index,
      count,
      userCount: int(idea.user_count),
      isAuthor: idea.is_author_comment === true,
    });
  }
  paragraphs.sort((left, right) => left.index - right.index);
  return {
    itemVersion: str(root.item_version) || version,
    paragraphs,
  };
}

export function normalizeParagraphComment(
  value: unknown,
): FanqieParagraphComment | null {
  const comment = asObject(value);
  if (!comment) return null;
  const common = asObject(comment.common);
  const content = asObject(common?.content);
  const text = str(content?.text);
  if (!text) return null;
  const user = asObject(common?.user_info);
  const base = asObject(user?.base_info) ?? user;
  const tag = asObject(user?.user_tag);
  const stat = asObject(comment.stat) ?? asObject(value);
  return {
    id: str(comment.comment_id),
    text,
    diggCount: int(stat?.digg_count),
    replyCount: int(stat?.reply_count),
    createdAt: toMillis(common?.create_timestamp),
    userId: str(base?.user_id) || str(user?.user_id),
    userName: str(base?.user_name) || str(user?.user_name),
    userAvatar: httpsUrl(str(base?.user_avatar) || str(user?.user_avatar)),
    isAuthor: tag?.is_author === true,
  };
}

async function fetchParagraphComments(
  client: FanqieClient,
  bookId: string,
  chapterId: string,
  version: string,
  paraIndex: number,
  cursor: string,
  count: number,
  serverChannel: number,
): Promise<FanqieParagraphCommentPage> {
  const body: JsonObject = {
    business_param: {
      book_id: bookId,
      comment_sort_debug: false,
      end_offset_time: 0,
      fold_type: 1,
      item_count: 0,
      item_version: version,
      max_item_count: 0,
      need_danmaku_occlusion_face_data: false,
      para_index: paraIndex,
      playlet_item_duration: 0,
      read_item_count: 0,
      req_type: 0,
      start_offset_time: 0,
      need_count: cursor === '',
    },
    comment_source: 2,
    comment_type: 1,
    count,
    group_id: chapterId,
    group_type: 15,
    server_channel: serverChannel,
    sort: 1,
  };
  if (cursor) body.cursor = cursor;
  const { data } = await client.json<JsonObject>(
    `${HOST}${COMMENT_PATH}${encodeURIComponent(chapterId)}/v1/?${reading724({}).toString()}`,
    {
      method: 'POST',
      body: new TextEncoder().encode(JSON.stringify(body)),
      headers: JSON_HEADERS,
    },
  );
  const code = int(data.code, 0);
  if (code !== 0 && code !== 200) {
    return { items: [], total: 0, hasMore: false, cursor: '' };
  }
  const root = asObject(data.data) ?? data;
  const info = asObject(root.common_list_info);
  const items = asArray(root.data_list)
    .map((entry) => normalizeParagraphComment(asObject(entry)?.comment))
    .filter((entry): entry is FanqieParagraphComment => Boolean(entry));
  return {
    items,
    total: int(info?.total),
    hasMore: info?.has_more === true,
    cursor: str(info?.cursor),
  };
}

/**
 * 段评正文。上游的 `server_channel` 会变：目前 0 能对上段评数，
 * 旧版 fqapp 记录过 38/39；首页先试 0，再退回 38、39，避免换版后整段空白。
 */
export async function getParagraphComments(
  client: FanqieClient,
  bookId: string,
  chapterId: string,
  options: {
    paraIndex: number;
    version?: string;
    cursor?: string;
    count?: number;
  },
): Promise<FanqieParagraphCommentPage> {
  const cursor = options.cursor ?? '';
  const count = options.count ?? 20;
  const channels = cursor ? [0] : [0, 38, 39];
  let last: FanqieParagraphCommentPage = {
    items: [],
    total: 0,
    hasMore: false,
    cursor: '',
  };
  for (const channel of channels) {
    last = await fetchParagraphComments(
      client,
      bookId,
      chapterId,
      options.version ?? '',
      options.paraIndex,
      cursor,
      count,
      channel,
    );
    if (last.items.length > 0 || last.total > 0 || last.hasMore) return last;
  }
  return last;
}

export function normalizeCommentReply(
  value: unknown,
  depth = 0,
): FanqieCommentReply | null {
  const reply = asObject(value);
  if (!reply) return null;
  const common = asObject(reply.Common) ?? asObject(reply.common);
  const content = asObject(common?.content);
  const text = str(content?.text);
  if (!text) return null;
  const user = asObject(common?.user_info);
  const base = asObject(user?.base_info) ?? user;
  const tag = asObject(user?.user_tag);
  const stat = asObject(reply.stat);
  const subReplies =
    depth < 3
      ? asArray(reply.sub_reply)
          .map((entry) => normalizeCommentReply(entry, depth + 1))
          .filter((entry): entry is FanqieCommentReply => Boolean(entry))
      : [];
  return {
    id: str(reply.reply_id),
    text,
    diggCount: int(stat?.digg_count),
    replyCount: int(stat?.reply_count),
    createdAt: toMillis(common?.create_timestamp),
    userId: str(base?.user_id) || str(user?.user_id),
    userName: str(base?.user_name) || str(user?.user_name),
    userAvatar: httpsUrl(str(base?.user_avatar) || str(user?.user_avatar)),
    isAuthor: tag?.is_author === true,
    subReplies,
  };
}

/**
 * 书评回复 `comment_source=501, comment_type=2`；
 * 段评回复 `comment_source=503, comment_type=1`。两者都走同一条 reply/list。
 * 把回复 id 再传给 comment_id 也能取到它的子回复。
 */
export async function getCommentReplies(
  client: FanqieClient,
  options: {
    bookId: string;
    groupId: string;
    commentId: string;
    commentSource: number;
    commentType: number;
    cursor?: string;
    count?: number;
  },
): Promise<FanqieCommentReplyPage> {
  const cursor = options.cursor ?? '';
  const body: JsonObject = {
    business_param: {
      book_id: options.bookId,
      need_count: true,
    },
    comment_id: options.commentId,
    comment_source: options.commentSource,
    comment_type: options.commentType,
    count: options.count ?? 20,
    group_id: options.groupId,
    group_type: 1,
  };
  if (cursor) body.cursor = cursor;
  const { data } = await client.json<JsonObject>(
    `${HOST}${COMMENT_REPLIES_PATH}${encodeURIComponent(options.commentId)}/v1/?${reading724({}).toString()}`,
    {
      method: 'POST',
      body: new TextEncoder().encode(JSON.stringify(body)),
      headers: JSON_HEADERS,
    },
  );
  const code = int(data.code, 0);
  if (code !== 0 && code !== 200) {
    return { items: [], total: 0, hasMore: false, cursor: '' };
  }
  const root = asObject(data.data) ?? data;
  const info =
    asObject(root.comment_list_info) ?? asObject(root.common_list_info);
  const items = asArray(root.reply_list)
    .map((entry) => normalizeCommentReply(entry))
    .filter((entry): entry is FanqieCommentReply => Boolean(entry));
  return {
    items,
    total: int(info?.total),
    hasMore: info?.has_more === true,
    cursor: str(info?.cursor),
  };
}
