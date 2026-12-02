import type { DatabaseSync } from 'node:sqlite';
import { decryptJson, decryptUpstreamJson, encryptJson, encryptUpstreamJson } from '../auth/crypto.js';
import { maskAccount } from '../api/upstream-credentials.js';
import {
  clearWenku8ServiceAccount,
  getWenku8ServiceAccount,
  saveWenku8ServiceAccount,
  setWenku8ServiceStatus,
  touchWenku8ServiceAccount,
} from '../db/repositories/wenku8.js';
import {
  WENKU8_ENV_COOKIE,
  WENKU8_ENV_USERNAME,
} from './config.js';
import {
  Wenku8Error,
  parseCookieString,
  type Wenku8CookieJar,
} from './client.js';
import { wenku8Html } from './client.js';

const SERVICE_COOKIE_AAD = 'wenku8-service-session';
const SERVICE_CREDENTIAL_AAD = 'upstream-credential:wenku8:service';

export interface Wenku8ServiceSession {
  cookies: Wenku8CookieJar;
  username: string;
}

export interface Wenku8ServiceCredential {
  account: string;
  password: string;
}

export function readWenku8ServiceCredentials(
  db: DatabaseSync,
): Wenku8ServiceCredential | null {
  const row = getWenku8ServiceAccount(db);
  if (!row?.credentials_enc) return null;
  const value = decryptUpstreamJson<Partial<Wenku8ServiceCredential>>(
    row.credentials_enc,
    SERVICE_CREDENTIAL_AAD,
  );
  return {
    account: typeof value.account === 'string' ? value.account : '',
    password: typeof value.password === 'string' ? value.password : '',
  };
}

export function readWenku8ServiceSession(
  db: DatabaseSync,
): Wenku8ServiceSession | null {
  const row = getWenku8ServiceAccount(db);
  if (!row?.cookies_enc) return null;
  try {
    const cookies = decryptJson<Wenku8CookieJar>(
      row.cookies_enc,
      SERVICE_COOKIE_AAD,
    );
    if (!cookies || typeof cookies !== 'object') return null;
    return { cookies, username: row.username };
  } catch {
    setWenku8ServiceStatus(db, 'needs_relogin');
    return null;
  }
}

export function requireWenku8ServiceSession(
  db: DatabaseSync,
): Wenku8ServiceSession {
  const row = getWenku8ServiceAccount(db);
  if (!row || row.status !== 'linked' || !row.cookies_enc) {
    throw new Wenku8Error(
      'wenku8_service_missing',
      '管理员还没有配置文库8 服务账号',
      503,
    );
  }
  const session = readWenku8ServiceSession(db);
  if (!session) {
    throw new Wenku8Error(
      'wenku8_service_missing',
      '文库8 服务账号登录已失效，请到后台重新登录',
      503,
    );
  }
  return session;
}

export function saveWenku8ServiceLogin(
  db: DatabaseSync,
  input: {
    username: string;
    password: string;
    cookies: Wenku8CookieJar;
    savePassword: boolean;
    updatedBy: number | null;
  },
): void {
  saveWenku8ServiceAccount(db, {
    username: input.username,
    credentialsEnc: input.savePassword
      ? encryptUpstreamJson(
          { account: input.username, password: input.password },
          SERVICE_CREDENTIAL_AAD,
        )
      : null,
    cookiesEnc: encryptJson(input.cookies, SERVICE_COOKIE_AAD),
    updatedBy: input.updatedBy,
  });
}

export function markWenku8ServiceNeedsRelogin(db: DatabaseSync): void {
  setWenku8ServiceStatus(db, 'needs_relogin');
}

export function touchWenku8ServiceSession(db: DatabaseSync): void {
  touchWenku8ServiceAccount(db);
}

export async function verifyWenku8ServiceSession(
  db: DatabaseSync,
): Promise<boolean> {
  const session = requireWenku8ServiceSession(db);
  try {
    await wenku8Html('/modules/article/bookcase.php', {
      cookies: session.cookies,
      requireLogin: true,
      referer: 'https://www.wenku8.cc/index.php',
    });
    touchWenku8ServiceSession(db);
    return true;
  } catch (error) {
    if (error instanceof Wenku8Error && error.code === 'relogin_required') {
      markWenku8ServiceNeedsRelogin(db);
      return false;
    }
    throw error;
  }
}

export function clearWenku8Service(db: DatabaseSync): void {
  clearWenku8ServiceAccount(db);
}

export function wenku8ServiceStatus(db: DatabaseSync): {
  configured: boolean;
  status: 'none' | 'linked' | 'needs_relogin';
  usernameMasked: string;
  lastVerifiedAt: number | null;
  lastLoginAt: number | null;
} {
  const row = getWenku8ServiceAccount(db);
  return {
    configured: Boolean(row?.cookies_enc),
    status: row?.status ?? 'none',
    usernameMasked: row?.username ? maskAccount(row.username) : '',
    lastVerifiedAt: row?.last_verified_at ?? null,
    lastLoginAt: row?.last_login_at ?? null,
  };
}

/** 首次部署可用 WENKU8_COOKIE 引导；数据库里已有服务账号时不覆盖。 */
export function bootstrapWenku8ServiceFromEnv(db: DatabaseSync): void {
  if (!WENKU8_ENV_COOKIE) return;
  if (getWenku8ServiceAccount(db)?.cookies_enc) return;
  const cookies = parseCookieString(WENKU8_ENV_COOKIE);
  if (!Object.keys(cookies).length) return;
  saveWenku8ServiceAccount(db, {
    username: WENKU8_ENV_USERNAME || 'env',
    credentialsEnc: null,
    cookiesEnc: encryptJson(cookies, SERVICE_COOKIE_AAD),
    updatedBy: null,
  });
}
