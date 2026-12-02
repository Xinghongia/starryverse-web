import type { DatabaseSync } from 'node:sqlite';

export type InviteStatus = 'unused' | 'used' | 'expired' | 'revoked';

export interface InviteRow {
  id: number;
  code: string;
  note: string;
  created_by: number;
  created_at: number;
  expires_at: number | null;
  revoked_at: number | null;
  used_by: number | null;
  used_at: number | null;
  used_ip: string;
  used_user_agent: string;
}

export interface PublicInvite {
  id: number;
  code: string;
  note: string;
  status: InviteStatus;
  createdAt: number;
  expiresAt: number | null;
  revokedAt: number | null;
  usedBy: { id: number; username: string; nickname: string } | null;
  usedAt: number | null;
  usedIp: string;
  usedUserAgent: string;
  createdBy: { id: number; username: string; nickname: string } | null;
}

export interface CreateInviteInput {
  code: string;
  note: string;
  createdBy: number;
  expiresAt: number | null;
}

export function inviteStatus(invite: InviteRow, now = Date.now()): InviteStatus {
  if (invite.revoked_at) return 'revoked';
  if (invite.used_by) return 'used';
  if (invite.expires_at && invite.expires_at <= now) return 'expired';
  return 'unused';
}

export function findInviteByCode(
  db: DatabaseSync,
  code: string,
): InviteRow | null {
  const row = db
    .prepare('SELECT * FROM invite_codes WHERE code = ?')
    .get(code) as InviteRow | undefined;
  return row ?? null;
}

export function findInviteById(
  db: DatabaseSync,
  id: number,
): InviteRow | null {
  const row = db
    .prepare('SELECT * FROM invite_codes WHERE id = ?')
    .get(id) as InviteRow | undefined;
  return row ?? null;
}

export function findInviteByUsedBy(
  db: DatabaseSync,
  userId: number,
): InviteRow | null {
  const row = db
    .prepare(
      'SELECT * FROM invite_codes WHERE used_by = ? ORDER BY used_at DESC LIMIT 1',
    )
    .get(userId) as InviteRow | undefined;
  return row ?? null;
}

export function createInvite(
  db: DatabaseSync,
  input: CreateInviteInput,
): InviteRow {
  const now = Date.now();
  const result = db
    .prepare(
      `INSERT INTO invite_codes
        (code, note, created_by, created_at, expires_at)
       VALUES (?, ?, ?, ?, ?)`,
    )
    .run(input.code, input.note, input.createdBy, now, input.expiresAt);
  const invite = findInviteById(db, Number(result.lastInsertRowid));
  if (!invite) throw new Error('邀请码创建后读取失败');
  return invite;
}

export function revokeInvite(
  db: DatabaseSync,
  id: number,
  at = Date.now(),
): boolean {
  const result = db
    .prepare(
      `UPDATE invite_codes SET revoked_at = ?
        WHERE id = ? AND used_by IS NULL AND revoked_at IS NULL`,
    )
    .run(at, id);
  return Number(result.changes) > 0;
}

export function toPublicInvite(
  db: DatabaseSync,
  invite: InviteRow,
  now = Date.now(),
): PublicInvite {
  const userQuery = db.prepare(
    'SELECT id, username, nickname FROM users WHERE id = ?',
  );
  const usedByRow = invite.used_by
    ? (userQuery.get(invite.used_by) as
        | { id: number; username: string; nickname: string }
        | undefined)
    : undefined;
  const createdByRow = userQuery.get(invite.created_by) as
    | { id: number; username: string; nickname: string }
    | undefined;
  return {
    id: invite.id,
    code: invite.code,
    note: invite.note,
    status: inviteStatus(invite, now),
    createdAt: invite.created_at,
    expiresAt: invite.expires_at,
    revokedAt: invite.revoked_at,
    usedBy: usedByRow
      ? {
          id: usedByRow.id,
          username: usedByRow.username,
          nickname: usedByRow.nickname || usedByRow.username,
        }
      : null,
    usedAt: invite.used_at,
    usedIp: invite.used_ip,
    usedUserAgent: invite.used_user_agent,
    createdBy: createdByRow
      ? {
          id: createdByRow.id,
          username: createdByRow.username,
          nickname: createdByRow.nickname || createdByRow.username,
        }
      : null,
  };
}

export interface InviteListOptions {
  status: InviteStatus | 'all';
  query: string;
  page: number;
  pageSize: number;
}

export interface InviteListResult {
  items: InviteRow[];
  total: number;
  page: number;
  pageSize: number;
}

export function listInvites(
  db: DatabaseSync,
  options: InviteListOptions,
): InviteListResult {
  const now = Date.now();
  const clauses: string[] = [];
  const params: (string | number)[] = [];
  if (options.query.trim()) {
    clauses.push('(code LIKE ? OR note LIKE ?)');
    const like = `%${options.query.trim()}%`;
    params.push(like, like);
  }
  if (options.status === 'unused') {
    clauses.push(
      'used_by IS NULL AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at > ?)',
    );
    params.push(now);
  } else if (options.status === 'used') {
    clauses.push('used_by IS NOT NULL');
  } else if (options.status === 'expired') {
    clauses.push(
      'used_by IS NULL AND revoked_at IS NULL AND expires_at IS NOT NULL AND expires_at <= ?',
    );
    params.push(now);
  } else if (options.status === 'revoked') {
    clauses.push('revoked_at IS NOT NULL');
  }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const countRow = db
    .prepare(`SELECT COUNT(*) AS count FROM invite_codes ${where}`)
    .get(...params) as { count: number };
  const total = Number(countRow.count);
  const offset = (options.page - 1) * options.pageSize;
  const items = db
    .prepare(
      `SELECT * FROM invite_codes ${where}
       ORDER BY created_at DESC, id DESC
       LIMIT ? OFFSET ?`,
    )
    .all(...params, options.pageSize, offset) as unknown as InviteRow[];
  return { items, total, page: options.page, pageSize: options.pageSize };
}

export interface InviteCounts {
  unused: number;
  used: number;
  expired: number;
  revoked: number;
  total: number;
}

export function countInvites(db: DatabaseSync): InviteCounts {
  const now = Date.now();
  const rows = db
    .prepare(
      `SELECT
        SUM(CASE WHEN used_by IS NULL AND revoked_at IS NULL
                  AND (expires_at IS NULL OR expires_at > ?) THEN 1 ELSE 0 END) AS unused,
        SUM(CASE WHEN used_by IS NOT NULL THEN 1 ELSE 0 END) AS used,
        SUM(CASE WHEN used_by IS NULL AND revoked_at IS NULL
                  AND expires_at IS NOT NULL AND expires_at <= ? THEN 1 ELSE 0 END) AS expired,
        SUM(CASE WHEN revoked_at IS NOT NULL THEN 1 ELSE 0 END) AS revoked,
        COUNT(*) AS total
       FROM invite_codes`,
    )
    .get(now, now) as {
    unused: number | null;
    used: number | null;
    expired: number | null;
    revoked: number | null;
    total: number;
  };
  return {
    unused: Number(rows.unused ?? 0),
    used: Number(rows.used ?? 0),
    expired: Number(rows.expired ?? 0),
    revoked: Number(rows.revoked ?? 0),
    total: Number(rows.total ?? 0),
  };
}
