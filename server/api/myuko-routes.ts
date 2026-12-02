import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import { writeAudit } from '../audit.js';
import { decryptJson, encryptJson } from '../auth/crypto.js';
import { consumeRateLimit } from '../auth/rate-limit.js';
import { withTransaction } from '../db/database.js';
import {
  applyCollectionChange,
  enforceCollectionCaps,
  listCollectionItems,
} from '../db/repositories/collections.js';
import {
  deleteMyukoLink,
  findMyukoLinkByUpstreamId,
  getMyukoLink,
  setMyukoStatus,
  toPublicMyukoLink,
  updateMyukoSession,
  upsertMyukoLink,
} from '../db/repositories/myuko.js';
import { methodNotAllowed, sendJson } from '../http/respond.js';
import {
  ApiError,
  assertCsrf,
  assertSameOrigin,
  getClientIp,
  getUserAgent,
  readBody,
  requireUser,
  type SessionContext,
} from './http.js';
import {
  credentialsSaved,
  removeUpstreamCredentials,
  saveUpstreamCredentials,
} from './upstream-credentials.js';

interface MyukoSessionInput {
  token: string;
  refreshToken: string;
  expireTime: number;
  refreshExpireTime: number;
  userId: string;
  nickname: string;
  avatar: string;
  email: string;
}

interface MyukoDeviceInput {
  deviceId: string;
  negotiatedDeviceId: string;
}

function text(value: unknown, max: number): string {
  return typeof value === 'string' ? value.slice(0, max) : '';
}

function numberValue(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.trunc(value)
    : 0;
}

function parseSession(value: unknown): MyukoSessionInput {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new ApiError(400, 'invalid_session', '动漫共和国会话格式不正确');
  }
  const map = value as Record<string, unknown>;
  const token = text(map.token, 4096);
  if (!token) {
    throw new ApiError(400, 'invalid_session', '动漫共和国会话缺少 token');
  }
  return {
    token,
    refreshToken: text(map.refreshToken, 4096),
    expireTime: numberValue(map.expireTime),
    refreshExpireTime: numberValue(map.refreshExpireTime),
    userId: text(map.userId, 128),
    nickname: text(map.nickname, 64),
    avatar: text(map.avatar, 512),
    email: text(map.email, 128),
  };
}

function parseDevice(value: unknown): MyukoDeviceInput {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return { deviceId: '', negotiatedDeviceId: '' };
  }
  const map = value as Record<string, unknown>;
  return {
    deviceId: text(map.deviceId, 128),
    negotiatedDeviceId: text(map.negotiatedDeviceId, 128),
  };
}

function aad(userId: number): string {
  return `user:${userId}:myuko`;
}

function linkPayload(
  db: DatabaseSync,
  session: SessionContext,
): Record<string, unknown> {
  const link = getMyukoLink(db, session.user.id);
  return {
    myuko: {
      ...toPublicMyukoLink(link),
      credentialsSaved: credentialsSaved(db, session.user.id, 'myuko'),
    },
  };
}

async function link(
  req: IncomingMessage,
  res: ServerResponse,
  db: DatabaseSync,
  session: SessionContext,
): Promise<void> {
  assertSameOrigin(req);
  assertCsrf(req, session.session);
  const body = await readBody(req, 64 * 1024);
  const upstream = parseSession(body.session);
  const device = parseDevice(body.device);
  const upstreamUserId = upstream.userId;
  if (!upstreamUserId) {
    throw new ApiError(
      400,
      'missing_upstream_user',
      '动漫共和国会话缺少用户编号',
    );
  }
  const existing = findMyukoLinkByUpstreamId(db, upstreamUserId);
  if (existing && existing.user_id !== session.user.id) {
    throw new ApiError(
      409,
      'myuko_already_linked',
      '这个动漫共和国账号已经绑定到其他本站账号',
    );
  }
  const current = getMyukoLink(db, session.user.id);
  if (current && current.upstream_user_id !== upstreamUserId) {
    removeUpstreamCredentials(db, session.user.id, 'myuko');
  }
  upsertMyukoLink(db, {
    userId: session.user.id,
    sessionEnc: encryptJson(
      { session: upstream, device },
      aad(session.user.id),
    ),
    upstreamUserId,
    nickname: upstream.nickname,
    avatar: upstream.avatar,
    expireTime: upstream.expireTime,
  });
  writeAudit(db, {
    actorUserId: session.user.id,
    actorUsername: session.user.username,
    action: 'myuko.link',
    targetType: 'myuko',
    targetId: upstreamUserId,
    ip: getClientIp(req),
    userAgent: getUserAgent(req),
  });
  sendJson(res, 200, linkPayload(db, session));
}

