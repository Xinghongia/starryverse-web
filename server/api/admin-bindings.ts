import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import { writeAudit } from '../audit.js';
import { consumeRateLimit } from '../auth/rate-limit.js';
import { decryptJson } from '../auth/crypto.js';
import { getJmLink, type JmLinkRow } from '../db/repositories/jm.js';
import { getMyukoLink, type MyukoLinkRow } from '../db/repositories/myuko.js';
import {
  getWenku8Link,
  type Wenku8LinkRow,
} from '../db/repositories/wenku8.js';
import { findUserById } from '../db/repositories/users.js';
import { sendJson } from '../http/respond.js';
import { sanitizeJmCookies } from '../jm/client.js';
import {
  ApiError,
  assertCsrf,
  assertSameOrigin,
  getClientIp,
  getUserAgent,
  readBody,
  type SessionContext,
} from './http.js';
import {
  credentialsSaved,
  maskAccount,
  readUpstreamCredentials,
} from './upstream-credentials.js';

export type AdminBindingProvider = 'myuko' | 'jm' | 'wenku8';
export type AdminBindingPart = 'credentials' | 'session';

function text(value: unknown, max: number): string {
  return typeof value === 'string' ? value.slice(0, max) : '';
}

function numberValue(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.trunc(value)
    : 0;
}

function credentialAccount(
  db: DatabaseSync,
  userId: number,
  provider: AdminBindingProvider,
): { account: string; unreadable: boolean } {
  try {
    const value = readUpstreamCredentials(db, userId, provider);
    return { account: value?.account ?? '', unreadable: false };
  } catch {
    return { account: '', unreadable: true };
  }
}

function myukoBinding(
  db: DatabaseSync,
  userId: number,
  link: MyukoLinkRow | null,
): Record<string, unknown> {
  const saved = credentialsSaved(db, userId, 'myuko');
  const credential = credentialAccount(db, userId, 'myuko');
  return {
    linked: Boolean(link),
    status: link?.status ?? 'none',
    nickname: link?.nickname ?? '',
    avatar: link?.avatar ?? '',
    upstreamUserId: link?.upstream_user_id ?? '',
    accountMasked: credential.account ? maskAccount(credential.account) : '',
    hasCredentials: saved,
    hasSession: Boolean(link?.session_enc),
    credentialsUnreadable: credential.unreadable,
    expireTime: link?.expire_time ?? 0,
    lastVerifiedAt: link?.last_verified_at ?? null,
  };
}

function jmBinding(
  db: DatabaseSync,
  userId: number,
  link: JmLinkRow | null,
): Record<string, unknown> {
  const saved = credentialsSaved(db, userId, 'jm');
  const credential = credentialAccount(db, userId, 'jm');
  const account = credential.account || link?.username || '';
  return {
    linked: Boolean(link),
    status: link?.status ?? 'none',
    usernameMasked: link?.username ? maskAccount(link.username) : '',
    avatar: link?.avatar ?? '',
    upstreamUserId: link?.upstream_user_id ?? '',
    accountMasked: account ? maskAccount(account) : '',
    hasCredentials: saved,
    hasSession: Boolean(link?.avs_enc),
    credentialsUnreadable: credential.unreadable,
    lastVerifiedAt: link?.last_verified_at ?? null,
    origin: link?.origin ?? '',
  };
}

function wenku8Binding(
  db: DatabaseSync,
  userId: number,
  link: Wenku8LinkRow | null,
): Record<string, unknown> {
  const saved = credentialsSaved(db, userId, 'wenku8');
  const credential = credentialAccount(db, userId, 'wenku8');
  const account = credential.account || link?.username || '';
  return {
    linked: Boolean(link),
    status: link?.status ?? 'none',
    usernameMasked: link?.username ? maskAccount(link.username) : '',
    upstreamUserId: link?.upstream_user_id ?? '',
    accountMasked: account ? maskAccount(account) : '',
    hasCredentials: saved,
    hasSession: Boolean(link?.cookies_enc),
    credentialsUnreadable: credential.unreadable,
    lastVerifiedAt: link?.last_verified_at ?? null,
    writeback: link?.writeback === 1,
  };
}

export function adminBindingsPayload(
  db: DatabaseSync,
  userId: number,
): Record<string, unknown> {
  return {
    myuko: myukoBinding(db, userId, getMyukoLink(db, userId)),
    jm: jmBinding(db, userId, getJmLink(db, userId)),
    wenku8: wenku8Binding(db, userId, getWenku8Link(db, userId)),
  };
}

function rateLimitOrThrow(
  key: string,
  limit: number,
  windowMs: number,
): void {
  const result = consumeRateLimit(key, limit, windowMs);
  if (result.allowed) return;
  throw new ApiError(
    429,
    'too_many_requests',
    `查看凭据太频繁，请稍后再试（${result.retryAfter} 秒后重试）`,
    result.retryAfter,
  );
}

