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
import {
  credentialsSaved,
  removeUpstreamCredentials,
  saveUpstreamCredentials,
} from '../api/upstream-credentials.js';
import { consumeRateLimit } from '../auth/rate-limit.js';
import { decryptJson, encryptJson } from '../auth/crypto.js';
import { getDatabase, withTransaction } from '../db/database.js';
import {
  applyCollectionChange,
  findCollectionItem,
} from '../db/repositories/collections.js';
import {
  deleteJmLink,
  findJmLinkByUpstreamId,
  getJmLink,
  readMangaSettings,
  setJmStatus,
  toPublicJmLink,
  updateMangaSettings,
  upsertJmLink,
  type JmLinkRow,
} from '../db/repositories/jm.js';
import { methodNotAllowed, sendApiError, sendJson } from '../http/respond.js';
import {
  JM_API_HOSTS,
  JM_API_HOSTS_LOCKED,
  JM_ENABLED,
  isTrustedJmApiOrigin,
  normalizeJmOrigin,
  normalizeJmShunt,
} from './config.js';
import { JmError, jmLogin, sanitizeJmCookies } from './client.js';
import { handleJmWebRoute } from './web.js';
import {
  jmAlbum,
  jmCategories,
  jmCategoryList,
  jmChapter,
  jmDaily,
  jmDailyCheck,
  jmDeleteOfficialFavorite,
  jmDeleteOfficialHistory,
  jmHome,
  jmHomeList,
  jmImportFavorites,
  jmImportHistory,
  jmOfficialFavorites,
  jmOfficialHistory,
  jmSearch,
  jmWeek,
  jmWeekList,
  jmWritebackFavorite,
  type JmSession,
} from './api.js';
import { handleJmImage } from './image.js';
import type { JmFavoriteItem, JmHistoryItem } from './normalize.js';

const TOMBSTONE_TTL_MS = 180 * 24 * 60 * 60 * 1000;
const LOGIN_BODY_LIMIT = 16 * 1024;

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

function mangaPayload(db: DatabaseSync, userId: number): Record<string, unknown> {
  return {
    ...readMangaSettings(db, userId),
    jm: {
      ...toPublicJmLink(getJmLink(db, userId)),
      credentialsSaved: credentialsSaved(db, userId, 'jm'),
    },
  };
}

function requireMangaEnabled(session: SessionContext): void {
  if (session.user.manga_nsfw !== 1) {
    throw new ApiError(403, 'manga_disabled', '请先在个人中心开启漫画频道');
  }
}

function requireJmLink(db: DatabaseSync, userId: number): JmLinkRow {
  const link = getJmLink(db, userId);
  if (!link) {
    throw new ApiError(409, 'jm_not_linked', '请先绑定 JM 账号');
  }
  if (link.status === 'needs_relogin') {
    throw new ApiError(401, 'jm_relogin', 'JM 会话已失效，请重新绑定');
  }
  return link;
}

function sessionOf(link: JmLinkRow): JmSession {
  let decrypted: { cookies?: unknown; origin?: string };
  try {
    decrypted = decryptJson<{ cookies?: unknown; origin?: string }>(
      link.avs_enc,
      `jm-link:${link.user_id}`,
    );
  } catch {
    throw new ApiError(401, 'jm_relogin', 'JM 会话数据损坏，请重新绑定');
  }
  const cookies = sanitizeJmCookies(decrypted.cookies);
  const origin = typeof decrypted.origin === 'string' ? decrypted.origin : '';
  if (!cookies.AVS || !origin) {
    throw new ApiError(401, 'jm_relogin', 'JM 会话数据不完整，请重新绑定');
  }
  return { cookies, origin };
}

function parsePage(value: string | null, max = 1000): number {
  const page = Number.parseInt(value ?? '', 10);
  return Number.isInteger(page) && page >= 1 && page <= max ? page : 1;
}

function parseListSize(value: string | null): number {
  const size = Number.parseInt(value ?? '', 10);
  return [12, 24, 30, 60].includes(size) ? size : 30;
}

function parseId(value: string): string {
  const id = value.trim();
  if (!/^\d{1,20}$/.test(id)) {
    throw new ApiError(400, 'invalid_id', '编号不正确');
  }
  return id;
}