function status(
  res: ServerResponse,
  db: DatabaseSync,
  session: SessionContext,
): void {
  sendJson(res, 200, linkPayload(db, session));
}

function getSession(
  res: ServerResponse,
  db: DatabaseSync,
  session: SessionContext,
): void {
  const link = getMyukoLink(db, session.user.id);
  if (!link) {
    throw new ApiError(404, 'myuko_not_linked', '还没有绑定动漫共和国账号');
  }
  let payload: unknown;
  try {
    payload = decryptJson(link.session_enc, aad(session.user.id));
  } catch {
    throw new ApiError(
      409,
      'myuko_session_unreadable',
      '动漫共和国会话无法解密，请重新绑定',
    );
  }
  res.setHeader('cache-control', 'no-store, max-age=0');
  sendJson(res, 200, payload);
}

async function updateSession(
  req: IncomingMessage,
  res: ServerResponse,
  db: DatabaseSync,
  session: SessionContext,
): Promise<void> {
  assertSameOrigin(req);
  assertCsrf(req, session.session);
  const body = await readBody(req, 64 * 1024);
  const upstream = parseSession(body.session);
  const device = parseDevice(body.device);
  const link = getMyukoLink(db, session.user.id);
  if (!link) {
    throw new ApiError(404, 'myuko_not_linked', '还没有绑定动漫共和国账号');
  }
  if (upstream.userId && upstream.userId !== link.upstream_user_id) {
    throw new ApiError(
      409,
      'myuko_session_user_mismatch',
      '会话属于另一个动漫共和国账号，请重新绑定',
    );
  }
  updateMyukoSession(
    db,
    session.user.id,
    encryptJson({ session: upstream, device }, aad(session.user.id)),
    upstream.expireTime,
  );
  sendJson(res, 200, { ok: true });
}

function unlink(
  req: IncomingMessage,
  res: ServerResponse,
  db: DatabaseSync,
  session: SessionContext,
): void {
  assertSameOrigin(req);
  assertCsrf(req, session.session);
  removeUpstreamCredentials(db, session.user.id, 'myuko');
  deleteMyukoLink(db, session.user.id);
  writeAudit(db, {
    actorUserId: session.user.id,
    actorUsername: session.user.username,
    action: 'myuko.unlink',
    targetType: 'myuko',
    targetId: session.user.id,
    ip: getClientIp(req),
    userAgent: getUserAgent(req),
  });
  sendJson(res, 200, linkPayload(db, session));
}

async function saveCredentials(
  req: IncomingMessage,
  res: ServerResponse,
  db: DatabaseSync,
  session: SessionContext,
): Promise<void> {
  assertSameOrigin(req);
  assertCsrf(req, session.session);
  const limit = consumeRateLimit(
    `myuko:credentials:${session.user.id}`,
    20,
    60 * 60 * 1000,
  );
  if (!limit.allowed) {
    throw new ApiError(
      429,
      'too_many_requests',
      '保存账号密码太频繁，请稍后再试',
      limit.retryAfter,
    );
  }
  const body = await readBody(req, 16 * 1024);
  const link = getMyukoLink(db, session.user.id);
  if (!link) {
    throw new ApiError(
      409,
      'myuko_not_linked',
      '请先绑定动漫共和国账号',
    );
  }
  if (body.save === false) {
    removeUpstreamCredentials(db, session.user.id, 'myuko');
    writeAudit(db, {
      actorUserId: session.user.id,
      actorUsername: session.user.username,
      action: 'myuko.credentials_delete',
      targetType: 'myuko',
      targetId: link.upstream_user_id,
      ip: getClientIp(req),
      userAgent: getUserAgent(req),
      metadata: { saved: false },
    });
    sendJson(res, 200, { saved: false });
    return;
  }
  const account =
    typeof body.account === 'string' ? body.account.trim() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  if (!account || !password) {
    throw new ApiError(
      400,
      'missing_credentials',
      '请输入动漫共和国账号和密码',
    );
  }
  if (account.length > 128 || password.length > 200) {
    throw new ApiError(400, 'invalid_credentials', '账号或密码过长');
  }
  saveUpstreamCredentials(
    db,
    session.user.id,
    'myuko',
    account,
    password,
  );
  writeAudit(db, {
    actorUserId: session.user.id,
    actorUsername: session.user.username,
    action: 'myuko.credentials_save',
    targetType: 'myuko',
    targetId: link.upstream_user_id,
    ip: getClientIp(req),
    userAgent: getUserAgent(req),
    metadata: { saved: true },
  });
  sendJson(res, 200, { saved: true });
}