export async function handleAdminBindingReveal(
  req: IncomingMessage,
  res: ServerResponse,
  db: DatabaseSync,
  admin: SessionContext,
  userId: number,
  provider: AdminBindingProvider,
): Promise<void> {
  assertSameOrigin(req);
  assertCsrf(req, admin.session);
  const ip = getClientIp(req);
  rateLimitOrThrow(`admin:reveal:${admin.user.id}`, 10, 60 * 60 * 1000);
  rateLimitOrThrow(`admin:reveal:target:${userId}`, 20, 60 * 60 * 1000);
  rateLimitOrThrow(`admin:reveal:ip:${ip}`, 20, 60 * 60 * 1000);

  const body = await readBody(req, 8 * 1024);
  const part = body.part;
  if (part !== 'credentials' && part !== 'session') {
    throw new ApiError(400, 'invalid_part', '查看类型不正确');
  }
  const user = findUserById(db, userId);
  if (!user) {
    throw new ApiError(404, 'user_not_found', '用户不存在');
  }

  let payload: Record<string, unknown>;
  let targetId = '';
  if (provider === 'myuko') {
    const link = getMyukoLink(db, userId);
    if (!link) {
      throw new ApiError(409, 'not_linked', '这个用户还没有绑定动漫共和国');
    }
    targetId = link.upstream_user_id;
    if (part === 'credentials') {
      let value: { account: string; password: string } | null;
      try {
        value = readUpstreamCredentials(db, userId, 'myuko');
      } catch {
        throw new ApiError(
          409,
          'credentials_unreadable',
          '保存的账号密码无法解密，请让用户重新登录保存',
        );
      }
      if (!value) {
        throw new ApiError(404, 'credentials_not_saved', '这个用户没有保存账号密码');
      }
      payload = { account: value.account, password: value.password };
    } else {
      let data: {
        session?: Record<string, unknown>;
        device?: Record<string, unknown>;
      };
      try {
        data = decryptJson<{
          session?: Record<string, unknown>;
          device?: Record<string, unknown>;
        }>(link.session_enc, `user:${userId}:myuko`);
      } catch {
        throw new ApiError(
          409,
          'session_unreadable',
          '动漫共和国会话无法解密，请让用户重新绑定',
        );
      }
      const session = data.session ?? {};
      const device = data.device ?? {};
      payload = {
        token: text(session.token, 4096),
        refreshToken: text(session.refreshToken, 4096),
        expireTime: numberValue(session.expireTime),
        refreshExpireTime: numberValue(session.refreshExpireTime),
        userId: text(session.userId, 128),
        email: text(session.email, 128),
        nickname: text(session.nickname, 64),
        deviceId: text(device.deviceId, 128),
        negotiatedDeviceId: text(device.negotiatedDeviceId, 128),
      };
    }
  } else if (provider === 'jm') {
    const link = getJmLink(db, userId);
    if (!link) {
      throw new ApiError(409, 'not_linked', '这个用户还没有绑定 JM 账号');
    }
    targetId = link.upstream_user_id;
    if (part === 'credentials') {
      let value: { account: string; password: string } | null;
      try {
        value = readUpstreamCredentials(db, userId, 'jm');
      } catch {
        throw new ApiError(
          409,
          'credentials_unreadable',
          '保存的账号密码无法解密，请让用户重新登录保存',
        );
      }
      if (!value) {
        throw new ApiError(404, 'credentials_not_saved', '这个用户没有保存账号密码');
      }
      payload = { account: value.account, password: value.password };
    } else {
      let data: { cookies?: unknown; origin?: string };
      try {
        data = decryptJson<{ cookies?: unknown; origin?: string }>(
          link.avs_enc,
          `jm-link:${userId}`,
        );
      } catch {
        throw new ApiError(
          409,
          'session_unreadable',
          'JM 会话无法解密，请让用户重新绑定',
        );
      }
      const cookies = sanitizeJmCookies(data.cookies);
      const origin = typeof data.origin === 'string' ? data.origin : '';
      if (!cookies.AVS || !origin) {
        throw new ApiError(
          409,
          'session_unreadable',
          'JM 会话数据不完整，请让用户重新绑定',
        );
      }
      payload = { cookies, origin };
    }
  } else {
    const link = getWenku8Link(db, userId);
    if (!link) {
      throw new ApiError(
        409,
        'not_linked',
        '这个用户还没有绑定文库8 账号',
      );
    }
    targetId = link.upstream_user_id;
    if (part === 'credentials') {
      let value: { account: string; password: string } | null;
      try {
        value = readUpstreamCredentials(db, userId, 'wenku8');
      } catch {
        throw new ApiError(
          409,
          'credentials_unreadable',
          '保存的账号密码无法解密，请让用户重新登录保存',
        );
      }
      if (!value) {
        throw new ApiError(
          404,
          'credentials_not_saved',
          '这个用户没有保存账号密码',
        );
      }
      payload = { account: value.account, password: value.password };
    } else {
      let cookies: Record<string, string>;
      try {
        cookies = decryptJson<Record<string, string>>(
          link.cookies_enc,
          `wenku8-link:${userId}`,
        );
      } catch {
        throw new ApiError(
          409,
          'session_unreadable',
          '文库8 会话无法解密，请让用户重新绑定',
        );
      }
      if (!cookies || typeof cookies !== 'object') {
        throw new ApiError(
          409,
          'session_unreadable',
          '文库8 会话数据不完整，请让用户重新绑定',
        );
      }
      payload = {
        cookies,
        username: link.username,
        status: link.status,
        lastVerifiedAt: link.last_verified_at,
        writeback: link.writeback === 1,
      };
    }
  }

  res.setHeader('cache-control', 'no-store, max-age=0');
  res.setHeader('pragma', 'no-cache');
  res.setHeader('x-content-type-options', 'nosniff');
  writeAudit(db, {
    actorUserId: admin.user.id,
    actorUsername: admin.user.username,
    action: 'admin.binding_reveal',
    targetType:
      provider === 'myuko'
        ? 'myuko'
        : provider === 'jm'
          ? 'jm_account'
          : 'wenku8_account',
    targetId,
    ip,
    userAgent: getUserAgent(req),
    metadata: { provider, part },
  });
  sendJson(res, 200, payload);
}
