import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import { writeAudit } from '../audit.js';
import {
  hashPassword,
  passwordProblem,
  verifyPassword,
} from '../auth/password.js';
import {
  consumeRateLimit,
  resetRateLimit,
} from '../auth/rate-limit.js';
import {
  createSessionForUser,
  SESSION_TTL_MS,
} from '../auth/session.js';
import {
  normalizeBio,
  normalizeInviteCode,
  normalizeNickname,
  normalizeUsername,
  stringField,
} from '../auth/validation.js';
import {
  findInviteByCode,
  inviteStatus,
} from '../db/repositories/invites.js';
import {
  listUserSessions,
  revokeSession,
  revokeUserSessions,
} from '../db/repositories/sessions.js';
import {
  createUser,
  findUserById,
  findUserByUsernameNorm,
  toPublicUser,
  updateUserAvatar,
  updateUserLogin,
  updateUserPassword,
  updateUserProfile,
  type UserRow,
} from '../db/repositories/users.js';
import {
  getJmLink,
  readMangaSettings,
  toPublicJmLink,
} from '../db/repositories/jm.js';
import { readGallerySettings } from '../db/repositories/gallery.js';
import { readGalgameSettings } from '../db/repositories/galgame.js';
import { credentialsSaved } from './upstream-credentials.js';
import { getWenku8Link } from '../db/repositories/wenku8.js';
import { wenku8ServiceStatus } from '../wenku8/service-account.js';
import {
  deleteAvatarFile,
  imageBedUploadConfigured,
  uploadAvatarToImageBed,
} from '../imagebed.js';
import { withTransaction } from '../db/database.js';
import {
  ApiError,
  assertCsrf,
  assertSameOrigin,
  clearSessionCookie,
  getClientIp,
  getUserAgent,
  readBody,
  requireUser,
  setSessionCookie,
  type RequestMeta,
  type SessionContext,
} from './http.js';
import {
  methodNotAllowed,
  sendJson,
} from '../http/respond.js';

const REGISTER_BODY_LIMIT = 64 * 1024;
const LOGIN_BODY_LIMIT = 16 * 1024;
const SESSION_MAX_AGE_SECONDS = Math.floor(SESSION_TTL_MS / 1000);

let dummyHashPromise: Promise<string> | null = null;
const avatarUploads = new Set<number>();

function dummyHash(): Promise<string> {
  dummyHashPromise ??= hashPassword('not-a-real-password');
  return dummyHashPromise;
}

