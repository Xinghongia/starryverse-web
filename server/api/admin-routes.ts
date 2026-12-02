import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import { writeAudit, listAuditLogs, type AuditLogRow } from '../audit.js';
import { consumeRateLimit } from '../auth/rate-limit.js';
import { randomInviteCode } from '../auth/crypto.js';
import {
  hashPassword,
  passwordProblem,
  randomPassword,
} from '../auth/password.js';
import {
  normalizeNickname,
  normalizeUsername,
  stringField,
} from '../auth/validation.js';
import { withTransaction } from '../db/database.js';
import {
  OUTBOUND_CHANNELS_KEY,
  OUTBOUND_PROXY_KEY,
  readOutboundChannels,
  readOutboundProxyUrl,
  writeAppSetting,
} from '../db/repositories/app-settings.js';
import {
  applyOutboundChannels,
  applyOutboundProxy,
  currentOutboundChannels,
  normalizeOutboundChannels,
  normalizeProxyUrl,
  OUTBOUND_CHANNELS,
} from '../net/outbound.js';
import { resetBackgroundsCache } from '../backgrounds.js';
import {
  applyImagebedSettings,
  currentImagebedSettings,
  deleteImagebedSettings,
  parseImagebedSettings,
  writeImagebedSettings,
  type ImagebedSettings,
} from '../imagebed-settings.js';
import {
  applyCollectionChange,
  COLLECTION_KINDS,
  countAllCollections,
  countCollectionsForUser,
  countDeletedCollections,
  findCollectionItem,
  isCollectionKind,
  listCollectionItems,
} from '../db/repositories/collections.js';
import {
  countInvites,
  createInvite,
  findInviteById,
  findInviteByUsedBy,
  inviteStatus,
  listInvites,
  revokeInvite,
  toPublicInvite,
  type InviteStatus,
} from '../db/repositories/invites.js';
import {
  countActiveSessions,
  listUserSessions,
  revokeUserSessions,
} from '../db/repositories/sessions.js';
import {
  getUserStats,
  normalizeStatsRange,
} from '../db/repositories/stats.js';
import {
  countAdmins,
  countRecentUsers,
  countUsers,
  createUser,
  findUserById,
  findUserByUsernameNorm,
  listUsers,
  setUserRole,
  setUserStatus,
  toPublicUser,
  updateUserPassword,
  updateUserProfile,
  type UserRole,
  type UserRow,
  type UserStatus,
} from '../db/repositories/users.js';
import { fanqieConfig, fanqieEnabled } from '../fanqie/config.js';
import {
  FANQIE_MAX_POOL_SIZE,
  type FanqieDevice,
} from '../fanqie/device/pool.js';
import { errorMessage } from '../fanqie/errors.js';
import { getFanqiePool } from '../fanqie/service.js';
import { methodNotAllowed, sendJson } from '../http/respond.js';
import { deleteAvatarFile } from '../imagebed.js';
import {
  ApiError,
  assertCsrf,
  assertSameOrigin,
  getClientIp,
  getUserAgent,
  readBody,
  requireAdmin,
  type SessionContext,
} from './http.js';
import {
  adminBindingsPayload,
  handleAdminBindingReveal,
  type AdminBindingProvider,
} from './admin-bindings.js';
import { maskAccount } from './upstream-credentials.js';
import { Wenku8Error } from '../wenku8/client.js';
import {
  refreshWenku8Captcha,
  startWenku8CaptchaFlow,
  submitWenku8Login,
  verifyWenku8ShelfAccess,
} from '../wenku8/account.js';
import {
  clearWenku8Service,
  saveWenku8ServiceLogin,
  verifyWenku8ServiceSession,
  wenku8ServiceStatus,
} from '../wenku8/service-account.js';

interface PublicFanqieDevice {
  deviceId: string;
  status: 'active' | 'disabled';
  createdAt: number | null;
  lastUsed: number | null;
  useCount: number;
}

function publicFanqieDevice(device: FanqieDevice): PublicFanqieDevice {
  const createdAt = Date.parse(device.createdAt);
  const lastUsed = Date.parse(device.lastUsed);
  return {
    deviceId: device.deviceId,
    status: device.status === 'disabled' ? 'disabled' : 'active',
    createdAt: Number.isFinite(createdAt) ? createdAt : null,
    lastUsed: Number.isFinite(lastUsed) ? lastUsed : null,
    useCount: Number.isFinite(device.useCount) ? device.useCount : 0,
  };
}

