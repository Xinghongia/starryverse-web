import type { DatabaseSync } from 'node:sqlite';

export type MyukoLinkStatus = 'linked' | 'needs_relogin';

export interface MyukoLinkRow {
  user_id: number;
  session_enc: string;
  upstream_user_id: string;
  nickname: string;
  avatar: string;
  expire_time: number;
  status: MyukoLinkStatus;
  last_verified_at: number | null;
  created_at: number;
  updated_at: number;
}

export interface PublicMyukoLink {
  status: 'none' | MyukoLinkStatus;
  nickname: string;
  avatar: string;
  linkedAt: number | null;
  upstreamUserId: string;
}

export function getMyukoLink(
  db: DatabaseSync,
  userId: number,
): MyukoLinkRow | null {
  const row = db
    .prepare('SELECT * FROM myuko_links WHERE user_id = ?')
    .get(userId) as MyukoLinkRow | undefined;
  return row ?? null;
}

export function findMyukoLinkByUpstreamId(
  db: DatabaseSync,
  upstreamUserId: string,
): MyukoLinkRow | null {
  const row = db
    .prepare('SELECT * FROM myuko_links WHERE upstream_user_id = ?')
    .get(upstreamUserId) as MyukoLinkRow | undefined;
  return row ?? null;
}

export function upsertMyukoLink(
  db: DatabaseSync,
  input: {
    userId: number;
    sessionEnc: string;
    upstreamUserId: string;
    nickname: string;
    avatar: string;
    expireTime: number;
  },
): void {
  const now = Date.now();
  db.prepare(
    `INSERT INTO myuko_links
      (user_id, session_enc, upstream_user_id, nickname, avatar, expire_time,
       status, last_verified_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 'linked', ?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET
       session_enc = excluded.session_enc,
       upstream_user_id = excluded.upstream_user_id,
       nickname = excluded.nickname,
       avatar = excluded.avatar,
       expire_time = excluded.expire_time,
       status = 'linked',
       last_verified_at = excluded.last_verified_at,
       updated_at = excluded.updated_at`,
  ).run(
    input.userId,
    input.sessionEnc,
    input.upstreamUserId,
    input.nickname,
    input.avatar,
    input.expireTime,
    now,
    now,
    now,
  );
}

export function updateMyukoSession(
  db: DatabaseSync,
  userId: number,
  sessionEnc: string,
  expireTime: number,
): void {
  db.prepare(
    `UPDATE myuko_links
        SET session_enc = ?, expire_time = ?, status = 'linked',
            last_verified_at = ?, updated_at = ?
      WHERE user_id = ?`,
  ).run(sessionEnc, expireTime, Date.now(), Date.now(), userId);
}

export function setMyukoStatus(
  db: DatabaseSync,
  userId: number,
  status: MyukoLinkStatus,
): void {
  db.prepare(
    'UPDATE myuko_links SET status = ?, updated_at = ? WHERE user_id = ?',
  ).run(status, Date.now(), userId);
}

export function deleteMyukoLink(db: DatabaseSync, userId: number): void {
  db.prepare('DELETE FROM myuko_links WHERE user_id = ?').run(userId);
}

export function toPublicMyukoLink(
  link: MyukoLinkRow | null,
): PublicMyukoLink {
  if (!link) {
    return {
      status: 'none',
      nickname: '',
      avatar: '',
      linkedAt: null,
      upstreamUserId: '',
    };
  }
  return {
    status: link.status,
    nickname: link.nickname,
    avatar: link.avatar,
    linkedAt: link.updated_at,
    upstreamUserId: link.upstream_user_id,
  };
}
