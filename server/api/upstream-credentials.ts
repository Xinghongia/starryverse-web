import type { DatabaseSync } from 'node:sqlite';
import { decryptUpstreamJson, encryptUpstreamJson } from '../auth/crypto.js';
import {
  deleteUpstreamCredentials,
  getUpstreamCredentials,
  hasUpstreamCredentials,
  upsertUpstreamCredentials,
  type UpstreamProvider,
} from '../db/repositories/upstream-credentials.js';

export interface UpstreamCredentialValue {
  account: string;
  password: string;
}

export function upstreamCredentialAad(
  provider: UpstreamProvider,
  userId: number,
): string {
  return `upstream-credential:${provider}:${userId}`;
}

export function saveUpstreamCredentials(
  db: DatabaseSync,
  userId: number,
  provider: UpstreamProvider,
  account: string,
  password: string,
): void {
  const value: UpstreamCredentialValue = {
    account: account.trim(),
    password,
  };
  upsertUpstreamCredentials(db, {
    userId,
    provider,
    credentialsEnc: encryptUpstreamJson(
      value,
      upstreamCredentialAad(provider, userId),
    ),
  });
}

export function removeUpstreamCredentials(
  db: DatabaseSync,
  userId: number,
  provider: UpstreamProvider,
): void {
  deleteUpstreamCredentials(db, userId, provider);
}

/** 解密失败会抛错，由调用方区分“没有保存”和“保存了但无法解密”。 */
export function readUpstreamCredentials(
  db: DatabaseSync,
  userId: number,
  provider: UpstreamProvider,
): UpstreamCredentialValue | null {
  const row = getUpstreamCredentials(db, userId, provider);
  if (!row) return null;
  const value = decryptUpstreamJson<Partial<UpstreamCredentialValue>>(
    row.credentials_enc,
    upstreamCredentialAad(provider, userId),
  );
  return {
    account: typeof value.account === 'string' ? value.account : '',
    password: typeof value.password === 'string' ? value.password : '',
  };
}

export function credentialsSaved(
  db: DatabaseSync,
  userId: number,
  provider: UpstreamProvider,
): boolean {
  return hasUpstreamCredentials(db, userId, provider);
}

/** 只用于后台列表，不返回完整账号。 */
export function maskAccount(value: string): string {
  const text = value.trim();
  if (!text) return '';
  const at = text.indexOf('@');
  if (at > 0) {
    const local = text.slice(0, at);
    const domain = text.slice(at + 1);
    return `${local.slice(0, Math.min(2, local.length))}***@${domain}`;
  }
  if (/^\d{7,}$/.test(text)) {
    return `${text.slice(0, 3)}****${text.slice(-4)}`;
  }
  if (text.length <= 2) return `${text.slice(0, 1)}***`;
  return `${text.slice(0, 2)}***${text.slice(-1)}`;
}