function rateLimit(
  key: string,
  limit: number,
  windowMs: number,
  message = '请求太频繁，请稍后再试',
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

function myukoStatus(db: DatabaseSync, userId: number): {
  status: 'none' | 'linked' | 'needs_relogin';
  nickname: string;
  avatar: string;
  linkedAt: number | null;
  upstreamUserId: string;
  credentialsSaved: boolean;
} {
  const row = db
    .prepare(
      `SELECT status, nickname, avatar, updated_at, upstream_user_id
         FROM myuko_links WHERE user_id = ?`,
    )
    .get(userId) as
    | {
        status: string;
        nickname: string;
        avatar: string;
        updated_at: number;
        upstream_user_id: string;
      }
    | undefined;
  if (!row) {
    return {
      status: 'none',
      nickname: '',
      avatar: '',
      linkedAt: null,
      upstreamUserId: '',
      credentialsSaved: false,
    };
  }
  return {
    status: row.status === 'needs_relogin' ? 'needs_relogin' : 'linked',
    nickname: row.nickname,
    avatar: row.avatar,
    linkedAt: row.updated_at,
    upstreamUserId: row.upstream_user_id,
    credentialsSaved: credentialsSaved(db, userId, 'myuko'),
  };
}

function collectionCounts(
  db: DatabaseSync,
  userId: number,
): Record<string, number> {
  const rows = db
    .prepare(
      `SELECT kind, COUNT(*) AS count FROM collection_items
        WHERE user_id = ? AND deleted = 0 GROUP BY kind`,
    )
    .all(userId) as { kind: string; count: number }[];
  const counts: Record<string, number> = {
    shelf: 0,
    anime_history: 0,
    novel_progress: 0,
    audio_progress: 0,
    anime_favorites: 0,
    drama_history: 0,
    drama_favorites: 0,
    manga_favorites: 0,
    manga_history: 0,
    gallery_favorites: 0,
    gallery_history: 0,
    lightnovel_progress: 0,
  };
  for (const row of rows) counts[row.kind] = Number(row.count);
  return counts;
}

function authPayload(
  db: DatabaseSync,
  user: UserRow,
  csrfToken: string,
): Record<string, unknown> {
  const manga = readMangaSettings(db, user.id);
  const wenku8Link = getWenku8Link(db, user.id);
  return {
    user: toPublicUser(user),
    csrfToken,
    myuko: myukoStatus(db, user.id),
    gallery: readGallerySettings(db, user.id),
    galgame: readGalgameSettings(db, user.id),
    manga: {
      ...manga,
      jm: {
        ...toPublicJmLink(getJmLink(db, user.id)),
        credentialsSaved: credentialsSaved(db, user.id, 'jm'),
      },
    },
    wenku8: {
      service: wenku8ServiceStatus(db),
      status: wenku8Link?.status ?? 'none',
      username: wenku8Link?.username ?? '',
      linkedAt: wenku8Link?.updated_at ?? null,
      upstreamUserId: wenku8Link?.upstream_user_id ?? '',
      writeback: wenku8Link?.writeback === 1,
      credentialsSaved: credentialsSaved(db, user.id, 'wenku8'),
    },
    counts: collectionCounts(db, user.id),
    avatarUploadEnabled: imageBedUploadConfigured(),
  };
}

function issueSession(
  db: DatabaseSync,
  user: UserRow,
  meta: RequestMeta,
): { token: string; csrfToken: string } {
  return createSessionForUser(db, user.id, meta.ip, meta.userAgent);
}

async function register(
  req: IncomingMessage,
  res: ServerResponse,
  db: DatabaseSync,
  meta: RequestMeta,
): Promise<void> {
  assertSameOrigin(req);
  rateLimit(`register:${meta.ip}`, 5, 60 * 60 * 1000, '注册尝试太频繁');
  const body = await readBody(req, REGISTER_BODY_LIMIT);

  const rawUsername = stringField(body, 'username').trim();
  const usernameNorm = normalizeUsername(rawUsername);
  if (!usernameNorm) {
    throw new ApiError(
      400,
      'invalid_username',
      '用户名需要 2–24 位字母、数字或下划线',
    );
  }
  const nickname = normalizeNickname(body.nickname, rawUsername);
  const password = stringField(body, 'password');
  const problem = passwordProblem(password);
  if (problem) throw new ApiError(400, 'invalid_password', problem);

  const inviteCode = normalizeInviteCode(body.inviteCode);
  if (!inviteCode) {
    throw new ApiError(400, 'invite_required', '请输入有效的邀请码');
  }

  const passwordHash = await hashPassword(password);
  const now = Date.now();

  let user: UserRow;
  let inviteId = 0;
  try {
    user = withTransaction(db, () => {
      const invite = findInviteByCode(db, inviteCode);
      if (!invite) {
        throw new ApiError(400, 'invite_invalid', '邀请码不存在');
      }
      const status = inviteStatus(invite, now);
      if (status === 'used') {
        throw new ApiError(409, 'invite_used', '邀请码已经被使用');
      }
      if (status === 'revoked') {
        throw new ApiError(400, 'invite_revoked', '邀请码已经被撤销');
      }
      if (status === 'expired') {
        throw new ApiError(400, 'invite_expired', '邀请码已经过期');
      }
      if (findUserByUsernameNorm(db, usernameNorm)) {
        throw new ApiError(409, 'username_taken', '这个用户名已经被注册');
      }

      const created = createUser(db, {
        username: rawUsername,
        usernameNorm,
        nickname,
        passwordHash,
        role: 'user',
      });
      const update = db
        .prepare(
          `UPDATE invite_codes
              SET used_by = ?, used_at = ?, used_ip = ?, used_user_agent = ?
            WHERE id = ? AND used_by IS NULL AND revoked_at IS NULL
              AND (expires_at IS NULL OR expires_at > ?)`,
        )
        .run(created.id, now, meta.ip, meta.userAgent, invite.id, now);
      if (Number(update.changes) !== 1) {
        throw new ApiError(409, 'invite_used', '邀请码刚刚已经被使用');
      }
      db.prepare(
        `INSERT INTO invite_redemptions
          (code_id, user_id, redeemed_at, ip, user_agent)
         VALUES (?, ?, ?, ?, ?)`,
      ).run(invite.id, created.id, now, meta.ip, meta.userAgent);
      inviteId = invite.id;
      return created;
    });
  } catch (error) {
    if (
      error instanceof Error &&
      error.message.includes('UNIQUE constraint failed: users.username_norm')
    ) {
      throw new ApiError(409, 'username_taken', '这个用户名已经被注册');
    }
    throw error;
  }

  updateUserLogin(db, user.id, meta.ip, meta.userAgent, now);
  user = findUserById(db, user.id) ?? user;
  const session = issueSession(db, user, meta);
  setSessionCookie(req, res, session.token, SESSION_MAX_AGE_SECONDS);
  writeAudit(db, {
    actorUserId: user.id,
    actorUsername: user.username,
    action: 'auth.register',
    targetType: 'user',
    targetId: user.id,
    ip: meta.ip,
    userAgent: meta.userAgent,
    metadata: { inviteId },
  });
  writeAudit(db, {
    actorUserId: user.id,
    actorUsername: user.username,
    action: 'invite.redeem',
    targetType: 'invite',
    targetId: inviteId,
    ip: meta.ip,
    userAgent: meta.userAgent,
  });
  sendJson(res, 201, authPayload(db, user, session.csrfToken));
}

async function login(
  req: IncomingMessage,
  res: ServerResponse,
  db: DatabaseSync,
  meta: RequestMeta,
): Promise<void> {
  assertSameOrigin(req);
  rateLimit(`login:ip:${meta.ip}`, 10, 15 * 60 * 1000, '登录尝试太频繁');
  const body = await readBody(req, LOGIN_BODY_LIMIT);
  const rawUsername = stringField(body, 'username').trim();
  const usernameNorm = normalizeUsername(rawUsername);
  const usernameKey = usernameNorm || rawUsername.toLowerCase();
  if (usernameKey) {
    rateLimit(
      `login:user:${usernameKey}`,
      5,
      60 * 1000,
      '这个账号尝试太频繁',
    );
  }
  const password = stringField(body, 'password');
  if (!rawUsername || !password) {
    throw new ApiError(400, 'missing_credentials', '请输入账号和密码');
  }

  const user = usernameNorm
    ? findUserByUsernameNorm(db, usernameNorm)
    : null;
  const valid = user
    ? await verifyPassword(password, user.password_hash)
    : await verifyPassword(password, await dummyHash());
  if (!user || !valid) {
    writeAudit(db, {
      action: 'auth.login_failed',
      targetType: 'user',
      targetId: rawUsername,
      ip: meta.ip,
      userAgent: meta.userAgent,
      metadata: { reason: 'credentials' },
    });
    throw new ApiError(401, 'invalid_credentials', '账号或密码不正确');
  }
  if (user.status !== 'active') {
    writeAudit(db, {
      actorUserId: user.id,
      actorUsername: user.username,
      action: 'auth.login_failed',
      targetType: 'user',
      targetId: user.id,
      ip: meta.ip,
      userAgent: meta.userAgent,
      metadata: { reason: 'disabled' },
    });
    throw new ApiError(403, 'account_disabled', '这个账号已被停用');
  }

  resetRateLimit(`login:user:${usernameKey}`);
  updateUserLogin(db, user.id, meta.ip, meta.userAgent);
  const loggedInUser = findUserById(db, user.id) ?? user;
  const session = issueSession(db, loggedInUser, meta);
  setSessionCookie(req, res, session.token, SESSION_MAX_AGE_SECONDS);
  writeAudit(db, {
    actorUserId: user.id,
    actorUsername: user.username,
    action: 'auth.login',
    targetType: 'user',
    targetId: user.id,
    ip: meta.ip,
    userAgent: meta.userAgent,
  });
  sendJson(res, 200, authPayload(db, loggedInUser, session.csrfToken));
}

function logout(
  req: IncomingMessage,
  res: ServerResponse,
  db: DatabaseSync,
  session: SessionContext,
  meta: RequestMeta,
): void {
  assertSameOrigin(req);
  assertCsrf(req, session.session);
  revokeSession(db, session.tokenHash);
  clearSessionCookie(res);
  writeAudit(db, {
    actorUserId: session.user.id,
    actorUsername: session.user.username,
    action: 'auth.logout',
    targetType: 'user',
    targetId: session.user.id,
    ip: meta.ip,
    userAgent: meta.userAgent,
  });
  sendJson(res, 200, { ok: true });
}

async function changePassword(
  req: IncomingMessage,
  res: ServerResponse,
  db: DatabaseSync,
  session: SessionContext,
  meta: RequestMeta,
): Promise<void> {
  assertSameOrigin(req);
  assertCsrf(req, session.session);
  const body = await readBody(req, 64 * 1024);
  const oldPassword = stringField(body, 'oldPassword');
  const newPassword = stringField(body, 'newPassword');
  const problem = passwordProblem(newPassword);
  if (problem) throw new ApiError(400, 'invalid_password', problem);
  const valid = await verifyPassword(oldPassword, session.user.password_hash);
  if (!valid) {
    throw new ApiError(400, 'wrong_password', '旧密码不正确');
  }
  const passwordHash = await hashPassword(newPassword);
  updateUserPassword(db, session.user.id, passwordHash, false);
  revokeUserSessions(db, session.user.id, session.tokenHash);
  writeAudit(db, {
    actorUserId: session.user.id,
    actorUsername: session.user.username,
    action: 'auth.password_change',
    targetType: 'user',
    targetId: session.user.id,
    ip: meta.ip,
    userAgent: meta.userAgent,
  });
  sendJson(res, 200, { ok: true });
}

async function uploadAvatar(
  req: IncomingMessage,
  res: ServerResponse,
  db: DatabaseSync,
  session: SessionContext,
  meta: RequestMeta,
): Promise<void> {
  assertSameOrigin(req);
  assertCsrf(req, session.session);
  rateLimit(`avatar:user:${session.user.id}`, 10, 60 * 60 * 1000, '换头像太频繁');
  if (avatarUploads.has(session.user.id)) {
    throw new ApiError(409, 'avatar_busy', '头像正在上传，请稍等一下');
  }
  avatarUploads.add(session.user.id);
  try {
    const body = await readBody(req, 2_500_000);
    const uploaded = await uploadAvatarToImageBed(session.user.id, body.image);
    let user: UserRow;
    try {
      user = updateUserAvatar(
        db,
        session.user.id,
        uploaded.url,
        uploaded.fileId,
      );
    } catch (error) {
      await deleteAvatarFile(uploaded.fileId);
      throw error;
    }
    if (session.user.avatar_file_id) {
      await deleteAvatarFile(session.user.avatar_file_id);
    }
    writeAudit(db, {
      actorUserId: session.user.id,
      actorUsername: session.user.username,
      action: 'profile.avatar_update',
      targetType: 'user',
      targetId: session.user.id,
      ip: meta.ip,
      userAgent: meta.userAgent,
      metadata: { mime: uploaded.mime, bytes: uploaded.bytes },
    });
    sendJson(res, 200, { user: toPublicUser(user) });
  } finally {
    avatarUploads.delete(session.user.id);
  }
}

async function removeAvatar(
  req: IncomingMessage,
  res: ServerResponse,
  db: DatabaseSync,
  session: SessionContext,
  meta: RequestMeta,
): Promise<void> {
  assertSameOrigin(req);
  assertCsrf(req, session.session);
  const oldFileId = session.user.avatar_file_id;
  const user = updateUserAvatar(db, session.user.id, '', '');
  if (oldFileId) await deleteAvatarFile(oldFileId);
  writeAudit(db, {
    actorUserId: session.user.id,
    actorUsername: session.user.username,
    action: 'profile.avatar_remove',
    targetType: 'user',
    targetId: session.user.id,
    ip: meta.ip,
    userAgent: meta.userAgent,
  });
  sendJson(res, 200, { user: toPublicUser(user) });
}

async function updateMe(
  req: IncomingMessage,
  res: ServerResponse,
  db: DatabaseSync,
  session: SessionContext,
  meta: RequestMeta,
): Promise<void> {
  assertSameOrigin(req);
  assertCsrf(req, session.session);
  const body = await readBody(req, 16 * 1024);
  const changes: {
    nickname?: string;
    bio?: string;
  } = {};
  if (typeof body.nickname === 'string') {
    changes.nickname = normalizeNickname(body.nickname, session.user.nickname);
  }
  if (typeof body.bio === 'string') {
    changes.bio = normalizeBio(body.bio);
  }
  if (changes.nickname === undefined && changes.bio === undefined) {
    throw new ApiError(400, 'no_changes', '没有需要修改的内容');
  }
  const user = updateUserProfile(db, session.user.id, changes);
  writeAudit(db, {
    actorUserId: session.user.id,
    actorUsername: session.user.username,
    action: 'profile.update',
    targetType: 'user',
    targetId: session.user.id,
    ip: meta.ip,
    userAgent: meta.userAgent,
    metadata: {
      nickname: changes.nickname,
      bio: changes.bio === undefined ? undefined : changes.bio.length,
    },
  });
  sendJson(res, 200, { user: toPublicUser(user) });
}

function listSessions(
  res: ServerResponse,
  db: DatabaseSync,
  session: SessionContext,
): void {
  sendJson(res, 200, {
    items: listUserSessions(db, session.user.id, session.tokenHash),
  });
}

function revokeOwnSession(
  req: IncomingMessage,
  res: ServerResponse,
  db: DatabaseSync,
  session: SessionContext,
  targetId: string,
  meta: RequestMeta,
): void {
  assertSameOrigin(req);
  assertCsrf(req, session.session);
  const row = db
    .prepare('SELECT user_id FROM sessions WHERE token_hash = ?')
    .get(targetId) as { user_id: number } | undefined;
  if (!row || row.user_id !== session.user.id) {
    throw new ApiError(404, 'session_not_found', '登录设备不存在');
  }
  revokeSession(db, targetId);
  if (targetId === session.tokenHash) clearSessionCookie(res);
  writeAudit(db, {
    actorUserId: session.user.id,
    actorUsername: session.user.username,
    action: 'auth.session_revoke',
    targetType: 'session',
    targetId: targetId.slice(0, 16),
    ip: meta.ip,
    userAgent: meta.userAgent,
  });
  sendJson(res, 200, { ok: true });
}

export async function handleAuthRoutes(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  db: DatabaseSync,
): Promise<boolean> {
  const path = url.pathname;
  const method = (req.method ?? 'GET').toUpperCase();
  const meta = { ip: getClientIp(req), userAgent: getUserAgent(req) };

  if (path === '/api/auth/register') {
    if (method !== 'POST') {
      methodNotAllowed(res, 'POST');
      return true;
    }
    await register(req, res, db, meta);
    return true;
  }

  if (path === '/api/auth/login') {
    if (method !== 'POST') {
      methodNotAllowed(res, 'POST');
      return true;
    }
    await login(req, res, db, meta);
    return true;
  }

  if (path === '/api/auth/logout') {
    if (method !== 'POST') {
      methodNotAllowed(res, 'POST');
      return true;
    }
    const session = requireUser(req, db);
    logout(req, res, db, session, meta);
    return true;
  }

  if (path === '/api/auth/me') {
    if (method !== 'GET') {
      methodNotAllowed(res, 'GET');
      return true;
    }
    const session = requireUser(req, db);
    sendJson(res, 200, authPayload(db, session.user, session.csrfToken));
    return true;
  }

  if (path === '/api/auth/password') {
    if (method !== 'POST') {
      methodNotAllowed(res, 'POST');
      return true;
    }
    const session = requireUser(req, db);
    await changePassword(req, res, db, session, meta);
    return true;
  }

  if (path === '/api/auth/sessions') {
    if (method !== 'GET') {
      methodNotAllowed(res, 'GET');
      return true;
    }
    const session = requireUser(req, db);
    listSessions(res, db, session);
    return true;
  }

  const sessionMatch = /^\/api\/auth\/sessions\/([^/]+)$/.exec(path);
  if (sessionMatch) {
    if (method !== 'DELETE') {
      methodNotAllowed(res, 'DELETE');
      return true;
    }
    const session = requireUser(req, db);
    revokeOwnSession(
      req,
      res,
      db,
      session,
      decodeURIComponent(sessionMatch[1] ?? ''),
      meta,
    );
    return true;
  }

  if (path === '/api/me/avatar') {
    if (method !== 'POST' && method !== 'DELETE') {
      methodNotAllowed(res, 'POST, DELETE');
      return true;
    }
    const session = requireUser(req, db);
    if (method === 'POST') {
      await uploadAvatar(req, res, db, session, meta);
    } else {
      await removeAvatar(req, res, db, session, meta);
    }
    return true;
  }

  if (path === '/api/me') {
    if (method !== 'PATCH') {
      methodNotAllowed(res, 'PATCH');
      return true;
    }
    const session = requireUser(req, db);
    await updateMe(req, res, db, session, meta);
    return true;
  }

  return false;
}
