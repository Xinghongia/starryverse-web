/**
 * 短剧剧评 / 回复。
 *
 * 和番茄小说的书评/段评共用同一条上游：
 *   POST /novel/commentapi/comment/list/{seriesId}/v1/
 *   POST /novel/commentapi/reply/list/{commentId}/v1/
 * 剧评的 group_id 是剧集 id、group_type=Book(1)、comment_source=1、
 * comment_type=2、server_channel=34；回复用 comment_source=501、
 * group_type=1、server_channel=34。只读，不点赞、不发评。
 */

import type { FanqieClient } from '../upstream/client.js';
import { DRAGON_UA, reading724 } from '../endpoints/discover.js';
import {
  normalizeCommentReply,
  normalizeParagraphComment,
  type FanqieCommentReplyPage,
  type FanqieReview,
} from '../endpoints/comments.js';
import { asArray, asObject, int, str, type JsonObject } from '../endpoints/util.js';

const HOST = 'https://api5-normal-sinfonlineb.fqnovel.com';
const COMMENT_PATH = '/novel/commentapi/comment/list/';
const REPLY_PATH = '/novel/commentapi/reply/list/';

const JSON_HEADERS = {
  'user-agent': DRAGON_UA,
  'content-type': 'application/json; charset=utf-8',
};

export interface PlayletCommentPage {
  items: FanqieReview[];
  total: number;
  scoreCount: number;
  context: string;
  hasMore: boolean;
  nextOffset: number;
  /** 剧评翻页用 cursor，不是 offset。 */
  nextCursor: string;
}

function toReview(value: unknown): FanqieReview | null {
  const entry = asObject(value);
  if (!entry) return null;
  // 剧评条目形状和段评一样：data_list[i].comment。
  const base = normalizeParagraphComment(entry.comment);
  if (!base) return null;
  return {
    id: base.id,
    text: base.text,
    // 剧评没有书评那种评分和阅读时长。
    score: 0,
    diggCount: base.diggCount,
    replyCount: base.replyCount,
    readSeconds: 0,
    createdAt: base.createdAt,
    userId: base.userId,
    userName: base.userName,
    userAvatar: base.userAvatar,
    isAuthor: base.isAuthor,
  };
}

export async function getPlayletComments(
  client: FanqieClient,
  seriesId: string,
  options: { cursor?: string; count?: number; sort?: number } = {},
): Promise<PlayletCommentPage> {
  const cursor = options.cursor ?? '';
  const body: JsonObject = {
    business_param: {
      book_id: seriesId,
      need_count: cursor === '',
    },
    comment_source: 1,
    comment_type: 2,
    count: options.count ?? 10,
    group_id: seriesId,
    group_type: 1,
    server_channel: 34,
    // 1=最热/综合，3=最新。
    sort: options.sort === 3 ? 3 : 1,
  };
  if (cursor) body.cursor = cursor;
  const { data } = await client.json<JsonObject>(
    `${HOST}${COMMENT_PATH}${encodeURIComponent(seriesId)}/v1/?${reading724({}).toString()}`,
    {
      method: 'POST',
      body: new TextEncoder().encode(JSON.stringify(body)),
      headers: JSON_HEADERS,
    },
  );
  const code = int(data.code, 0);
  if (code !== 0 && code !== 200) {
    return {
      items: [],
      total: 0,
      scoreCount: 0,
      context: '',
      hasMore: false,
      nextOffset: 0,
      nextCursor: '',
    };
  }
  const root = asObject(data.data) ?? data;
  const info = asObject(root.common_list_info);
  const items = asArray(root.data_list)
    .map((entry) => toReview(entry))
    .filter((entry): entry is FanqieReview => Boolean(entry));
  const total = int(info?.total);
  return {
    items,
    total,
    scoreCount: 0,
    context: total > 0 ? `${total} 条剧评` : '',
    hasMore: info?.has_more === true,
    nextOffset: 0,
    nextCursor: str(info?.cursor),
  };
}

export async function getPlayletCommentReplies(
  client: FanqieClient,
  seriesId: string,
  commentId: string,
  options: { cursor?: string; count?: number } = {},
): Promise<FanqieCommentReplyPage> {
  const cursor = options.cursor ?? '';
  const body: JsonObject = {
    business_param: {
      book_id: seriesId,
      need_count: true,
      real_level: 3,
    },
    comment_id: commentId,
    comment_source: 501,
    comment_type: 2,
    count: options.count ?? 20,
    group_id: seriesId,
    group_type: 1,
    server_channel: 34,
  };
  if (cursor) body.cursor = cursor;
  const { data } = await client.json<JsonObject>(
    `${HOST}${REPLY_PATH}${encodeURIComponent(commentId)}/v1/?${reading724({}).toString()}`,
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
    .filter((entry) => entry !== null);
  return {
    items,
    total: int(info?.total),
    hasMore: info?.has_more === true,
    cursor: str(info?.cursor),
  };
}
