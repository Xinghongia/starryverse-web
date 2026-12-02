import type { DatabaseSync } from 'node:sqlite';
import { findUserById, type UserRow } from './users.js';

export interface SessionRow {
  token_hash: string;
  user_id: number;
  csrf_hash: string;
  created_at: number;
  last_seen_at: number;
  expires_at: number;
  ip: string;
  user_agent: string;
  revoked_at: number | null;
}

export interface CreateSessionInput {
  tokenHash: string;
  userId: number;
  csrfHash: string;
  createdAt: number;
  lastSeenAt: number;
  expiresAt: number;
  ip: string;
  userAgent: string;
}

export interface SessionWithUser {
  session: SessionRow;
  user: UserRow;
}

export interface PublicSession {
  id: string;
  createdAt: number;
  lastSeenAt: number;
  expiresAt: number;
  ip: string;
  userAgent: string;
  current: boolean;
}

export function createSession(db: DatabaseSync, input: CreateSessionInput): void {
  db.prepare(
    `INSERT INTO sessions
      (token_hash, user_id, csrf_hash, created_at, last_seen_at, expires_at, ip, user_agent)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    input.tokenHash,
    input.userId,
    input.csrfHash,
    input.createdAt,
    input.lastSeenAt,
    input.expiresAt,
    input.ip,
    input.userAgent,
  );
}

export function findSession(
  db: DatabaseSync,
  tokenHash: string,
): SessionWithUser | null {
  const row = db
    .prepare('SELECT * FROM sessions WHERE token_hash = ?')
    .get(tokenHash) as SessionRow | undefined;
  if (!row || row.revoked_at) return null;
  const user = findUserById(db, row.user_id);
  if (!user) return null;
  return { session: row, user };
}

export function touchSession(
  db: DatabaseSync,
  tokenHash: string,
  at = Date.now(),
): void {
  db.prepare('UPDATE sessions SET last_seen_at = ? WHERE token_hash = ?').run(
    at,
    tokenHash,
  );
}

export function revokeSession(
  db: DatabaseSync,
  tokenHash: string,
  at = Date.now(),
): void {
  db.prepare(
    'UPDATE sessions SET revoked_at = ? WHERE token_hash = ? AND revoked_at IS NULL',
  ).run(at, tokenHash);
}

export function revokeUserSessions(
  db: DatabaseSync,
  userId: number,
  exceptTokenHash?: string,
): void {
  const now = Date.now();
  if (exceptTokenHash) {
    db.prepare(
      `UPDATE sessions SET revoked_at = ?
        WHERE user_id = ? AND token_hash <> ? AND revoked_at IS NULL`,
    ).run(now, userId, exceptTokenHash);
  } else {
    db.prepare(
      'UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL',
    ).run(now, userId);
  }
}

export function listUserSessions(
  db: DatabaseSync,
  userId: number,
  currentTokenHash: string,
): PublicSession[] {
  const now = Date.now();
  const rows = db
    .prepare(
      `SELECT * FROM sessions
        WHERE user_id = ? AND revoked_at IS NULL AND expires_at > ?
        ORDER BY last_seen_at DESC`,
    )
    .all(userId, now) as unknown as SessionRow[];
  return rows.map((row) => ({
    id: row.token_hash,
    createdAt: row.created_at,
    lastSeenAt: row.last_seen_at,
    expiresAt: row.expires_at,
    ip: row.ip,
    userAgent: row.user_agent,
    current: row.token_hash === currentTokenHash,
  }));
}

export function countActiveSessions(db: DatabaseSync): number {
  const row = db
    .prepare(
      'SELECT COUNT(*) AS count FROM sessions WHERE revoked_at IS NULL AND expires_at > ?',
    )
    .get(Date.now()) as { count: number };
  return Number(row.count);
}

export function cleanupExpiredSessions(db: DatabaseSync): number {
  const result = db
    .prepare('DELETE FROM sessions WHERE expires_at <= ? OR revoked_at IS NOT NULL')
    .run(Date.now());
  return Number(result.changes);
}