function mapJmError(
  db: DatabaseSync,
  userId: number,
  error: unknown,
): never {
  if (error instanceof JmError) {
    if (error.authFailure) {
      setJmStatus(db, userId, 'needs_relogin');
      throw new ApiError(401, 'jm_relogin', 'JM 会话已失效，请重新绑定');
    }
    throw new ApiError(error.status, error.code, error.message);
  }
  throw error;
}

function favoritePayload(item: JmFavoriteItem): Record<string, unknown> {
  return {
    albumId: item.id,
    title: item.title,
    cover: item.cover,
    coverPath: item.coverPath,
    author: item.author,
    category: item.category,
    categorySub: item.categorySub,
    updatedAt: item.updatedAt || Date.now(),
  };
}

function historyPayload(item: JmHistoryItem): Record<string, unknown> {
  return {
    albumId: item.albumId,
    title: item.title,
    cover: item.cover,
    coverPath: item.coverPath,
    author: item.author,
    page: item.page,
    total: item.total,
    updatedAt: item.updatedAt || Date.now(),
    recordIds: item.recordIds,
    source: 'jm',
  };
}

function tombstoned(
  db: DatabaseSync,
  userId: number,
  kind: 'manga_favorites' | 'manga_history',
  key: string,
): boolean {
  const existing = findCollectionItem(db, userId, kind, key);
  return Boolean(
    existing &&
      existing.deleted === 1 &&
      existing.deleted_at &&
      Date.now() - existing.deleted_at < TOMBSTONE_TTL_MS,
  );
}

function importFavorites(
  db: DatabaseSync,
  userId: number,
  items: JmFavoriteItem[],
): { imported: number; skipped: number } {
  let imported = 0;
  let skipped = 0;
  withTransaction(db, () => {
    for (const item of items) {
      if (tombstoned(db, userId, 'manga_favorites', item.id)) {
        skipped += 1;
        continue;
      }
      const changed = applyCollectionChange(db, userId, {
        kind: 'manga_favorites',
        key: item.id,
        updatedAt: Date.now(),
        deleted: false,
        payload: favoritePayload(item),
      });
      if (changed) imported += 1;
      else skipped += 1;
    }
  });
  return { imported, skipped };
}

function importHistory(
  db: DatabaseSync,
  userId: number,
  items: JmHistoryItem[],
): { imported: number; skipped: number } {
  let imported = 0;
  let skipped = 0;
  withTransaction(db, () => {
    for (const item of items) {
      if (tombstoned(db, userId, 'manga_history', item.albumId)) {
        skipped += 1;
        continue;
      }
      const changed = applyCollectionChange(db, userId, {
        kind: 'manga_history',
        key: item.albumId,
        updatedAt: item.updatedAt || Date.now(),
        deleted: false,
        payload: historyPayload(item),
      });
      if (changed) imported += 1;
      else skipped += 1;
    }
  });
  return { imported, skipped };
}

function applyTombstone(
  db: DatabaseSync,
  userId: number,
  kind: 'manga_favorites' | 'manga_history',
  key: string,
): void {
  applyCollectionChange(db, userId, {
    kind,
    key,
    updatedAt: Date.now(),
    deleted: true,
    payload: null,
  });
}

