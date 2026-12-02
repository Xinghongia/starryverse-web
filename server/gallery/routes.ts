import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import { writeAudit } from '../audit.js';
import {
  ApiError,
  assertCsrf,
  assertSameOrigin,
  getClientIp,
  getUserAgent,
  readBody,
  requireUser,
  type SessionContext,
} from '../api/http.js';
import { consumeRateLimit } from '../auth/rate-limit.js';
import {
  readGallerySettings,
  updateGallerySettings,
} from '../db/repositories/gallery.js';
import { methodNotAllowed, sendApiError, sendJson } from '../http/respond.js';
import { GALLERY_ENABLED } from './config.js';
import {
  GALLERY_RANGES,
  GalleryError,
  homePayload,
  listPosts,
  popularPosts,
  postDetail,
  taxonomy,
  type GalleryRange,
} from './client.js';
import { handleGalleryImage } from './image.js';
import {
  handleVideoMaster,
  handleVideoPlaylist,
  handleVideoSegment,
} from './video.js';

function rateLimit(
  key: string,
  limit: number,
  windowMs: number,
  message: string,
): void {
  const result = consumeRateLimit(key, limit, windowMs);
  if (result.allowed) return;
  throw new ApiError(
    429,
    'rate_limited',
    `${message}（${result.retryAfter} 秒后重试）`,
    result.retryAfter,
  );
}

function requireGalleryEnabled(session: SessionContext): void {
  if (session.user.gallery_nsfw !== 1) {
    throw new ApiError(403, 'gallery_disabled', '请先在个人中心开启美图频道');
  }
}

