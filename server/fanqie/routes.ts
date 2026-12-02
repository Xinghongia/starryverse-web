import type { IncomingMessage, ServerResponse } from 'node:http';
import { fanqieEnabled } from './config.js';
import { FanqieError, errorMessage } from './errors.js';
import {
  getBookDetail,
  getChapterContent,
  getDirectory,
  searchNovels,
} from './endpoints/novel.js';
import {
  getCategories,
  getGuessFeed,
  getHome,
  getHotSearch,
  getRankBoard,
  getRankCatalog,
} from './endpoints/discover.js';
import {
  getBookReviews,
  getChapterIdeas,
  getCommentReplies,
  getParagraphComments,
} from './endpoints/comments.js';
import { getAuthorProfile } from './endpoints/author.js';
import { getUserAvatars } from './endpoints/users.js';
import {
  getAudioHome,
  getAudioRank,
  getAudioStream,
  getAudioTimeline,
  getAudioTimepoint,
  getAudioTones,
} from './endpoints/audio.js';
import { serveAudio } from './audio/serve.js';
import {
  getDramaCellId,
  getDramaDetail,
  getDramaFeed,
  getDramaPage,
  getDramaPool,
  getDramaRelated,
  searchDramas,
  type DramaKind,
} from './drama/endpoints.js';
import {
  dramaPlaybackCapabilities,
  warmDramaMedia,
  type DramaFormat,
} from './drama/playback.js';
import {
  getPlayletCommentReplies,
  getPlayletComments,
} from './drama/comments.js';
import { serveDramaStream } from './drama/serve.js';
import { getFanqieClient, getFanqiePool } from './service.js';
import {
  methodNotAllowed,
  sendApiError,
  sendJson,
} from '../http/respond.js';

const ID_PATTERN = /^\d{1,24}$/;
const COMMENT_ID_PATTERN = /^[0-9a-zA-Z_-]{1,64}$/;