async function bindAccount(
  req: IncomingMessage,
  res: ServerResponse,
  db: DatabaseSync,
  session: SessionContext,
): Promise<void> {
  assertSameOrigin(req);
  assertCsrf(req, session.session);
  const ip = getClientIp(req);
  rateLimit(`jm:login:${session.user.id}`, 10, 5 * 60 * 1000, '绑定尝试太频繁');
  rateLimit(`jm:login:ip:${ip}`, 20, 5 * 60 * 1000, '绑定尝试太频繁');
  const body = await readBody(req, LOGIN_BODY_LIMIT);
  const username = typeof body.username === 'string' ? body.username.trim() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  const saveCredentials = body.saveCredentials !== false;
  if (!username || !password) {
    throw new ApiError(400, 'missing_credentials', '请输入 JM 用户名和密码');
  }
  if (username.length > 80 || password.length > 200) {
    throw new ApiError(400, 'invalid_credentials', '用户名或密码过长');
  }

  let result;
  try {
    result = await jmLogin(
      username,
      password,
      readMangaSettings(db, session.user.id).apiOrigin,
    );
  } catch (error) {
    if (error instanceof JmError) {
      if (error.upstreamCode === 401 || error.code === 'jm_unauthorized') {
        throw new ApiError(
          401,
          'jm_login_failed',
          'JM 用户名或密码不正确；新注册的账号需要先在「邮箱验证」里输入邮件验证码激活',
        );
      }
      throw new ApiError(error.status, error.code, error.message);
    }
    throw error;
  }

  const existing = findJmLinkByUpstreamId(db, result.upstreamUserId);
  if (existing && existing.user_id !== session.user.id) {
    throw new ApiError(409, 'jm_already_linked', '这个 JM 账号已绑定到其他本站账号');
  }
  const current = getJmLink(db, session.user.id);
  if (current && current.upstream_user_id !== result.upstreamUserId) {
    removeUpstreamCredentials(db, session.user.id, 'jm');
  }

  upsertJmLink(db, {
    userId: session.user.id,
    avsEnc: encryptJson(
      { cookies: result.cookies, origin: result.origin },
      `jm-link:${session.user.id}`,
    ),
    origin: result.origin,
    upstreamUserId: result.upstreamUserId,
    username: result.username || username,
    avatar: result.avatar,
    profile: result.profile,
  });
  if (saveCredentials) {
    saveUpstreamCredentials(
      db,
      session.user.id,
      'jm',
      result.username || username,
      password,
    );
  } else {
    removeUpstreamCredentials(db, session.user.id, 'jm');
  }
  writeAudit(db, {
    actorUserId: session.user.id,
    actorUsername: session.user.username,
    action: 'jm.link',
    targetType: 'jm_account',
    targetId: result.upstreamUserId,
    ip,
    userAgent: getUserAgent(req),
  });
  writeAudit(db, {
    actorUserId: session.user.id,
    actorUsername: session.user.username,
    action: saveCredentials
      ? 'jm.credentials_save'
      : 'jm.credentials_delete',
    targetType: 'jm_account',
    targetId: result.upstreamUserId,
    ip,
    userAgent: getUserAgent(req),
    metadata: { saved: saveCredentials },
  });
  sendJson(res, 200, { ok: true, manga: mangaPayload(db, session.user.id) });
}

async function unbindAccount(
  req: IncomingMessage,
  res: ServerResponse,
  db: DatabaseSync,
  session: SessionContext,
): Promise<void> {
  assertSameOrigin(req);
  assertCsrf(req, session.session);
  const link = getJmLink(db, session.user.id);
  removeUpstreamCredentials(db, session.user.id, 'jm');
  deleteJmLink(db, session.user.id);
  updateMangaSettings(db, session.user.id, {
    writeback: false,
    historySync: false,
  });
  writeAudit(db, {
    actorUserId: session.user.id,
    actorUsername: session.user.username,
    action: 'jm.unlink',
    targetType: 'jm_account',
    targetId: link?.upstream_user_id ?? '',
    ip: getClientIp(req),
    userAgent: getUserAgent(req),
  });
  sendJson(res, 200, { ok: true, manga: mangaPayload(db, session.user.id) });
}