function parsePositiveInt(value: string | null): number | undefined {
  const parsed = Number.parseInt(value ?? '', 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : undefined;
}

function parseRange(value: string | null): GalleryRange {
  return GALLERY_RANGES.some((item) => item.range === value)
    ? (value as GalleryRange)
    : 'last24hours';
}

async function updateSettings(
  req: IncomingMessage,
  res: ServerResponse,
  db: DatabaseSync,
  session: SessionContext,
): Promise<void> {
  assertSameOrigin(req);
  assertCsrf(req, session.session);
  rateLimit(
    `gallery:settings:${session.user.id}`,
    20,
    60 * 1000,
    '设置操作太频繁',
  );
  const body = await readBody(req, 8 * 1024);
  const changes: { enabled?: boolean; ageConfirmedAt?: number } = {};
  if (body.enabled !== undefined) {
    if (typeof body.enabled !== 'boolean') {
      throw new ApiError(400, 'invalid_enabled', '开关参数不正确');
    }
    changes.enabled = body.enabled;
  }
  if (changes.enabled === undefined) {
    throw new ApiError(400, 'no_changes', '没有需要修改的设置');
  }
  if (changes.enabled === true) {
    if (body.ageConfirmed !== true) {
      throw new ApiError(400, 'age_required', '请先确认已满 18 岁');
    }
    changes.ageConfirmedAt = Date.now();
  }
  updateGallerySettings(db, session.user.id, changes);
  writeAudit(db, {
    actorUserId: session.user.id,
    actorUsername: session.user.username,
    action: 'gallery.settings',
    targetType: 'user',
    targetId: session.user.id,
    ip: getClientIp(req),
    userAgent: getUserAgent(req),
    metadata: { enabled: changes.enabled },
  });
  sendJson(res, 200, {
    ok: true,
    gallery: readGallerySettings(db, session.user.id),
  });
}

async function handleJson(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  db: DatabaseSync,
  route: string,
): Promise<void> {
  const method = (req.method ?? 'GET').toUpperCase();
  if (route === '/settings') {
    if (method !== 'POST') {
      methodNotAllowed(res, 'POST');
      return;
    }
    const session = requireUser(req, db);
    await updateSettings(req, res, db, session);
    return;
  }

  const session = requireUser(req, db);
  requireGalleryEnabled(session);

  if (route === '/home') {
    if (method !== 'GET') {
      methodNotAllowed(res, 'GET');
      return;
    }
    rateLimit(
      `gallery:home:${session.user.id}`,
      60,
      60 * 1000,
      '刷新太频繁',
    );
    sendJson(res, 200, await homePayload());
    return;
  }

  if (route === '/taxonomy') {
    if (method !== 'GET') {
      methodNotAllowed(res, 'GET');
      return;
    }
    rateLimit(
      `gallery:taxonomy:${session.user.id}`,
      30,
      60 * 1000,
      '刷新太频繁',
    );
    sendJson(res, 200, await taxonomy());
    return;
  }

  if (route === '/posts') {
    if (method !== 'GET') {
      methodNotAllowed(res, 'GET');
      return;
    }
    rateLimit(
      `gallery:list:${session.user.id}`,
      120,
      60 * 1000,
      '翻页太频繁',
    );
    const sort = url.searchParams.get('sort');
    if (sort === 'popular') {
      const range = parseRange(url.searchParams.get('range'));
      const items = await popularPosts(range, 50);
      sendJson(res, 200, {
        items,
        page: 1,
        perPage: items.length,
        totalPages: 1,
        total: items.length,
      });
      return;
    }
    const page = Number.parseInt(url.searchParams.get('page') ?? '1', 10);
    const perPage = Number.parseInt(
      url.searchParams.get('perPage') ?? '20',
      10,
    );
    const result = await listPosts({
      page,
      perPage,
      category: parsePositiveInt(url.searchParams.get('category')),
      tag: parsePositiveInt(url.searchParams.get('tag')),
      search: (url.searchParams.get('search') ?? '').trim() || undefined,
    });
    sendJson(res, 200, result);
    return;
  }

  const postMatch = /^\/posts\/(\d{1,20})$/.exec(route);
  if (postMatch) {
    if (method !== 'GET') {
      methodNotAllowed(res, 'GET');
      return;
    }
    rateLimit(
      `gallery:post:${session.user.id}`,
      120,
      60 * 1000,
      '打开太频繁',
    );
    sendJson(res, 200, await postDetail(Number(postMatch[1])));
    return;
  }

  const videoMatch = /^\/video\/(\d{1,20})\/(master\.m3u8|playlist|segment)$/.exec(
    route,
  );
  if (videoMatch) {
    if (method !== 'GET' && method !== 'HEAD') {
      methodNotAllowed(res, 'GET, HEAD');
      return;
    }
    rateLimit(
      `gallery:video:${session.user.id}`,
      240,
      60 * 1000,
      '视频请求太频繁',
    );
    const postId = Number(videoMatch[1]);
    const kind = videoMatch[2];
    if (kind === 'master.m3u8') {
      await handleVideoMaster(res, postId);
      return;
    }
    const encoded = url.searchParams.get('u') ?? '';
    if (kind === 'playlist') {
      await handleVideoPlaylist(res, postId, encoded);
      return;
    }
    await handleVideoSegment(req, res, encoded);
    return;
  }

  sendApiError(res, 404, 'not_found', '接口不存在');
}

export async function handleGallery(
  req: IncomingMessage,
  res: ServerResponse,
  db: DatabaseSync,
): Promise<void> {
  if (!GALLERY_ENABLED) {
    sendApiError(res, 404, 'not_found', '美图频道未启用');
    return;
  }
  const url = new URL(req.url ?? '/', 'http://localhost');
  const route = url.pathname.replace(/^\/api\/gallery/, '');
  try {
    if (route === '/image') {
      const session = requireUser(req, db);
      requireGalleryEnabled(session);
      await handleGalleryImage(req, res, url);
      return;
    }
    await handleJson(req, res, url, db, route);
  } catch (error) {
    if (error instanceof ApiError) {
      if (error.retryAfter) {
        res.setHeader('retry-after', String(error.retryAfter));
      }
      sendApiError(res, error.status, error.code, error.message);
      return;
    }
    if (error instanceof GalleryError) {
      const status =
        error.status === 401 || error.status === 403 || error.status === 410
          ? 502
          : error.status;
      sendApiError(res, status, error.code, error.message);
      return;
    }
    console.error('gallery request failed', error);
    if (!res.headersSent) {
      sendApiError(
        res,
        500,
        'internal_error',
        '美图服务开小差了，请稍后再试',
      );
    } else {
      res.destroy();
    }
  }
}