function parseInteger(
  value: string | null,
  fallback: number,
  min: number,
  max: number,
): number {
  const parsed = Number.parseInt(value ?? '', 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

function decodeSegment(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return '';
  }
}

async function route(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
): Promise<void> {
  if (!fanqieEnabled()) {
    sendApiError(res, 503, 'fanqie_disabled', '番茄模块未启用');
    return;
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    methodNotAllowed(res, 'GET, HEAD');
    return;
  }

  const parts = url.pathname
    .replace(/^\/fanqie\/?/, '')
    .split('/')
    .filter(Boolean)
    .map(decodeSegment);

  if (parts.length === 0 || (parts.length === 1 && parts[0] === 'health')) {
    const status = await getFanqiePool().status();
    sendJson(res, 200, { ok: true, ...status }, 0);
    return;
  }

  if (parts[0] === 'home') {
    const tab = parseInteger(url.searchParams.get('tab'), 2, 0, 2);
    const offset = parseInteger(url.searchParams.get('offset'), 0, 0, 100_000);
    const sessionId = (url.searchParams.get('session_id') ?? '').slice(0, 200);
    const home = await getHome(getFanqieClient(), tab, offset, sessionId);
    sendJson(res, 200, home, offset === 0 ? 300 : 30);
    return;
  }

  if (parts[0] === 'guess') {
    const offset = parseInteger(url.searchParams.get('offset'), 0, 0, 100_000);
    const pages = parseInteger(url.searchParams.get('pages'), 2, 1, 3);
    const feed = await getGuessFeed(getFanqieClient(), offset, pages);
    sendJson(res, 200, feed, 60);
    return;
  }

  if (parts[0] === 'categories') {
    const tab = parseInteger(url.searchParams.get('tab'), 1, 1, 4);
    const categories = await getCategories(getFanqieClient(), tab);
    sendJson(res, 200, categories, 600);
    return;
  }

  if (parts[0] === 'ranks') {
    if (parts.length === 1) {
      const catalog = await getRankCatalog(getFanqieClient());
      sendJson(res, 200, catalog, 300);
      return;
    }
    const rankId = parts[1]!;
    if (!ID_PATTERN.test(rankId)) {
      sendApiError(res, 400, 'invalid_rank_id', '榜单编号不正确');
      return;
    }
    const algo = parseInteger(url.searchParams.get('algo'), 101, 0, 100_000);
    const category = parseInteger(
      url.searchParams.get('category'),
      0,
      0,
      1_000_000,
    );
    const offset = parseInteger(url.searchParams.get('offset'), 0, 0, 100_000);
    const limit = parseInteger(url.searchParams.get('limit'), 20, 1, 50);
    const board = await getRankBoard(getFanqieClient(), {
      rankId,
      algo,
      category,
      offset,
      limit,
    });
    sendJson(res, 200, board, 180);
    return;
  }

  if (parts[0] === 'drama') {
    if (parts[1] === 'feed' && parts.length === 2) {
      const kindRaw = url.searchParams.get('kind') ?? 'video';
      const kind: DramaKind = kindRaw === 'manju' ? 'manju' : 'video';
      const offset = parseInteger(url.searchParams.get('offset'), 0, 0, 100_000);
      const sessionId = (url.searchParams.get('session_id') ?? '').slice(0, 200);
      const page = await getDramaFeed(getFanqieClient(), kind, offset, sessionId);
      sendJson(res, 200, page, offset === 0 ? 120 : 30);
      return;
    }
    if (parts[1] === 'page' && parts.length === 2) {
      const kindRaw = url.searchParams.get('kind') ?? 'video';
      const kind: DramaKind = kindRaw === 'manju' ? 'manju' : 'video';
      const page = parseInteger(url.searchParams.get('page'), 1, 1, 100_000);
      const size = parseInteger(url.searchParams.get('size'), 30, 1, 30);
      const result = await getDramaPage(getFanqieClient(), kind, page, size);
      sendJson(res, 200, result, 60);
      return;
    }
    if (parts[1] === 'pool' && parts.length === 2) {
      const kindRaw = url.searchParams.get('kind') ?? 'video';
      const kind: DramaKind = kindRaw === 'manju' ? 'manju' : 'video';
      const pages = parseInteger(url.searchParams.get('pages'), 24, 1, 24);
      const pool = await getDramaPool(getFanqieClient(), kind, pages);
      sendJson(res, 200, pool, 300);
      return;
    }
    if (parts[1] === 'search' && parts.length === 2) {
      const query = (url.searchParams.get('q') ?? '').trim();
      if (!query) {
        sendApiError(res, 400, 'missing_query', '请输入搜索关键词');
        return;
      }
      if (query.length > 80) {
        sendApiError(res, 400, 'query_too_long', '搜索关键词太长');
        return;
      }
      const offset = parseInteger(url.searchParams.get('offset'), 0, 0, 100_000);
      const count = parseInteger(url.searchParams.get('count'), 10, 1, 30);
      const result = await searchDramas(getFanqieClient(), query, offset, count);
      sendJson(res, 200, result, 30);
      return;
    }
    if (parts[1] === 'capabilities' && parts.length === 2) {
      const capabilities = await dramaPlaybackCapabilities();
      const cellId = await getDramaCellId();
      sendJson(res, 200, { ...capabilities, cellId }, 0);
      return;
    }
    if (parts[1] === 'warm' && parts.length === 2) {
      const vid = url.searchParams.get('vid') ?? '';
      const qualityRaw = url.searchParams.get('quality') ?? '720p';
      const formatRaw = url.searchParams.get('format') ?? 'auto';
      if (!ID_PATTERN.test(vid)) {
        sendApiError(res, 400, 'invalid_drama_vid', '剧集编号不正确');
        return;
      }
      const quality = /^\d{3,4}p?$/.test(qualityRaw) ? qualityRaw : '720p';
      const format: DramaFormat =
        formatRaw === 'h264' || formatRaw === 'hevc' ? formatRaw : 'auto';
      // 立刻返回，后台跑模型/下载/解密/转码；重复请求由 playback 内部去重。
      warmDramaMedia(vid, quality, format);
      sendJson(res, 202, { warming: true }, 0);
      return;
    }
    if (parts[1] === 'stream' && parts.length === 2) {
      const vid = url.searchParams.get('vid') ?? '';
      const qualityRaw = url.searchParams.get('quality') ?? '720p';
      const formatRaw = url.searchParams.get('format') ?? 'auto';
      if (!ID_PATTERN.test(vid)) {
        sendApiError(res, 400, 'invalid_drama_vid', '剧集编号不正确');
        return;
      }
      const quality = /^\d{3,4}p?$/.test(qualityRaw) ? qualityRaw : '720p';
      const format: DramaFormat =
        formatRaw === 'h264' || formatRaw === 'hevc' ? formatRaw : 'auto';
      await serveDramaStream(req, res, vid, quality, format);
      return;
    }
    if (parts[1] === 'series' && parts[2]) {
      const seriesId = parts[2];
      if (!ID_PATTERN.test(seriesId)) {
        sendApiError(res, 400, 'invalid_drama_id', '短剧编号不正确');
        return;
      }
      if (parts.length === 3) {
        const detail = await getDramaDetail(getFanqieClient(), seriesId);
        sendJson(res, 200, detail, 120);
        return;
      }
      if (parts[3] === 'related' && parts.length === 4) {
        const items = await getDramaRelated(getFanqieClient(), seriesId);
        sendJson(res, 200, { items }, 300);
        return;
      }
      if (parts[3] === 'comments' && parts.length === 4) {
        const cursor = (url.searchParams.get('cursor') ?? '').slice(0, 500);
        const count = parseInteger(url.searchParams.get('count'), 10, 1, 30);
        const sort =
          parseInteger(url.searchParams.get('sort'), 1, 1, 3) === 3 ? 3 : 1;
        const page = await getPlayletComments(getFanqieClient(), seriesId, {
          cursor,
          count,
          sort,
        });
        sendJson(res, 200, page, 60);
        return;
      }
      if (
        parts[3] === 'comments' &&
        parts[4] &&
        parts[5] === 'replies' &&
        parts.length === 6
      ) {
        const commentId = parts[4];
        if (!COMMENT_ID_PATTERN.test(commentId)) {
          sendApiError(res, 400, 'invalid_drama_comment_id', '剧评编号不正确');
          return;
        }
        const cursor = (url.searchParams.get('cursor') ?? '').slice(0, 500);
        const count = parseInteger(url.searchParams.get('count'), 20, 1, 50);
        const page = await getPlayletCommentReplies(
          getFanqieClient(),
          seriesId,
          commentId,
          { cursor, count },
        );
        sendJson(res, 200, page, 60);
        return;
      }
    }
  }

  if (parts[0] === 'audio') {
    if (parts[1] === 'home' && parts.length === 2) {
      const home = await getAudioHome(getFanqieClient());
      sendJson(res, 200, home, 300);
      return;
    }
    if (parts[1] === 'rank' && parts.length === 2) {
      const type = parseInteger(url.searchParams.get('type'), 1, 0, 1);
      const offset = parseInteger(url.searchParams.get('offset'), 0, 0, 10_000);
      const board = await getAudioRank(type, offset);
      sendJson(res, 200, board, 180);
      return;
    }
    if (parts[1] === 'stream' && parts.length === 2) {
      const bookId = url.searchParams.get('book') ?? '';
      const itemId = url.searchParams.get('item') ?? '';
      const toneId = url.searchParams.get('tone') ?? '0';
      if (
        !ID_PATTERN.test(bookId) ||
        !ID_PATTERN.test(itemId) ||
        !/^\d{1,20}$/.test(toneId)
      ) {
        sendApiError(res, 400, 'invalid_audio_id', '听书编号不正确');
        return;
      }
      await serveAudio(req, res, bookId, itemId, toneId);
      return;
    }
  }

  if (parts[0] === 'chapters' && parts[1]) {
    const itemId = parts[1];
    if (!ID_PATTERN.test(itemId)) {
      sendApiError(res, 400, 'invalid_chapter_id', '章节编号不正确');
      return;
    }
    if (parts[2] === 'timeline' && parts.length === 3) {
      const toneId = (url.searchParams.get('tone') ?? '0').slice(0, 20);
      if (!/^\d{1,20}$/.test(toneId)) {
        sendApiError(res, 400, 'invalid_tone_id', '音色编号不正确');
        return;
      }
      const genre = parseInteger(url.searchParams.get('genre'), 1, 1, 9);
      const timeline = await getAudioTimeline(
        getFanqieClient(),
        itemId,
        toneId,
        genre,
      );
      sendJson(res, 200, timeline, 600);
      return;
    }
  }

  if (parts[0] === 'search' && parts[1] === 'hot') {
    const hot = await getHotSearch(getFanqieClient());
    sendJson(res, 200, hot, 300);
    return;
  }

  if (parts[0] === 'search') {
    const query = (url.searchParams.get('q') ?? '').trim();
    if (!query) {
      sendApiError(res, 400, 'missing_query', '请输入搜索关键词');
      return;
    }
    if (query.length > 80) {
      sendApiError(res, 400, 'query_too_long', '搜索关键词太长');
      return;
    }
    const offset = parseInteger(url.searchParams.get('offset'), 0, 0, 100_000);
    const count = parseInteger(url.searchParams.get('count'), 10, 1, 30);
    const tabType = parseInteger(url.searchParams.get('tab_type'), 1, 1, 3);
    const result = await searchNovels(
      getFanqieClient(),
      query,
      offset,
      count,
      tabType,
    );
    sendJson(res, 200, result, 30);
    return;
  }

  if (parts[0] === 'users' && parts[1] === 'avatars') {
    const ids = (url.searchParams.get('ids') ?? '')
      .split(',')
      .map((value) => value.trim())
      .filter((value) => ID_PATTERN.test(value))
      .slice(0, 30);
    if (!ids.length) {
      sendApiError(res, 400, 'missing_ids', '缺少用户编号');
      return;
    }
    const avatars = await getUserAvatars(getFanqieClient(), ids);
    sendJson(res, 200, { avatars }, 600);
    return;
  }

  if (parts[0] === 'comments' && parts[1]) {
    const commentId = parts[1];
    if (!ID_PATTERN.test(commentId)) {
      sendApiError(res, 400, 'invalid_comment_id', '评论编号不正确');
      return;
    }
    const bookId = url.searchParams.get('book_id') ?? '';
    const groupId = url.searchParams.get('group_id') ?? bookId;
    if (!ID_PATTERN.test(bookId) || !ID_PATTERN.test(groupId)) {
      sendApiError(res, 400, 'invalid_book_id', '作品编号不正确');
      return;
    }
    const source = parseInteger(url.searchParams.get('source'), 501, 0, 9999);
    if (source !== 501 && source !== 503) {
      sendApiError(res, 400, 'invalid_comment_source', '评论来源不正确');
      return;
    }
    const type = parseInteger(
      url.searchParams.get('type'),
      source === 503 ? 1 : 2,
      1,
      2,
    );
    const cursor = (url.searchParams.get('cursor') ?? '').slice(0, 500);
    const count = parseInteger(url.searchParams.get('count'), 20, 1, 50);
    const replies = await getCommentReplies(getFanqieClient(), {
      bookId,
      groupId,
      commentId,
      commentSource: source,
      commentType: type,
      cursor,
      count,
    });
    sendJson(res, 200, replies, 60);
    return;
  }

  if (parts[0] === 'authors' && parts[1]) {
    const authorId = parts[1];
    if (!ID_PATTERN.test(authorId)) {
      sendApiError(res, 400, 'invalid_author_id', '作者编号不正确');
      return;
    }
    const profile = await getAuthorProfile(getFanqieClient(), authorId);
    sendJson(res, 200, profile, 300);
    return;
  }

  if (parts[0] === 'books' && parts[1]) {
    const bookId = parts[1];
    if (!ID_PATTERN.test(bookId)) {
      sendApiError(res, 400, 'invalid_book_id', '作品编号不正确');
      return;
    }
    if (parts.length === 2) {
      const detail = await getBookDetail(getFanqieClient(), bookId);
      sendJson(res, 200, detail, 60);
      return;
    }
    if (parts[2] === 'tones' && parts.length === 3) {
      const tones = await getAudioTones(getFanqieClient(), bookId);
      sendJson(res, 200, tones, 300);
      return;
    }
    if (parts[2] === 'audio-timepoint' && parts.length === 3) {
      const itemId = url.searchParams.get('item') ?? '';
      const toneId = url.searchParams.get('tone') ?? '0';
      if (!ID_PATTERN.test(itemId) || !/^\d{1,20}$/.test(toneId)) {
        sendApiError(res, 400, 'invalid_audio_id', '听书编号不正确');
        return;
      }
      const reqType = parseInteger(url.searchParams.get('req_type'), 3, 2, 3);
      const timepoint = await getAudioTimepoint(
        getFanqieClient(),
        bookId,
        itemId,
        toneId,
        reqType,
      );
      sendJson(res, 200, timepoint, 600);
      return;
    }
    if (parts[2] === 'audio-playinfo' && parts.length === 3) {
      const itemId = url.searchParams.get('item') ?? '';
      const toneId = url.searchParams.get('tone') ?? '0';
      if (!ID_PATTERN.test(itemId) || !/^\d{1,20}$/.test(toneId)) {
        sendApiError(res, 400, 'invalid_audio_id', '听书编号不正确');
        return;
      }
      const stream = await getAudioStream(
        getFanqieClient(),
        bookId,
        itemId,
        toneId,
      );
      sendJson(
        res,
        200,
        {
          bookId: stream.bookId,
          itemId: stream.itemId,
          toneId: stream.toneId,
          duration: stream.duration,
          size: stream.size,
          mime: stream.mime,
          encrypted: stream.encrypted,
          streamUrl: `/fanqie/audio/stream?book=${encodeURIComponent(bookId)}&item=${encodeURIComponent(itemId)}&tone=${encodeURIComponent(toneId)}`,
        },
        60,
      );
      return;
    }
    if (parts[2] === 'comments' && parts.length === 3) {
      const offset = parseInteger(url.searchParams.get('offset'), 0, 0, 100_000);
      const count = parseInteger(url.searchParams.get('count'), 10, 1, 30);
      const reviews = await getBookReviews(
        getFanqieClient(),
        bookId,
        offset,
        count,
      );
      sendJson(res, 200, reviews, 120);
      return;
    }
    if (parts[2] === 'chapters' && parts.length === 3) {
      const directory = await getDirectory(getFanqieClient(), bookId);
      sendJson(res, 200, directory, 60);
      return;
    }
    if (parts[2] === 'chapters' && parts[3]) {
      const chapterId = parts[3];
      if (!ID_PATTERN.test(chapterId)) {
        sendApiError(res, 400, 'invalid_chapter_id', '章节编号不正确');
        return;
      }
      const version = (url.searchParams.get('version') ?? '').slice(0, 200);
      if (parts[4] === 'ideas' && parts.length === 5) {
        const ideas = await getChapterIdeas(
          getFanqieClient(),
          chapterId,
          version,
        );
        sendJson(res, 200, ideas, 120);
        return;
      }
      if (parts[4] === 'paragraph-comments' && parts.length === 5) {
        const paraIndex = parseInteger(
          url.searchParams.get('para'),
          0,
          0,
          100_000,
        );
        const cursor = (url.searchParams.get('cursor') ?? '').slice(0, 500);
        const count = parseInteger(url.searchParams.get('count'), 20, 1, 30);
        const page = await getParagraphComments(
          getFanqieClient(),
          bookId,
          chapterId,
          { paraIndex, version, cursor, count },
        );
        sendJson(res, 200, page, 60);
        return;
      }
      const content = await getChapterContent(getFanqieClient(), chapterId);
      sendJson(res, 200, content, 300);
      return;
    }
  }

  sendApiError(res, 404, 'not_found', '接口不存在');
}

export async function handleFanqie(
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  const url = new URL(req.url ?? '/fanqie', 'http://localhost');
  try {
    await route(req, res, url);
  } catch (error) {
    if (res.headersSent || res.writableEnded) {
      res.destroy();
      return;
    }
    if (error instanceof FanqieError) {
      sendApiError(res, error.status, error.code, error.message);
      return;
    }
    console.error(`fanqie route failed: ${errorMessage(error)}`);
    sendApiError(res, 502, 'fanqie_failed', '番茄接口暂时不可用');
  }
}