async function updateSettings(
  req: IncomingMessage,
  res: ServerResponse,
  db: DatabaseSync,
  session: SessionContext,
): Promise<void> {
  assertSameOrigin(req);
  assertCsrf(req, session.session);
  const body = await readBody(req, 16 * 1024);
  const changes: {
    enabled?: boolean;
    ageConfirmedAt?: number;
    writeback?: boolean;
    historySync?: boolean;
    imageShunt?: number;
    apiOrigin?: string;
  } = {};
  if (typeof body.enabled === 'boolean') changes.enabled = body.enabled;
  if (typeof body.writeback === 'boolean') changes.writeback = body.writeback;
  if (typeof body.historySync === 'boolean') changes.historySync = body.historySync;
  if (body.imageShunt !== undefined) {
    const shunt = normalizeJmShunt(body.imageShunt);
    if (!shunt) throw new ApiError(400, 'invalid_shunt', '图片分流线路只能是 1-4');
    changes.imageShunt = shunt;
  }
  if (body.apiOrigin !== undefined) {
    if (typeof body.apiOrigin !== 'string') {
      throw new ApiError(400, 'invalid_api_origin', 'API 域名格式不正确');
    }
    const raw = body.apiOrigin.trim();
    if (raw) {
      if (!isTrustedJmApiOrigin(raw)) {
        throw new ApiError(400, 'invalid_api_origin', '这个 API 域名不在可用线路里');
      }
      changes.apiOrigin = normalizeJmOrigin(raw);
    } else {
      changes.apiOrigin = '';
    }
    if (JM_API_HOSTS_LOCKED) {
      throw new ApiError(409, 'api_host_locked', '服务器已固定 API 线路，不能在这里切换');
    }
  }
  if (
    changes.enabled === undefined &&
    changes.writeback === undefined &&
    changes.historySync === undefined &&
    changes.imageShunt === undefined &&
    changes.apiOrigin === undefined
  ) {
    throw new ApiError(400, 'no_changes', '没有需要修改的设置');
  }
  if (changes.enabled === true) {
    if (body.ageConfirmed !== true) {
      throw new ApiError(400, 'age_required', '请先确认已满 18 岁');
    }
    changes.ageConfirmedAt = Date.now();
  }
  if (
    (changes.writeback === true || changes.historySync === true) &&
    !getJmLink(db, session.user.id)
  ) {
    throw new ApiError(409, 'jm_not_linked', '请先绑定 JM 账号');
  }
  updateMangaSettings(db, session.user.id, changes);
  writeAudit(db, {
    actorUserId: session.user.id,
    actorUsername: session.user.username,
    action: 'jm.settings',
    targetType: 'user',
    targetId: session.user.id,
    ip: getClientIp(req),
    userAgent: getUserAgent(req),
    metadata: {
      enabled: changes.enabled,
      writeback: changes.writeback,
      historySync: changes.historySync,
      imageShunt: changes.imageShunt,
      apiOrigin: changes.apiOrigin,
    },
  });
  sendJson(res, 200, { ok: true, manga: mangaPayload(db, session.user.id) });
}

function profilePayload(db: DatabaseSync, userId: number): Record<string, unknown> {
  const link = getJmLink(db, userId);
  const settings = readMangaSettings(db, userId);
  return {
    linked: Boolean(link),
    profile: toPublicJmLink(link).profile,
    settings: {
      imageShunt: settings.imageShunt,
      apiOrigin: settings.apiOrigin,
    },
    apiHosts: JM_API_HOSTS,
    apiHostLocked: JM_API_HOSTS_LOCKED,
    loginOrigin: link?.origin ?? '',
  };
}

async function readDaily(
  res: ServerResponse,
  db: DatabaseSync,
  session: SessionContext,
): Promise<void> {
  const link = requireJmLink(db, session.user.id);
  const jmSession = sessionOf(link);
  rateLimit(`jm:daily:${session.user.id}`, 30, 60 * 1000, '签到信息刷新太频繁');
  try {
    const daily = await jmDaily(jmSession, link.upstream_user_id);
    sendJson(res, 200, { daily });
  } catch (error) {
    mapJmError(db, session.user.id, error);
  }
}

async function submitDaily(
  req: IncomingMessage,
  res: ServerResponse,
  db: DatabaseSync,
  session: SessionContext,
): Promise<void> {
  assertSameOrigin(req);
  assertCsrf(req, session.session);
  const body = await readBody(req, 16 * 1024);
  const dailyId = String(body.dailyId ?? '').trim();
  if (!/^\d{1,20}$/.test(dailyId)) {
    throw new ApiError(400, 'invalid_daily_id', '签到活动编号不正确');
  }
  const link = requireJmLink(db, session.user.id);
  const jmSession = sessionOf(link);
  rateLimit(`jm:checkin:${session.user.id}`, 10, 10 * 60 * 1000, '签到太频繁');
  try {
    const result = await jmDailyCheck(
      jmSession,
      link.upstream_user_id,
      dailyId,
    );
    writeAudit(db, {
      actorUserId: session.user.id,
      actorUsername: session.user.username,
      action: 'jm.checkin',
      targetType: 'jm_account',
      targetId: link.upstream_user_id,
      ip: getClientIp(req),
      userAgent: getUserAgent(req),
      metadata: { dailyId },
    });
    sendJson(res, 200, { ok: true, message: result.message });
  } catch (error) {
    mapJmError(db, session.user.id, error);
  }
}