function intParam(
  value: string | null,
  fallback: number,
  min: number,
  max: number,
): number {
  const parsed = Number.parseInt(value ?? '', 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

function timeParam(value: string | null): number | null {
  if (!value) return null;
  const numeric = Number(value);
  if (Number.isFinite(numeric) && numeric > 0) return Math.trunc(numeric);
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? null : parsed;
}

function parseMetadata(value: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(value);
    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function auditItem(row: AuditLogRow): Record<string, unknown> {
  return {
    id: row.id,
    actorUserId: row.actor_user_id,
    actorUsername: row.actor_username,
    action: row.action,
    targetType: row.target_type,
    targetId: row.target_id,
    ip: row.ip,
    userAgent: row.user_agent,
    metadata: parseMetadata(row.metadata_json),
    createdAt: row.created_at,
  };
}

function sessionCount(db: DatabaseSync, userId: number): number {
  const row = db
    .prepare(
      `SELECT COUNT(*) AS count FROM sessions
        WHERE user_id = ? AND revoked_at IS NULL AND expires_at > ?`,
    )
    .get(userId, Date.now()) as { count: number };
  return Number(row.count);
}

function userSummary(db: DatabaseSync, user: UserRow): Record<string, unknown> {
  const invite = findInviteByUsedBy(db, user.id);
  return {
    ...toPublicUser(user),
    inviteCode: invite?.code ?? null,
    inviteUsedAt: invite?.used_at ?? null,
    counts: countCollectionsForUser(db, user.id),
    sessionCount: sessionCount(db, user.id),
  };
}

function overview(res: ServerResponse, db: DatabaseSync): void {
  const now = Date.now();
  const weekAgo = now - 7 * 24 * 60 * 60 * 1000;
  const recent = listAuditLogs(db, {
    action: '',
    actor: '',
    query: '',
    from: null,
    to: null,
    page: 1,
    pageSize: 8,
  });
  sendJson(res, 200, {
    users: {
      total: countUsers(db),
      admins: countAdmins(db),
      recent7d: countRecentUsers(db, weekAgo),
    },
    sessions: { active: countActiveSessions(db) },
    invites: countInvites(db),
    collections: countAllCollections(db),
    recentLogs: recent.items.map(auditItem),
  });
}

function listUsersHandler(
  res: ServerResponse,
  db: DatabaseSync,
  url: URL,
): void {
  const page = intParam(url.searchParams.get('page'), 1, 1, 100_000);
  const pageSize = intParam(url.searchParams.get('pageSize'), 20, 5, 100);
  const roleValue = url.searchParams.get('role') ?? 'all';
  const statusValue = url.searchParams.get('status') ?? 'all';
  const role: UserRole | 'all' =
    roleValue === 'admin' || roleValue === 'user' ? roleValue : 'all';
  const status: UserStatus | 'all' =
    statusValue === 'active' || statusValue === 'disabled'
      ? statusValue
      : 'all';
  const result = listUsers(db, {
    query: url.searchParams.get('q') ?? '',
    role,
    status,
    page,
    pageSize,
  });
  sendJson(res, 200, {
    items: result.items.map((user) => userSummary(db, user)),
    total: result.total,
    page: result.page,
    pageSize: result.pageSize,
  });
}

function getUserHandler(
  res: ServerResponse,
  db: DatabaseSync,
  userId: number,
): void {
  const user = findUserById(db, userId);
  if (!user) throw new ApiError(404, 'user_not_found', '用户不存在');
  const invite = findInviteByUsedBy(db, user.id);
  sendJson(res, 200, {
    user: userSummary(db, user),
    invite: invite ? toPublicInvite(db, invite) : null,
    sessions: listUserSessions(db, user.id, ''),
    bindings: adminBindingsPayload(db, user.id),
  });
}

function userStatsHandler(
  res: ServerResponse,
  db: DatabaseSync,
  userId: number,
  url: URL,
): void {
  const user = findUserById(db, userId);
  if (!user) throw new ApiError(404, 'user_not_found', '用户不存在');
  const range = normalizeStatsRange(
    url.searchParams.get('from'),
    url.searchParams.get('to'),
  );
  sendJson(res, 200, getUserStats(db, user.id, range.from, range.to));
}

async function updateUserHandler(
  req: IncomingMessage,
  res: ServerResponse,
  db: DatabaseSync,
  admin: SessionContext,
  userId: number,
): Promise<void> {
  assertSameOrigin(req);
  assertCsrf(req, admin.session);
  const user = findUserById(db, userId);
  if (!user) throw new ApiError(404, 'user_not_found', '用户不存在');
  const body = await readBody(req, 16 * 1024);
  const nextUsername =
    typeof body.username === 'string' ? body.username.trim() : undefined;
  const nextUsernameNorm =
    nextUsername !== undefined ? normalizeUsername(nextUsername) : undefined;
  if (nextUsername !== undefined && !nextUsernameNorm) {
    throw new ApiError(
      400,
      'invalid_username',
      '用户名需要 2–24 位字母、数字或下划线',
    );
  }
  const nextNickname =
    typeof body.nickname === 'string'
      ? normalizeNickname(body.nickname, user.nickname)
      : undefined;
  const nextRole: UserRole | undefined =
    body.role === 'admin' || body.role === 'user' ? body.role : undefined;
  const nextStatus: UserStatus | undefined =
    body.status === 'active' || body.status === 'disabled'
      ? body.status
      : undefined;
  if (
    nextUsername === undefined &&
    nextNickname === undefined &&
    !nextRole &&
    !nextStatus
  ) {
    throw new ApiError(400, 'no_changes', '没有需要修改的内容');
  }
  if (user.id === admin.user.id && (nextRole === 'user' || nextStatus === 'disabled')) {
    throw new ApiError(400, 'cannot_change_self', '不能降级或停用自己的账号');
  }
  if (nextUsernameNorm && nextUsernameNorm !== user.username_norm) {
    const existing = findUserByUsernameNorm(db, nextUsernameNorm);
    if (existing && existing.id !== user.id) {
      throw new ApiError(409, 'username_taken', '这个用户名已经被使用');
    }
  }
  const losingAdmin =
    user.role === 'admin' &&
    (nextRole === 'user' || nextStatus === 'disabled');
  if (losingAdmin && countAdmins(db) <= 1) {
    throw new ApiError(400, 'last_admin', '至少需要保留一个可用的管理员');
  }
  try {
    withTransaction(db, () => {
      if (nextUsername !== undefined || nextNickname !== undefined) {
        updateUserProfile(db, user.id, {
          ...(nextUsername !== undefined && nextUsernameNorm
            ? { username: nextUsername, usernameNorm: nextUsernameNorm }
            : {}),
          ...(nextNickname !== undefined ? { nickname: nextNickname } : {}),
        });
      }
      if (nextRole) setUserRole(db, user.id, nextRole);
      if (nextStatus) {
        setUserStatus(db, user.id, nextStatus);
        if (nextStatus === 'disabled') revokeUserSessions(db, user.id);
      }
    });
  } catch (error) {
    if (
      error instanceof Error &&
      error.message.includes('UNIQUE constraint failed: users.username_norm')
    ) {
      throw new ApiError(409, 'username_taken', '这个用户名已经被使用');
    }
    throw error;
  }
  writeAudit(db, {
    actorUserId: admin.user.id,
    actorUsername: admin.user.username,
    action: 'admin.user_update',
    targetType: 'user',
    targetId: user.id,
    ip: getClientIp(req),
    userAgent: getUserAgent(req),
    metadata: {
      username: nextUsername,
      nickname: nextNickname,
      role: nextRole,
      status: nextStatus,
    },
  });
  const updated = findUserById(db, user.id);
  sendJson(res, 200, { user: updated ? userSummary(db, updated) : null });
}

async function createUserHandler(
  req: IncomingMessage,
  res: ServerResponse,
  db: DatabaseSync,
  admin: SessionContext,
): Promise<void> {
  assertSameOrigin(req);
  assertCsrf(req, admin.session);
  const body = await readBody(req, 16 * 1024);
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
  const role: UserRole =
    body.role === 'admin' || body.role === 'user' ? body.role : 'user';
  const status: UserStatus =
    body.status === 'disabled' ? 'disabled' : 'active';
  let password = stringField(body, 'password');
  const generatedPassword = !password;
  if (generatedPassword) {
    password = randomPassword(14);
  } else {
    const problem = passwordProblem(password);
    if (problem) throw new ApiError(400, 'invalid_password', problem);
  }
  if (findUserByUsernameNorm(db, usernameNorm)) {
    throw new ApiError(409, 'username_taken', '这个用户名已经被注册');
  }
  const passwordHash = await hashPassword(password);
  let user: UserRow;
  try {
    user = createUser(db, {
      username: rawUsername,
      usernameNorm,
      nickname,
      passwordHash,
      role,
      status,
      mustChangePassword: true,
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
  writeAudit(db, {
    actorUserId: admin.user.id,
    actorUsername: admin.user.username,
    action: 'admin.user_create',
    targetType: 'user',
    targetId: user.id,
    ip: getClientIp(req),
    userAgent: getUserAgent(req),
    metadata: { role, status, generatedPassword },
  });
  sendJson(res, 201, {
    user: userSummary(db, user),
    initialPassword: generatedPassword ? password : undefined,
  });
}

async function deleteUserHandler(
  req: IncomingMessage,
  res: ServerResponse,
  db: DatabaseSync,
  admin: SessionContext,
  userId: number,
): Promise<void> {
  assertSameOrigin(req);
  assertCsrf(req, admin.session);
  const user = findUserById(db, userId);
  if (!user) throw new ApiError(404, 'user_not_found', '用户不存在');
  if (user.id === admin.user.id) {
    throw new ApiError(400, 'cannot_delete_self', '不能删除自己的账号');
  }
  if (
    user.role === 'admin' &&
    user.status === 'active' &&
    countAdmins(db) <= 1
  ) {
    throw new ApiError(400, 'last_admin', '至少需要保留一个可用的管理员');
  }
  const body = await readBody(req, 8 * 1024);
  const confirmUsername = stringField(body, 'confirmUsername').trim();
  if (confirmUsername !== user.username) {
    throw new ApiError(
      400,
      'confirm_mismatch',
      '请输入完整用户名确认删除',
    );
  }
  const avatarFileId = user.avatar_file_id;
  const now = Date.now();
  withTransaction(db, () => {
    db.prepare('DELETE FROM invite_redemptions WHERE user_id = ?').run(user.id);
    db.prepare(
      `UPDATE invite_codes
          SET used_by = NULL, revoked_at = COALESCE(revoked_at, ?)
        WHERE used_by = ?`,
    ).run(now, user.id);
    db.prepare('UPDATE invite_codes SET created_by = ? WHERE created_by = ?').run(
      admin.user.id,
      user.id,
    );
    db.prepare('DELETE FROM users WHERE id = ?').run(user.id);
  });
  if (avatarFileId) await deleteAvatarFile(avatarFileId);
  writeAudit(db, {
    actorUserId: admin.user.id,
    actorUsername: admin.user.username,
    action: 'admin.user_delete',
    targetType: 'user',
    targetId: user.id,
    ip: getClientIp(req),
    userAgent: getUserAgent(req),
    metadata: {
      username: user.username,
      nickname: user.nickname,
      role: user.role,
      status: user.status,
      hadAvatar: Boolean(avatarFileId),
    },
  });
  sendJson(res, 200, { ok: true });
}

async function resetPasswordHandler(
  req: IncomingMessage,
  res: ServerResponse,
  db: DatabaseSync,
  admin: SessionContext,
  userId: number,
): Promise<void> {
  assertSameOrigin(req);
  assertCsrf(req, admin.session);
  const user = findUserById(db, userId);
  if (!user) throw new ApiError(404, 'user_not_found', '用户不存在');
  const temporary = randomPassword(14);
  const passwordHash = await hashPassword(temporary);
  updateUserPassword(db, user.id, passwordHash, true);
  revokeUserSessions(db, user.id);
  writeAudit(db, {
    actorUserId: admin.user.id,
    actorUsername: admin.user.username,
    action: 'admin.user_reset_password',
    targetType: 'user',
    targetId: user.id,
    ip: getClientIp(req),
    userAgent: getUserAgent(req),
  });
  sendJson(res, 200, { password: temporary });
}

function revokeSessionsHandler(
  req: IncomingMessage,
  res: ServerResponse,
  db: DatabaseSync,
  admin: SessionContext,
  userId: number,
): void {
  assertSameOrigin(req);
  assertCsrf(req, admin.session);
  const user = findUserById(db, userId);
  if (!user) throw new ApiError(404, 'user_not_found', '用户不存在');
  revokeUserSessions(db, user.id);
  writeAudit(db, {
    actorUserId: admin.user.id,
    actorUsername: admin.user.username,
    action: 'admin.user_sessions_revoke',
    targetType: 'user',
    targetId: user.id,
    ip: getClientIp(req),
    userAgent: getUserAgent(req),
  });
  sendJson(res, 200, { ok: true });
}

async function batchUsersHandler(
  req: IncomingMessage,
  res: ServerResponse,
  db: DatabaseSync,
  admin: SessionContext,
): Promise<void> {
  assertSameOrigin(req);
  assertCsrf(req, admin.session);
  const body = await readBody(req, 32 * 1024);
  const action =
    body.action === 'disable' ||
    body.action === 'enable' ||
    body.action === 'revoke-sessions'
      ? body.action
      : '';
  if (!action) {
    throw new ApiError(400, 'invalid_action', '批量操作类型不正确');
  }
  const rawIds = Array.isArray(body.ids) ? body.ids : [];
  const ids = [
    ...new Set(
      rawIds
        .filter((value): value is number => typeof value === 'number')
        .map((value) => Math.trunc(value))
        .filter((value) => value > 0),
    ),
  ].slice(0, 100);
  if (ids.length === 0) {
    throw new ApiError(400, 'invalid_ids', '请选择要操作的用户');
  }
  let updated = 0;
  const skipped: { id: number; reason: string }[] = [];
  withTransaction(db, () => {
    for (const id of ids) {
      const user = findUserById(db, id);
      if (!user) {
        skipped.push({ id, reason: 'not_found' });
        continue;
      }
      if (action === 'disable') {
        if (user.id === admin.user.id) {
          skipped.push({ id, reason: 'cannot_disable_self' });
          continue;
        }
        if (
          user.role === 'admin' &&
          user.status === 'active' &&
          countAdmins(db) <= 1
        ) {
          skipped.push({ id, reason: 'last_admin' });
          continue;
        }
        setUserStatus(db, user.id, 'disabled');
        revokeUserSessions(db, user.id);
        updated += 1;
        continue;
      }
      if (action === 'enable') {
        setUserStatus(db, user.id, 'active');
        updated += 1;
        continue;
      }
      revokeUserSessions(db, user.id);
      updated += 1;
    }
  });
  writeAudit(db, {
    actorUserId: admin.user.id,
    actorUsername: admin.user.username,
    action: 'admin.user_batch',
    targetType: 'user',
    targetId: '',
    ip: getClientIp(req),
    userAgent: getUserAgent(req),
    metadata: { action, ids, updated, skipped: skipped.length },
  });
  sendJson(res, 200, { updated, skipped });
}

function userCollectionsHandler(
  req: IncomingMessage,
  res: ServerResponse,
  db: DatabaseSync,
  admin: SessionContext,
  userId: number,
  url: URL,
): void {
  const user = findUserById(db, userId);
  if (!user) throw new ApiError(404, 'user_not_found', '用户不存在');
  const kind = url.searchParams.get('kind') ?? 'shelf';
  if (kind === 'all') {
    // 详情页一次取全部分类，切 Tab 不再每个分类都发请求、写一条审计。
    const results = COLLECTION_KINDS.map((entryKind) => {
      const rows = listCollectionItems(db, user.id, entryKind, { limit: 500 });
      return {
        kind: entryKind,
        items: rows.map((row) => ({
          key: row.item_key,
          updatedAt: row.updated_at,
          deleted: row.deleted === 1,
          deletedAt: row.deleted_at,
          payload: row.payload_json ? parseMetadata(row.payload_json) : null,
        })),
        deletedCount: countDeletedCollections(db, user.id, entryKind),
      };
    });
    writeAudit(db, {
      actorUserId: admin.user.id,
      actorUsername: admin.user.username,
      action: 'admin.collection_view',
      targetType: 'user',
      targetId: user.id,
      ip: getClientIp(req),
      userAgent: getUserAgent(req),
      metadata: { kind: 'all' },
    });
    sendJson(res, 200, { results });
    return;
  }
  if (!isCollectionKind(kind)) {
    throw new ApiError(400, 'invalid_kind', '云端数据类型不正确');
  }
  const rows = listCollectionItems(db, user.id, kind, {
    includeDeleted: url.searchParams.get('includeDeleted') === '1',
    limit: 500,
  });
  writeAudit(db, {
    actorUserId: admin.user.id,
    actorUsername: admin.user.username,
    action: 'admin.collection_view',
    targetType: 'user',
    targetId: user.id,
    ip: getClientIp(req),
    userAgent: getUserAgent(req),
    metadata: { kind },
  });
  sendJson(res, 200, {
    kind,
    items: rows.map((row) => ({
      key: row.item_key,
      updatedAt: row.updated_at,
      deleted: row.deleted === 1,
      deletedAt: row.deleted_at,
      payload: row.payload_json ? parseMetadata(row.payload_json) : null,
    })),
    deletedCount: countDeletedCollections(db, user.id, kind),
  });
}

async function deleteUserCollectionHandler(
  req: IncomingMessage,
  res: ServerResponse,
  db: DatabaseSync,
  admin: SessionContext,
  userId: number,
  url: URL,
): Promise<void> {
  assertSameOrigin(req);
  assertCsrf(req, admin.session);
  const user = findUserById(db, userId);
  if (!user) throw new ApiError(404, 'user_not_found', '用户不存在');
  const kind = url.searchParams.get('kind') ?? '';
  if (!isCollectionKind(kind)) {
    throw new ApiError(400, 'invalid_kind', '云端数据类型不正确');
  }
  const key = (url.searchParams.get('key') ?? '').trim();
  if (!key || key.length > 200) {
    throw new ApiError(400, 'invalid_key', '云端记录编号不正确');
  }
  const existing = findCollectionItem(db, user.id, kind, key);
  if (!existing) {
    throw new ApiError(404, 'collection_not_found', '这条云端记录不存在');
  }
  if (existing.deleted === 1) {
    throw new ApiError(409, 'collection_already_deleted', '这条记录已经删除');
  }
  const updatedAt = Math.max(Date.now(), existing.updated_at + 1);
  applyCollectionChange(db, user.id, {
    kind,
    key,
    updatedAt,
    deleted: true,
    payload: null,
  });
  writeAudit(db, {
    actorUserId: admin.user.id,
    actorUsername: admin.user.username,
    action: 'admin.collection_delete',
    targetType: 'user',
    targetId: user.id,
    ip: getClientIp(req),
    userAgent: getUserAgent(req),
    metadata: { kind, key },
  });
  sendJson(res, 200, { ok: true });
}

function listInvitesHandler(
  res: ServerResponse,
  db: DatabaseSync,
  url: URL,
): void {
  const statusValue = url.searchParams.get('status') ?? 'all';
  const status: InviteStatus | 'all' =
    statusValue === 'unused' ||
    statusValue === 'used' ||
    statusValue === 'expired' ||
    statusValue === 'revoked'
      ? statusValue
      : 'all';
  const page = intParam(url.searchParams.get('page'), 1, 1, 100_000);
  const pageSize = intParam(url.searchParams.get('pageSize'), 20, 5, 100);
  const result = listInvites(db, {
    status,
    query: url.searchParams.get('q') ?? '',
    page,
    pageSize,
  });
  sendJson(res, 200, {
    items: result.items.map((invite) => toPublicInvite(db, invite)),
    total: result.total,
    page: result.page,
    pageSize: result.pageSize,
  });
}

async function createInvitesHandler(
  req: IncomingMessage,
  res: ServerResponse,
  db: DatabaseSync,
  admin: SessionContext,
): Promise<void> {
  assertSameOrigin(req);
  assertCsrf(req, admin.session);
  const body = await readBody(req, 16 * 1024);
  const count = Math.min(
    20,
    Math.max(1, typeof body.count === 'number' ? Math.trunc(body.count) : 1),
  );
  const days = Math.min(
    365,
    Math.max(
      0,
      typeof body.expiresInDays === 'number' &&
        Number.isFinite(body.expiresInDays)
        ? Math.trunc(body.expiresInDays)
        : 7,
    ),
  );
  const note =
    typeof body.note === 'string' ? body.note.trim().slice(0, 100) : '';
  const expiresAt = days > 0 ? Date.now() + days * 24 * 60 * 60 * 1000 : null;
  const items = [];
  for (let index = 0; index < count; index += 1) {
    let invite = null;
    for (let attempt = 0; attempt < 5 && !invite; attempt += 1) {
      const code = randomInviteCode();
      try {
        invite = createInvite(db, {
          code,
          note,
          createdBy: admin.user.id,
          expiresAt,
        });
      } catch (error) {
        if (
          !(error instanceof Error) ||
          !error.message.includes('UNIQUE constraint failed: invite_codes.code')
        ) {
          throw error;
        }
      }
    }
    if (!invite) {
      throw new ApiError(500, 'invite_generate_failed', '邀请码生成失败，请重试');
    }
    writeAudit(db, {
      actorUserId: admin.user.id,
      actorUsername: admin.user.username,
      action: 'invite.create',
      targetType: 'invite',
      targetId: invite.id,
      ip: getClientIp(req),
      userAgent: getUserAgent(req),
      metadata: { code: invite.code, expiresAt, note },
    });
    items.push(toPublicInvite(db, invite));
  }
  sendJson(res, 201, { items });
}

function revokeInviteHandler(
  req: IncomingMessage,
  res: ServerResponse,
  db: DatabaseSync,
  admin: SessionContext,
  inviteId: number,
): void {
  assertSameOrigin(req);
  assertCsrf(req, admin.session);
  const invite = findInviteById(db, inviteId);
  if (!invite) throw new ApiError(404, 'invite_not_found', '邀请码不存在');
  if (inviteStatus(invite) === 'used') {
    throw new ApiError(409, 'invite_used', '已经使用的邀请码不能撤销');
  }
  if (!revokeInvite(db, invite.id)) {
    throw new ApiError(409, 'invite_not_revocable', '邀请码当前不能撤销');
  }
  writeAudit(db, {
    actorUserId: admin.user.id,
    actorUsername: admin.user.username,
    action: 'invite.revoke',
    targetType: 'invite',
    targetId: invite.id,
    ip: getClientIp(req),
    userAgent: getUserAgent(req),
    metadata: { code: invite.code },
  });
  const updated = findInviteById(db, invite.id);
  sendJson(res, 200, {
    invite: updated ? toPublicInvite(db, updated) : null,
  });
}

async function updateInviteHandler(
  req: IncomingMessage,
  res: ServerResponse,
  db: DatabaseSync,
  admin: SessionContext,
  inviteId: number,
): Promise<void> {
  assertSameOrigin(req);
  assertCsrf(req, admin.session);
  const invite = findInviteById(db, inviteId);
  if (!invite) throw new ApiError(404, 'invite_not_found', '邀请码不存在');
  if (invite.used_by) {
    throw new ApiError(409, 'invite_used', '已经使用的邀请码不能修改');
  }
  if (invite.revoked_at) {
    throw new ApiError(409, 'invite_revoked', '已经撤销的邀请码不能修改');
  }
  const body = await readBody(req, 16 * 1024);
  let note = invite.note;
  let expiresAt = invite.expires_at;
  let changed = false;
  if (typeof body.note === 'string') {
    note = body.note.trim().slice(0, 100);
    changed = true;
  }
  if (
    typeof body.expiresInDays === 'number' &&
    Number.isFinite(body.expiresInDays)
  ) {
    const days = Math.min(365, Math.max(0, Math.trunc(body.expiresInDays)));
    expiresAt = days > 0 ? Date.now() + days * 24 * 60 * 60 * 1000 : null;
    changed = true;
  }
  if (!changed) {
    throw new ApiError(400, 'no_changes', '没有需要修改的内容');
  }
  db.prepare(
    'UPDATE invite_codes SET note = ?, expires_at = ? WHERE id = ?',
  ).run(note, expiresAt, invite.id);
  writeAudit(db, {
    actorUserId: admin.user.id,
    actorUsername: admin.user.username,
    action: 'admin.invite_update',
    targetType: 'invite',
    targetId: invite.id,
    ip: getClientIp(req),
    userAgent: getUserAgent(req),
    metadata: { code: invite.code, note, expiresAt },
  });
  const updated = findInviteById(db, invite.id);
  sendJson(res, 200, {
    invite: updated ? toPublicInvite(db, updated) : null,
  });
}

async function deleteInviteHandler(
  req: IncomingMessage,
  res: ServerResponse,
  db: DatabaseSync,
  admin: SessionContext,
  inviteId: number,
): Promise<void> {
  assertSameOrigin(req);
  assertCsrf(req, admin.session);
  const invite = findInviteById(db, inviteId);
  if (!invite) throw new ApiError(404, 'invite_not_found', '邀请码不存在');
  if (invite.used_by) {
    throw new ApiError(409, 'invite_used', '已经使用的邀请码保留作记录，不能删除');
  }
  withTransaction(db, () => {
    db.prepare('DELETE FROM invite_redemptions WHERE code_id = ?').run(invite.id);
    db.prepare('DELETE FROM invite_codes WHERE id = ?').run(invite.id);
  });
  writeAudit(db, {
    actorUserId: admin.user.id,
    actorUsername: admin.user.username,
    action: 'admin.invite_delete',
    targetType: 'invite',
    targetId: invite.id,
    ip: getClientIp(req),
    userAgent: getUserAgent(req),
    metadata: { code: invite.code, status: inviteStatus(invite) },
  });
  sendJson(res, 200, { ok: true });
}

function logFilters(url: URL): {
  action: string;
  actor: string;
  query: string;
  from: number | null;
  to: number | null;
} {
  return {
    action: (url.searchParams.get('action') ?? '').trim(),
    actor: (url.searchParams.get('actor') ?? '').trim(),
    query: (url.searchParams.get('q') ?? '').trim(),
    from: timeParam(url.searchParams.get('from')),
    to: timeParam(url.searchParams.get('to')),
  };
}

async function batchInvitesHandler(
  req: IncomingMessage,
  res: ServerResponse,
  db: DatabaseSync,
  admin: SessionContext,
): Promise<void> {
  assertSameOrigin(req);
  assertCsrf(req, admin.session);
  const body = await readBody(req, 32 * 1024);
  const action =
    body.action === 'revoke' || body.action === 'delete' ? body.action : '';
  if (!action) {
    throw new ApiError(400, 'invalid_action', '批量操作类型不正确');
  }
  const rawIds = Array.isArray(body.ids) ? body.ids : [];
  const ids = [
    ...new Set(
      rawIds
        .filter((value): value is number => typeof value === 'number')
        .map((value) => Math.trunc(value))
        .filter((value) => value > 0),
    ),
  ].slice(0, 100);
  if (ids.length === 0) {
    throw new ApiError(400, 'invalid_ids', '请选择要操作的邀请码');
  }
  let updated = 0;
  const skipped: { id: number; reason: string }[] = [];
  withTransaction(db, () => {
    for (const id of ids) {
      const invite = findInviteById(db, id);
      if (!invite) {
        skipped.push({ id, reason: 'not_found' });
        continue;
      }
      if (invite.used_by) {
        skipped.push({ id, reason: 'used' });
        continue;
      }
      if (action === 'revoke') {
        if (invite.revoked_at) {
          skipped.push({ id, reason: 'revoked' });
          continue;
        }
        if (revokeInvite(db, invite.id)) updated += 1;
        else skipped.push({ id, reason: 'not_revocable' });
        continue;
      }
      db.prepare('DELETE FROM invite_redemptions WHERE code_id = ?').run(
        invite.id,
      );
      db.prepare('DELETE FROM invite_codes WHERE id = ?').run(invite.id);
      updated += 1;
    }
  });
  writeAudit(db, {
    actorUserId: admin.user.id,
    actorUsername: admin.user.username,
    action: 'admin.invite_batch',
    targetType: 'invite',
    targetId: '',
    ip: getClientIp(req),
    userAgent: getUserAgent(req),
    metadata: { action, ids, updated, skipped: skipped.length },
  });
  sendJson(res, 200, { updated, skipped });
}

function logsHandler(res: ServerResponse, db: DatabaseSync, url: URL): void {
  const page = intParam(url.searchParams.get('page'), 1, 1, 100_000);
  const pageSize = intParam(url.searchParams.get('pageSize'), 20, 5, 100);
  const result = listAuditLogs(db, {
    ...logFilters(url),
    page,
    pageSize,
  });
  sendJson(res, 200, {
    items: result.items.map(auditItem),
    total: result.total,
    page: result.page,
    pageSize: result.pageSize,
  });
}

function csvCell(value: unknown): string {
  let text = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

function logsExportHandler(
  req: IncomingMessage,
  res: ServerResponse,
  db: DatabaseSync,
  admin: SessionContext,
  url: URL,
): void {
  const filters = logFilters(url);
  const result = listAuditLogs(db, {
    ...filters,
    page: 1,
    pageSize: 20_000,
  });
  const header = [
    '时间',
    '操作',
    '操作者',
    '操作者UID',
    '对象类型',
    '对象ID',
    'IP',
    '设备',
    '详情',
  ];
  const lines = [header.map(csvCell).join(',')];
  for (const row of result.items) {
    lines.push(
      [
        new Date(row.created_at).toISOString(),
        row.action,
        row.actor_username,
        row.actor_user_id ?? '',
        row.target_type,
        row.target_id,
        row.ip,
        row.user_agent,
        row.metadata_json,
      ]
        .map(csvCell)
        .join(','),
    );
  }
  writeAudit(db, {
    actorUserId: admin.user.id,
    actorUsername: admin.user.username,
    action: 'admin.logs_export',
    targetType: 'audit_log',
    targetId: '',
    ip: getClientIp(req),
    userAgent: getUserAgent(req),
    metadata: { rows: result.items.length, ...filters },
  });
  const date = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  res.statusCode = 200;
  res.setHeader('content-type', 'text/csv; charset=utf-8');
  res.setHeader(
    'content-disposition',
    `attachment; filename="audit-logs-${date}.csv"`,
  );
  res.setHeader('cache-control', 'no-store, max-age=0');
  res.setHeader('x-content-type-options', 'nosniff');
  res.end(`\uFEFF${lines.join('\r\n')}`);
}

async function fanqieDevicesHandler(res: ServerResponse): Promise<void> {
  const devices = await getFanqiePool().listDevices();
  devices.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  sendJson(
    res,
    200,
    {
      enabled: fanqieEnabled(),
      targetSize: fanqieConfig.deviceCount,
      maxPoolSize: FANQIE_MAX_POOL_SIZE,
      devices: devices.map(publicFanqieDevice),
    },
    0,
  );
}

async function replaceFanqieDeviceHandler(
  req: IncomingMessage,
  res: ServerResponse,
  db: DatabaseSync,
  admin: SessionContext,
): Promise<void> {
  assertSameOrigin(req);
  assertCsrf(req, admin.session);
  if (!fanqieEnabled()) {
    throw new ApiError(503, 'fanqie_disabled', '番茄模块未启用');
  }
  const body = await readBody(req, 4 * 1024);
  const deviceId =
    typeof body.deviceId === 'string' ? body.deviceId.trim() : '';
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(deviceId)) {
    throw new ApiError(400, 'invalid_device', '设备 ID 不正确');
  }

  const pool = getFanqiePool();
  const devices = await pool.listDevices();
  if (!devices.some((device) => device.deviceId === deviceId)) {
    throw new ApiError(404, 'device_not_found', '设备不存在，请刷新后再试');
  }

  let replacement: FanqieDevice;
  try {
    replacement = await pool.replaceFailed(deviceId);
  } catch (error) {
    console.warn(`admin fanqie device replacement failed: ${errorMessage(error)}`);
    throw new ApiError(
      502,
      'fanqie_device_replace_failed',
      '换设备失败，请稍后再试',
    );
  }

  writeAudit(db, {
    actorUserId: admin.user.id,
    actorUsername: admin.user.username,
    action: 'admin.fanqie_device_replace',
    targetType: 'fanqie_device',
    targetId: deviceId,
    ip: getClientIp(req),
    userAgent: getUserAgent(req),
    metadata: { newDeviceId: replacement.deviceId },
  });
  sendJson(res, 200, { device: publicFanqieDevice(replacement) }, 0);
}

async function cleanupLogsHandler(
  req: IncomingMessage,
  res: ServerResponse,
  db: DatabaseSync,
  admin: SessionContext,
): Promise<void> {
  assertSameOrigin(req);
  assertCsrf(req, admin.session);
  const body = await readBody(req, 8 * 1024);
  if (typeof body.days !== 'number' || !Number.isFinite(body.days)) {
    throw new ApiError(400, 'invalid_days', '请填写清理天数');
  }
  const days = Math.trunc(body.days);
  if (days < 0 || days > 3650) {
    throw new ApiError(
      400,
      'invalid_days',
      '清理天数需要在 0–3650 天之间（0 表示删除全部）',
    );
  }
  const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
  const result = db
    .prepare('DELETE FROM audit_logs WHERE created_at < ?')
    .run(cutoff);
  const deleted = Number(result.changes);
  writeAudit(db, {
    actorUserId: admin.user.id,
    actorUsername: admin.user.username,
    action: 'admin.logs_cleanup',
    targetType: 'audit_log',
    targetId: '',
    ip: getClientIp(req),
    userAgent: getUserAgent(req),
    metadata: { days, cutoff, deleted },
  });
  sendJson(res, 200, { deleted });
}

function settingsHandler(res: ServerResponse, db: DatabaseSync): void {
  sendJson(res, 200, {
    outboundProxyUrl: readOutboundProxyUrl(db),
    outboundChannels: readOutboundChannels(db),
    imagebed: currentImagebedSettings(),
    wenku8: wenku8ServiceStatus(db),
  });
}

function wenku8AdminError(error: unknown): never {
  if (error instanceof Wenku8Error) {
    throw new ApiError(error.status, error.code, error.message);
  }
  throw error;
}

function adminRateLimit(key: string, limit: number, windowMs: number): void {
  const result = consumeRateLimit(key, limit, windowMs);
  if (result.allowed) return;
  throw new ApiError(
    429,
    'too_many_requests',
    `操作太频繁，请 ${result.retryAfter} 秒后再试`,
    result.retryAfter,
  );
}

async function wenku8ServiceCaptchaHandler(
  req: IncomingMessage,
  res: ServerResponse,
  admin: SessionContext,
): Promise<void> {
  assertSameOrigin(req);
  assertCsrf(req, admin.session);
  adminRateLimit(`wenku8:service:captcha:${admin.user.id}`, 30, 60 * 60 * 1000);
  try {
    const flow = await startWenku8CaptchaFlow(admin.user.id, 'service');
    sendJson(res, 200, flow);
  } catch (error) {
    wenku8AdminError(error);
  }
}

async function wenku8ServiceCaptchaRefreshHandler(
  req: IncomingMessage,
  res: ServerResponse,
  admin: SessionContext,
): Promise<void> {
  assertSameOrigin(req);
  assertCsrf(req, admin.session);
  adminRateLimit(
    `wenku8:service:captcha:${admin.user.id}`,
    30,
    60 * 60 * 1000,
  );
  const body = await readBody(req, 4 * 1024);
  const flowId = stringField(body, 'flowId').slice(0, 80);
  if (!flowId) throw new ApiError(400, 'missing_flow', '验证码会话缺失');
  try {
    const flow = await refreshWenku8Captcha(
      admin.user.id,
      flowId,
      'service',
    );
    sendJson(res, 200, flow);
  } catch (error) {
    wenku8AdminError(error);
  }
}

async function wenku8ServiceLoginHandler(
  req: IncomingMessage,
  res: ServerResponse,
  db: DatabaseSync,
  admin: SessionContext,
): Promise<void> {
  assertSameOrigin(req);
  assertCsrf(req, admin.session);
  adminRateLimit(`wenku8:service:login:${admin.user.id}`, 10, 5 * 60 * 1000);
  adminRateLimit(
    `wenku8:service:login:ip:${getClientIp(req)}`,
    20,
    5 * 60 * 1000,
  );
  const body = await readBody(req, 8 * 1024);
  const flowId = stringField(body, 'flowId').slice(0, 80);
  const username = stringField(body, 'username').trim().slice(0, 30);
  const password = stringField(body, 'password').slice(0, 100);
  const checkcode = stringField(body, 'checkcode').trim().slice(0, 8);
  const savePassword = body.savePassword !== false;
  if (!flowId || !username || !password || !checkcode) {
    throw new ApiError(
      400,
      'missing_fields',
      '请填写账号、密码和验证码',
    );
  }
  try {
    const outcome = await submitWenku8Login(
      admin.user.id,
      flowId,
      username,
      password,
      checkcode,
      'service',
    );
    await verifyWenku8ShelfAccess(outcome.cookies);
    saveWenku8ServiceLogin(db, {
      username: outcome.user.username,
      password,
      cookies: outcome.cookies,
      savePassword,
      updatedBy: admin.user.id,
    });
    writeAudit(db, {
      actorUserId: admin.user.id,
      actorUsername: admin.user.username,
      action: 'wenku8.service_login',
      targetType: 'settings',
      targetId: 'wenku8',
      ip: getClientIp(req),
      userAgent: getUserAgent(req),
      metadata: {
        savedPassword: savePassword,
        usernameMasked: maskAccount(outcome.user.username),
      },
    });
    sendJson(res, 200, {
      ok: true,
      service: wenku8ServiceStatus(db),
    });
  } catch (error) {
    wenku8AdminError(error);
  }
}

async function wenku8ServiceVerifyHandler(
  req: IncomingMessage,
  res: ServerResponse,
  db: DatabaseSync,
  admin: SessionContext,
): Promise<void> {
  assertSameOrigin(req);
  assertCsrf(req, admin.session);
  adminRateLimit(`wenku8:service:verify:${admin.user.id}`, 10, 60 * 60 * 1000);
  try {
    const ok = await verifyWenku8ServiceSession(db);
    writeAudit(db, {
      actorUserId: admin.user.id,
      actorUsername: admin.user.username,
      action: 'wenku8.service_verify',
      targetType: 'settings',
      targetId: 'wenku8',
      ip: getClientIp(req),
      userAgent: getUserAgent(req),
      metadata: { ok },
    });
    if (!ok) {
      throw new ApiError(
        409,
        'relogin_required',
        '文库8 服务账号登录已失效，请重新登录',
      );
    }
    sendJson(res, 200, { ok: true, service: wenku8ServiceStatus(db) });
  } catch (error) {
    wenku8AdminError(error);
  }
}

async function wenku8ServiceClearHandler(
  req: IncomingMessage,
  res: ServerResponse,
  db: DatabaseSync,
  admin: SessionContext,
): Promise<void> {
  assertSameOrigin(req);
  assertCsrf(req, admin.session);
  adminRateLimit(`wenku8:service:clear:${admin.user.id}`, 10, 60 * 60 * 1000);
  clearWenku8Service(db);
  writeAudit(db, {
    actorUserId: admin.user.id,
    actorUsername: admin.user.username,
    action: 'wenku8.service_clear',
    targetType: 'settings',
    targetId: 'wenku8',
    ip: getClientIp(req),
    userAgent: getUserAgent(req),
    metadata: {},
  });
  sendJson(res, 200, { ok: true, service: wenku8ServiceStatus(db) });
}

function parseOutboundChannels(value: unknown): ReturnType<
  typeof normalizeOutboundChannels
> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new ApiError(400, 'invalid_channels', '频道线路参数不正确');
  }
  const record = value as Record<string, unknown>;
  for (const channel of OUTBOUND_CHANNELS) {
    const mode = record[channel];
    if (mode !== undefined && mode !== 'direct' && mode !== 'proxy') {
      throw new ApiError(
        400,
        'invalid_channels',
        '频道线路只能选择直连或代理',
      );
    }
  }
  return normalizeOutboundChannels(record);
}

async function updateSettingsHandler(
  req: IncomingMessage,
  res: ServerResponse,
  db: DatabaseSync,
  admin: SessionContext,
): Promise<void> {
  assertSameOrigin(req);
  assertCsrf(req, admin.session);
  const body = await readBody(req, 8 * 1024);
  if (typeof body.outboundProxyUrl !== 'string') {
    throw new ApiError(400, 'invalid_proxy', '代理地址格式不正确');
  }
  let normalized = '';
  try {
    normalized = normalizeProxyUrl(body.outboundProxyUrl);
  } catch (error) {
    throw new ApiError(
      400,
      'invalid_proxy',
      error instanceof Error ? error.message : '代理地址格式不正确',
    );
  }
  const channels =
    body.outboundChannels === undefined
      ? null
      : parseOutboundChannels(body.outboundChannels);
  let imagebed: ImagebedSettings | null = null;
  if (body.imagebed !== undefined) {
    try {
      imagebed = parseImagebedSettings(body.imagebed);
    } catch (error) {
      throw new ApiError(
        400,
        'invalid_imagebed',
        error instanceof Error ? error.message : '图床设置格式不正确',
      );
    }
  }

  writeAppSetting(db, OUTBOUND_PROXY_KEY, { url: normalized });
  applyOutboundProxy(normalized);
  if (channels) {
    writeAppSetting(db, OUTBOUND_CHANNELS_KEY, channels);
    applyOutboundChannels(channels);
  }
  if (imagebed) {
    writeImagebedSettings(db, imagebed);
    applyImagebedSettings(imagebed);
    resetBackgroundsCache();
  }
  writeAudit(db, {
    actorUserId: admin.user.id,
    actorUsername: admin.user.username,
    action: 'admin.settings_update',
    targetType: 'settings',
    targetId: 'network',
    ip: getClientIp(req),
    userAgent: getUserAgent(req),
    metadata: {
      outboundProxy: normalized || 'direct',
      outboundChannels: currentOutboundChannels(),
      ...(imagebed
        ? {
            imagebedBase: imagebed.base || 'unset',
            imagebedListToken: Boolean(imagebed.listToken),
            imagebedUploadToken: Boolean(imagebed.uploadToken),
          }
        : {}),
    },
  });
  sendJson(res, 200, {
    ok: true,
    outboundProxyUrl: normalized,
    outboundChannels: currentOutboundChannels(),
    imagebed: currentImagebedSettings(),
  });
}

async function resetImagebedHandler(
  req: IncomingMessage,
  res: ServerResponse,
  db: DatabaseSync,
  admin: SessionContext,
): Promise<void> {
  assertSameOrigin(req);
  assertCsrf(req, admin.session);
  deleteImagebedSettings(db);
  resetBackgroundsCache();
  writeAudit(db, {
    actorUserId: admin.user.id,
    actorUsername: admin.user.username,
    action: 'admin.settings_update',
    targetType: 'settings',
    targetId: 'imagebed',
    ip: getClientIp(req),
    userAgent: getUserAgent(req),
    metadata: { resetToEnv: true },
  });
  sendJson(res, 200, { ok: true, imagebed: currentImagebedSettings() });
}

export async function handleAdminRoutes(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  db: DatabaseSync,
): Promise<boolean> {
  if (!url.pathname.startsWith('/api/admin')) return false;
  const admin = requireAdmin(req, db);
  const method = (req.method ?? 'GET').toUpperCase();

  if (url.pathname === '/api/admin/wenku8') {
    if (method === 'GET') {
      sendJson(res, 200, { service: wenku8ServiceStatus(db) });
      return true;
    }
    if (method === 'DELETE') {
      await wenku8ServiceClearHandler(req, res, db, admin);
      return true;
    }
    methodNotAllowed(res, 'GET, DELETE');
    return true;
  }

  if (url.pathname === '/api/admin/wenku8/captcha') {
    if (method !== 'POST') {
      methodNotAllowed(res, 'POST');
      return true;
    }
    await wenku8ServiceCaptchaHandler(req, res, admin);
    return true;
  }

  if (url.pathname === '/api/admin/wenku8/captcha/refresh') {
    if (method !== 'POST') {
      methodNotAllowed(res, 'POST');
      return true;
    }
    await wenku8ServiceCaptchaRefreshHandler(req, res, admin);
    return true;
  }

  if (url.pathname === '/api/admin/wenku8/login') {
    if (method !== 'POST') {
      methodNotAllowed(res, 'POST');
      return true;
    }
    await wenku8ServiceLoginHandler(req, res, db, admin);
    return true;
  }

  if (url.pathname === '/api/admin/wenku8/verify') {
    if (method !== 'POST') {
      methodNotAllowed(res, 'POST');
      return true;
    }
    await wenku8ServiceVerifyHandler(req, res, db, admin);
    return true;
  }

  if (url.pathname === '/api/admin/settings/imagebed') {
    if (method !== 'DELETE') {
      methodNotAllowed(res, 'DELETE');
      return true;
    }
    await resetImagebedHandler(req, res, db, admin);
    return true;
  }

  if (url.pathname === '/api/admin/settings') {
    if (method === 'GET') {
      settingsHandler(res, db);
      return true;
    }
    if (method === 'PATCH') {
      await updateSettingsHandler(req, res, db, admin);
      return true;
    }
    methodNotAllowed(res, 'GET, PATCH');
    return true;
  }

  if (url.pathname === '/api/admin/overview') {
    if (method !== 'GET') {
      methodNotAllowed(res, 'GET');
      return true;
    }
    overview(res, db);
    return true;
  }

  if (url.pathname === '/api/admin/fanqie/devices') {
    if (method !== 'GET') {
      methodNotAllowed(res, 'GET');
      return true;
    }
    await fanqieDevicesHandler(res);
    return true;
  }

  if (url.pathname === '/api/admin/fanqie/devices/replace') {
    if (method !== 'POST') {
      methodNotAllowed(res, 'POST');
      return true;
    }
    await replaceFanqieDeviceHandler(req, res, db, admin);
    return true;
  }

  if (url.pathname === '/api/admin/users') {
    if (method === 'GET') {
      listUsersHandler(res, db, url);
      return true;
    }
    if (method === 'POST') {
      await createUserHandler(req, res, db, admin);
      return true;
    }
    methodNotAllowed(res, 'GET, POST');
    return true;
  }

  if (url.pathname === '/api/admin/users/batch') {
    if (method !== 'POST') {
      methodNotAllowed(res, 'POST');
      return true;
    }
    await batchUsersHandler(req, res, db, admin);
    return true;
  }

  const bindingMatch =
    /^\/api\/admin\/users\/(\d+)\/bindings\/(myuko|jm|wenku8)\/reveal$/.exec(
      url.pathname,
    );
  if (bindingMatch) {
    if (method !== 'POST') {
      methodNotAllowed(res, 'POST');
      return true;
    }
    const userId = Number.parseInt(bindingMatch[1] ?? '', 10);
    const provider = bindingMatch[2] as AdminBindingProvider;
    await handleAdminBindingReveal(req, res, db, admin, userId, provider);
    return true;
  }

  const userMatch = /^\/api\/admin\/users\/(\d+)(?:\/([a-z-]+))?$/.exec(
    url.pathname,
  );
  if (userMatch) {
    const userId = Number.parseInt(userMatch[1] ?? '', 10);
    const action = userMatch[2] ?? '';
    if (!action) {
      if (method === 'GET') {
        getUserHandler(res, db, userId);
        return true;
      }
      if (method === 'PATCH') {
        await updateUserHandler(req, res, db, admin, userId);
        return true;
      }
      if (method === 'DELETE') {
        await deleteUserHandler(req, res, db, admin, userId);
        return true;
      }
      methodNotAllowed(res, 'GET, PATCH, DELETE');
      return true;
    }
    if (action === 'reset-password') {
      if (method !== 'POST') {
        methodNotAllowed(res, 'POST');
        return true;
      }
      await resetPasswordHandler(req, res, db, admin, userId);
      return true;
    }
    if (action === 'revoke-sessions') {
      if (method !== 'POST') {
        methodNotAllowed(res, 'POST');
        return true;
      }
      revokeSessionsHandler(req, res, db, admin, userId);
      return true;
    }
    if (action === 'stats') {
      if (method !== 'GET') {
        methodNotAllowed(res, 'GET');
        return true;
      }
      userStatsHandler(res, db, userId, url);
      return true;
    }
    if (action === 'collections') {
      if (method === 'GET') {
        userCollectionsHandler(req, res, db, admin, userId, url);
        return true;
      }
      if (method === 'DELETE') {
        await deleteUserCollectionHandler(req, res, db, admin, userId, url);
        return true;
      }
      methodNotAllowed(res, 'GET, DELETE');
      return true;
    }
    return false;
  }

  if (url.pathname === '/api/admin/invites') {
    if (method === 'GET') {
      listInvitesHandler(res, db, url);
      return true;
    }
    if (method === 'POST') {
      await createInvitesHandler(req, res, db, admin);
      return true;
    }
    methodNotAllowed(res, 'GET, POST');
    return true;
  }

  if (url.pathname === '/api/admin/invites/batch') {
    if (method !== 'POST') {
      methodNotAllowed(res, 'POST');
      return true;
    }
    await batchInvitesHandler(req, res, db, admin);
    return true;
  }

  const inviteMatch = /^\/api\/admin\/invites\/(\d+)(?:\/(revoke))?$/.exec(
    url.pathname,
  );
  if (inviteMatch) {
    const inviteId = Number.parseInt(inviteMatch[1] ?? '', 10);
    const action = inviteMatch[2] ?? '';
    if (action === 'revoke') {
      if (method !== 'POST') {
        methodNotAllowed(res, 'POST');
        return true;
      }
      revokeInviteHandler(req, res, db, admin, inviteId);
      return true;
    }
    if (method === 'PATCH') {
      await updateInviteHandler(req, res, db, admin, inviteId);
      return true;
    }
    if (method === 'DELETE') {
      await deleteInviteHandler(req, res, db, admin, inviteId);
      return true;
    }
    methodNotAllowed(res, 'PATCH, DELETE');
    return true;
  }

  if (url.pathname === '/api/admin/logs/export') {
    if (method !== 'GET') {
      methodNotAllowed(res, 'GET');
      return true;
    }
    logsExportHandler(req, res, db, admin, url);
    return true;
  }

  if (url.pathname === '/api/admin/logs/cleanup') {
    if (method !== 'POST') {
      methodNotAllowed(res, 'POST');
      return true;
    }
    await cleanupLogsHandler(req, res, db, admin);
    return true;
  }

  if (url.pathname === '/api/admin/logs') {
    if (method !== 'GET') {
      methodNotAllowed(res, 'GET');
      return true;
    }
    logsHandler(res, db, url);
    return true;
  }

  return false;
}
