import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import { constantTimeEqual, sha256 } from '../auth/crypto.js';
import { deriveCsrfToken } from '../auth/session.js';
import {
  findSession,
  revokeSession,
  touchSession,
  type SessionRow,
} from '../db/repositories/sessions.js';
import type { UserRow } from '../db/repositories/users.js';
import { readJsonBody, sendApiError } from '../http/respond.js';

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly retryAfter: number | undefined;

  constructor(
    status: number,
    code: string,
    message: string,
    retryAfter?: number,
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.retryAfter = retryAfter;
  }
}

export interface SessionContext {
  session: SessionRow;
  user: UserRow;
  token: string;
  tokenHash: string;
  csrfToken: string;
}

export interface RequestMeta {
  ip: string;
  userAgent: string;
}

function headerValue(
  req: IncomingMessage,
  name: string,
): string {
  const value = req.headers[name];
  if (Array.isArray(value)) return value.join(', ');
  return value ?? '';
}

export function getClientIp(req: IncomingMessage): string {
  const forwarded =
    process.env.TRUST_PROXY === '1' ? headerValue(req, 'x-forwarded-for') : '';
  const raw = forwarded.split(',')[0]?.trim() || req.socket.remoteAddress || '';
  return raw.replace(/^::ffff:/, '');
}

export function getUserAgent(req: IncomingMessage): string {
  return headerValue(req, 'user-agent').slice(0, 300);
}

export function requestMeta(req: IncomingMessage): RequestMeta {
  return { ip: getClientIp(req), userAgent: getUserAgent(req) };
}

export function parseCookies(req: IncomingMessage): Record<string, string> {
  const header = headerValue(req, 'cookie');
  const cookies: Record<string, string> = {};
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index < 0) continue;
    const key = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();
    if (!key) continue;
    try {
      cookies[key] = decodeURIComponent(value);
    } catch {
      cookies[key] = value;
    }
  }
  return cookies;
}

function isSecureRequest(req: IncomingMessage): boolean {
  if (process.env.COOKIE_SECURE === '1') return true;
  if (
    process.env.TRUST_PROXY === '1' &&
    headerValue(req, 'x-forwarded-proto') === 'https'
  ) {
    return true;
  }
  return Boolean((req.socket as { encrypted?: boolean }).encrypted);
}

export function setSessionCookie(
  req: IncomingMessage,
  res: ServerResponse,
  token: string,
  maxAgeSeconds: number,
): void {
  const parts = [
    `ar_session=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${Math.max(0, Math.floor(maxAgeSeconds))}`,
  ];
  if (isSecureRequest(req)) parts.push('Secure');
  res.setHeader('set-cookie', parts.join('; '));
}

export function clearSessionCookie(res: ServerResponse): void {
  res.setHeader(
    'set-cookie',
    'ar_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0',
  );
}

/** 同源检查：写操作必须有 Origin/Referer，且主机与当前请求一致。 */
export function assertSameOrigin(req: IncomingMessage): void {
  const method = (req.method ?? 'GET').toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return;
  const origin =
    headerValue(req, 'origin') || headerValue(req, 'referer');
  if (!origin) {
    throw new ApiError(403, 'origin_required', '请求来源缺失');
  }
  let parsed: URL;
  try {
    parsed = new URL(origin);
  } catch {
    throw new ApiError(403, 'origin_invalid', '请求来源不正确');
  }
  const forwardedHost =
    process.env.TRUST_PROXY === '1' ? headerValue(req, 'x-forwarded-host') : '';
  const expectedHost = (forwardedHost || headerValue(req, 'host')).trim();
  if (!expectedHost || parsed.host !== expectedHost) {
    throw new ApiError(403, 'origin_mismatch', '请求来源不正确');
  }
}

export function assertCsrf(
  req: IncomingMessage,
  session: Pick<SessionRow, 'csrf_hash'>,
): void {
  const token = headerValue(req, 'x-csrf-token');
  if (!token || !constantTimeEqual(sha256(token), session.csrf_hash)) {
    throw new ApiError(403, 'csrf_invalid', '页面校验已过期，请刷新后重试');
  }
}

export function getSession(
  req: IncomingMessage,
  db: DatabaseSync,
): SessionContext | null {
  const token = parseCookies(req).ar_session;
  if (!token) return null;
  const tokenHash = sha256(token);
  const found = findSession(db, tokenHash);
  if (!found) return null;
  const now = Date.now();
  if (found.session.expires_at <= now || found.user.status !== 'active') {
    revokeSession(db, tokenHash, now);
    return null;
  }
  if (now - found.session.last_seen_at > 5 * 60 * 1000) {
    touchSession(db, tokenHash, now);
  }
  return {
    ...found,
    token,
    tokenHash,
    csrfToken: deriveCsrfToken(token),
  };
}

export function requireUser(
  req: IncomingMessage,
  db: DatabaseSync,
): SessionContext {
  const session = getSession(req, db);
  if (!session) {
    throw new ApiError(401, 'unauthorized', '请先登录');
  }
  return session;
}

export function requireAdmin(
  req: IncomingMessage,
  db: DatabaseSync,
): SessionContext {
  const session = requireUser(req, db);
  if (session.user.role !== 'admin') {
    throw new ApiError(403, 'forbidden', '没有管理员权限');
  }
  return session;
}

export async function readBody(
  req: IncomingMessage,
  limit = 1024 * 1024,
): Promise<Record<string, unknown>> {
  let body: unknown;
  try {
    body = await readJsonBody(req, limit);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (message.includes('too large')) {
      throw new ApiError(413, 'body_too_large', '请求内容太大');
    }
    throw new ApiError(400, 'invalid_json', '请求内容不是合法 JSON');
  }
  if (body === null || body === undefined) return {};
  if (typeof body !== 'object' || Array.isArray(body)) {
    throw new ApiError(400, 'invalid_body', '请求内容格式不正确');
  }
  return body as Record<string, unknown>;
}

export function sendError(res: ServerResponse, error: ApiError): void {
  if (error.retryAfter) {
    res.setHeader('retry-after', String(error.retryAfter));
  }
  sendApiError(res, error.status, error.code, error.message);
}