async function importOfficial(
  req: IncomingMessage,
  res: ServerResponse,
  db: DatabaseSync,
  session: SessionContext,
  kind: 'favorites' | 'history',
): Promise<void> {
  assertSameOrigin(req);
  assertCsrf(req, session.session);
  requireMangaEnabled(session);
  rateLimit(`jm:import:${session.user.id}`, 10, 10 * 60 * 1000, '导入太频繁');
  const link = requireJmLink(db, session.user.id);
  const jmSession = sessionOf(link);
  try {
    if (kind === 'favorites') {
      const result = await jmImportFavorites(jmSession);
      const merged = importFavorites(db, session.user.id, result.items);
      writeAudit(db, {
        actorUserId: session.user.id,
        actorUsername: session.user.username,
        action: 'jm.import_favorites',
        targetType: 'jm_account',
        targetId: link.upstream_user_id,
        ip: getClientIp(req),
        userAgent: getUserAgent(req),
        metadata: merged,
      });
      sendJson(res, 200, {
        items: result.items,
        folders: result.folders,
        ...merged,
      });
      return;
    }
    const result = await jmImportHistory(jmSession);
    const merged = importHistory(db, session.user.id, result.items);
    writeAudit(db, {
      actorUserId: session.user.id,
      actorUsername: session.user.username,
      action: 'jm.import_history',
      targetType: 'jm_account',
      targetId: link.upstream_user_id,
      ip: getClientIp(req),
      userAgent: getUserAgent(req),
      metadata: merged,
    });
    sendJson(res, 200, { items: result.items, ...merged });
  } catch (error) {
    mapJmError(db, session.user.id, error);
  }
}

async function cloudDelete(
  req: IncomingMessage,
  res: ServerResponse,
  db: DatabaseSync,
  session: SessionContext,
  kind: 'favorites' | 'history',
  albumId: string,
): Promise<void> {
  assertSameOrigin(req);
  assertCsrf(req, session.session);
  requireMangaEnabled(session);
  rateLimit(`jm:cloud-delete:${session.user.id}`, 30, 10 * 60 * 1000, '删除太频繁');
  const link = requireJmLink(db, session.user.id);
  const jmSession = sessionOf(link);
  let removed = 0;
  let warning = '';
  try {
    if (kind === 'favorites') {
      const result = await jmDeleteOfficialFavorite(jmSession, albumId);
      removed = result.removed ? 1 : 0;
    } else {
      const result = await jmDeleteOfficialHistory(jmSession, albumId);
      removed = result.removed;
    }
  } catch (error) {
    if (error instanceof JmError && error.authFailure) {
      setJmStatus(db, session.user.id, 'needs_relogin');
    }
    warning = error instanceof Error ? error.message : '官方云端删除失败';
  }
  applyTombstone(
    db,
    session.user.id,
    kind === 'favorites' ? 'manga_favorites' : 'manga_history',
    albumId,
  );
  writeAudit(db, {
    actorUserId: session.user.id,
    actorUsername: session.user.username,
    action: kind === 'favorites' ? 'jm.cloud_delete_favorite' : 'jm.cloud_delete_history',
    targetType: 'jm_album',
    targetId: albumId,
    ip: getClientIp(req),
    userAgent: getUserAgent(req),
    metadata: { removed, warning: warning ? 1 : 0 },
  });
  sendJson(res, 200, {
    ok: true,
    officialRemoved: removed,
    ourCloudDeleted: true,
    warning,
  });
}