function markNeedsRelogin(
  req: IncomingMessage,
  res: ServerResponse,
  db: DatabaseSync,
  session: SessionContext,
): void {
  assertSameOrigin(req);
  assertCsrf(req, session.session);
  setMyukoStatus(db, session.user.id, 'needs_relogin');
  sendJson(res, 200, linkPayload(db, session));
}

interface FavoriteMirrorItem {
  videoId: string;
  videoName: string;
  coverUrl: string;
  createdAt: number;
}

async function mirrorFavorites(
  req: IncomingMessage,
  res: ServerResponse,
  db: DatabaseSync,
  session: SessionContext,
): Promise<void> {
  assertSameOrigin(req);
  assertCsrf(req, session.session);
  const body = await readBody(req, 256 * 1024);
  const rawItems = Array.isArray(body.items) ? body.items.slice(0, 500) : [];
  const items = new Map<string, FavoriteMirrorItem>();
  for (const value of rawItems) {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
      continue;
    }
    const map = value as Record<string, unknown>;
    const videoId = text(map.videoId, 64);
    if (!videoId) continue;
    items.set(videoId, {
      videoId,
      videoName: text(map.videoName, 200),
      coverUrl: text(map.coverUrl, 512),
      createdAt: numberValue(map.createdAt),
    });
  }
  const complete = body.complete === true;
  const fetchedAt = numberValue(body.fetchedAt) || Date.now();
  const now = Date.now();

  withTransaction(db, () => {
    const oldKeys = listCollectionItems(db, session.user.id, 'anime_favorites', {
      limit: 500,
    }).map((row) => row.item_key);
    for (const item of items.values()) {
      applyCollectionChange(db, session.user.id, {
        kind: 'anime_favorites',
        key: item.videoId,
        updatedAt: now + 1,
        deleted: false,
        payload: { ...item },
      });
    }
    if (complete) {
      for (const key of oldKeys) {
        if (items.has(key)) continue;
        applyCollectionChange(db, session.user.id, {
          kind: 'anime_favorites',
          key,
          updatedAt: now + 2,
          deleted: true,
          payload: null,
        });
      }
    }
    enforceCollectionCaps(db, session.user.id, now + 2);
    db.prepare(
      `INSERT INTO collection_snapshots (user_id, kind, fetched_at, complete)
       VALUES (?, 'anime_favorites', ?, ?)
       ON CONFLICT(user_id, kind) DO UPDATE SET
         fetched_at = excluded.fetched_at,
         complete = excluded.complete`,
    ).run(session.user.id, fetchedAt, complete ? 1 : 0);
  });

  sendJson(res, 200, {
    count: items.size,
    complete,
    fetchedAt,
  });
}

export async function handleMyukoRoutes(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  db: DatabaseSync,
): Promise<boolean> {
  if (!url.pathname.startsWith('/api/myuko')) return false;
  const method = (req.method ?? 'GET').toUpperCase();
  const session = requireUser(req, db);

  if (url.pathname === '/api/myuko/link') {
    if (method === 'GET') {
      status(res, db, session);
      return true;
    }
    if (method === 'PUT') {
      await link(req, res, db, session);
      return true;
    }
    if (method === 'DELETE') {
      unlink(req, res, db, session);
      return true;
    }
    methodNotAllowed(res, 'GET, PUT, DELETE');
    return true;
  }

  if (url.pathname === '/api/myuko/link/status') {
    if (method !== 'PUT') {
      methodNotAllowed(res, 'PUT');
      return true;
    }
    markNeedsRelogin(req, res, db, session);
    return true;
  }

  if (url.pathname === '/api/myuko/session') {
    if (method === 'GET') {
      getSession(res, db, session);
      return true;
    }
    if (method === 'PUT') {
      await updateSession(req, res, db, session);
      return true;
    }
    methodNotAllowed(res, 'GET, PUT');
    return true;
  }

  if (url.pathname === '/api/myuko/credentials') {
    if (method !== 'PUT') {
      methodNotAllowed(res, 'PUT');
      return true;
    }
    await saveCredentials(req, res, db, session);
    return true;
  }

  if (url.pathname === '/api/myuko/favorites-mirror') {
    if (method !== 'PUT') {
      methodNotAllowed(res, 'PUT');
      return true;
    }
    await mirrorFavorites(req, res, db, session);
    return true;
  }

  return false;
}
