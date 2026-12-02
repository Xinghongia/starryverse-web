import type { DatabaseSync } from 'node:sqlite';
import {
  getAppSecret,
  hmacSha256,
  randomToken,
  sha256,
} from './crypto.js';
import { createSession } from '../db/repositories/sessions.js';

export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export interface CreatedSession {
  token: string;
  csrfToken: string;
  expiresAt: number;
}

export function deriveCsrfToken(sessionToken: string): string {
  return hmacSha256(getAppSecret(), `csrf:${sessionToken}`);
}

export function createSessionForUser(
  db: DatabaseSync,
  userId: number,
  ip: string,
  userAgent: string,
): CreatedSession {
  const token = randomToken(32);
  const csrfToken = deriveCsrfToken(token);
  const now = Date.now();
  const expiresAt = now + SESSION_TTL_MS;
  createSession(db, {
    tokenHash: sha256(token),
    userId,
    csrfHash: sha256(csrfToken),
    createdAt: now,
    lastSeenAt: now,
    expiresAt,
    ip,
    userAgent,
  });
  return { token, csrfToken, expiresAt };
}