async function writebackFavorite(
  req: IncomingMessage,
  res: ServerResponse,
  db: DatabaseSync,
  session: SessionContext,
): Promise<void> {
  assertSameOrigin(req);
  assertCsrf(req, session.session);
  requireMangaEnabled(session);
  const settings = readMangaSettings(db, session.user.id);
  if (!settings.writeback) {
    throw new ApiError(409, 'writeback_disabled', '未开启收藏写回 JM 云端');
  }
  const body = await readBody(req, 16 * 1024);
  const albumId = parseId(String(body.albumId ?? ''));
  const favorite = body.favorite === true;
  rateLimit(`jm:writeback:${session.user.id}`, 60, 60 * 1000, '写回太频繁');
  const link = requireJmLink(db, session.user.id);
  const jmSession = sessionOf(link);
  try {
    const result = await jmWritebackFavorite(jmSession, albumId, favorite);
    sendJson(res, 200, { ok: true, changed: result.changed });
  } catch (error) {
    mapJmError(db, session.user.id, error);
  }
}

async function handleJson(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  db: DatabaseSync,
  route: string,
): Promise<void> {
  const method = (req.method ?? 'GET').toUpperCase();

  if (route === '/me') {
    if (method !== 'GET') return methodNotAllowed(res, 'GET');
    const session = requireUser(req, db);
    sendJson(res, 200, { manga: mangaPayload(db, session.user.id) });
    return;
  }
  if (route === '/login') {
    if (method !== 'POST') return methodNotAllowed(res, 'POST');
    const session = requireUser(req, db);
    await bindAccount(req, res, db, session);
    return;
  }
  if (route === '/link') {
    if (method !== 'DELETE') return methodNotAllowed(res, 'DELETE');
    const session = requireUser(req, db);
    await unbindAccount(req, res, db, session);
    return;
  }
  if (route === '/settings') {
    const session = requireUser(req, db);
    if (method === 'GET') {
      sendJson(res, 200, { manga: mangaPayload(db, session.user.id) });
      return;
    }
    if (method !== 'POST') return methodNotAllowed(res, 'GET, POST');
    await updateSettings(req, res, db, session);
    return;
  }

  if (route === '/profile' && method === 'GET') {
    const session = requireUser(req, db);
    sendJson(res, 200, profilePayload(db, session.user.id));
    return;
  }
  if (route === '/daily') {
    const session = requireUser(req, db);
    if (method === 'GET') {
      await readDaily(res, db, session);
      return;
    }
    if (method !== 'POST') return methodNotAllowed(res, 'GET, POST');
    await submitDaily(req, res, db, session);
    return;
  }

  // 以下都需要本站登录 + 已开启 NSFW 漫画源。
  const session = requireUser(req, db);
  requireMangaEnabled(session);
  const accountSettings = readMangaSettings(db, session.user.id);
  const apiOrigin = accountSettings.apiOrigin;

  if (route.startsWith('/web/')) {
    await handleJmWebRoute(req, res, db, session, route);
    return;
  }

  if (route === '/home' && method === 'GET') {
    sendJson(res, 200, { blocks: await jmHome(apiOrigin) });
    return;
  }
  if (route === '/home/list' && method === 'GET') {
    const id = (url.searchParams.get('id') ?? '').trim();
    if (!id) throw new ApiError(400, 'invalid_id', '缺少区块编号');
    sendJson(
      res,
      200,
      await jmHomeList(id, parsePage(url.searchParams.get('page')), apiOrigin),
    );
    return;
  }
  if (route === '/week' && method === 'GET') {
    sendJson(res, 200, await jmWeek(apiOrigin));
    return;
  }
  if (route === '/week/list' && method === 'GET') {
    const id = (url.searchParams.get('id') ?? '').trim();
    const type = (url.searchParams.get('type') ?? '').trim();
    sendJson(
      res,
      200,
      await jmWeekList(id, type, parsePage(url.searchParams.get('page')), apiOrigin),
    );
    return;
  }
  if (route === '/categories' && method === 'GET') {
    sendJson(res, 200, await jmCategories(apiOrigin));
    return;
  }
  if (route === '/categories/list' && method === 'GET') {
    const c = (url.searchParams.get('c') ?? '').trim();
    const o = (url.searchParams.get('o') ?? '').trim();
    sendJson(
      res,
      200,
      await jmCategoryList(
        c,
        o,
        parsePage(url.searchParams.get('page')),
        parseListSize(url.searchParams.get('size')),
        apiOrigin,
      ),
    );
    return;
  }
  if (route === '/search' && method === 'GET') {
    const q = (url.searchParams.get('q') ?? '').trim().slice(0, 100);
    const o = (url.searchParams.get('o') ?? 'mr').trim();
    if (!q) throw new ApiError(400, 'missing_query', '请输入搜索关键词');
    sendJson(
      res,
      200,
      await jmSearch(
        q,
        o,
        parsePage(url.searchParams.get('page')),
        parseListSize(url.searchParams.get('size')),
        apiOrigin,
      ),
    );
    return;
  }

  const albumMatch = /^\/album\/(\d{1,20})$/.exec(route);
  if (albumMatch && method === 'GET') {
    sendJson(res, 200, { album: await jmAlbum(albumMatch[1]!, apiOrigin) });
    return;
  }
  const chapterMatch = /^\/chapter\/(\d{1,20})$/.exec(route);
  if (chapterMatch && method === 'GET') {
    sendJson(res, 200, {
      chapter: await jmChapter(
        chapterMatch[1]!,
        accountSettings.imageShunt,
        apiOrigin,
      ),
    });
    return;
  }

  if (route === '/cloud/favorites' && method === 'GET') {
    const link = requireJmLink(db, session.user.id);
    const jmSession = sessionOf(link);
    try {
      const page = parsePage(url.searchParams.get('page'));
      const o = (url.searchParams.get('o') ?? 'mr').trim();
      const result = await jmOfficialFavorites(jmSession, page, o);
      sendJson(res, 200, {
        ...result,
        page,
        hasMore: result.items.length >= 20,
      });
    } catch (error) {
      mapJmError(db, session.user.id, error);
    }
    return;
  }
  if (route === '/cloud/history' && method === 'GET') {
    const link = requireJmLink(db, session.user.id);
    const jmSession = sessionOf(link);
    try {
      const page = parsePage(url.searchParams.get('page'));
      const result = await jmOfficialHistory(jmSession, page);
      sendJson(res, 200, {
        ...result,
        page,
        hasMore: result.items.length >= 20,
      });
    } catch (error) {
      mapJmError(db, session.user.id, error);
    }
    return;
  }
  if (route === '/import/favorites' && method === 'POST') {
    await importOfficial(req, res, db, session, 'favorites');
    return;
  }
  if (route === '/import/history' && method === 'POST') {
    await importOfficial(req, res, db, session, 'history');
    return;
  }
  const favoriteDeleteMatch = /^\/cloud\/favorites\/(\d{1,20})$/.exec(route);
  if (favoriteDeleteMatch && method === 'DELETE') {
    await cloudDelete(req, res, db, session, 'favorites', favoriteDeleteMatch[1]!);
    return;
  }
  const historyDeleteMatch = /^\/cloud\/history\/(\d{1,20})$/.exec(route);
  if (historyDeleteMatch && method === 'DELETE') {
    await cloudDelete(req, res, db, session, 'history', historyDeleteMatch[1]!);
    return;
  }
  if (route === '/favorite' && method === 'POST') {
    await writebackFavorite(req, res, db, session);
    return;
  }

  sendApiError(res, 404, 'not_found', '接口不存在');
}

export async function handleJm(
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  if (!JM_ENABLED) {
    sendApiError(res, 404, 'not_found', '漫画频道未启用');
    return;
  }
  const url = new URL(req.url ?? '/', 'http://localhost');
  const route = url.pathname.replace(/^\/api\/jm/, '').replace(/^\/jm/, '');
  try {
    if (route === '/img') {
      const db = getDatabase();
      const session = requireUser(req, db);
      requireMangaEnabled(session);
      await handleJmImage(req, res, url);
      return;
    }
    await handleJson(req, res, url, getDatabase(), route);
  } catch (error) {
    if (error instanceof ApiError) {
      if (error.retryAfter) res.setHeader('retry-after', String(error.retryAfter));
      sendApiError(res, error.status, error.code, error.message);
      return;
    }
    if (error instanceof JmError) {
      sendApiError(res, error.status, error.code, error.message);
      return;
    }
    console.error('jm request failed', error);
    if (!res.headersSent) {
      sendApiError(res, 500, 'internal_error', '漫画服务开小差了，请稍后再试');
    } else {
      res.destroy();
    }
  }
}
