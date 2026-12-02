import type { DatabaseSync } from 'node:sqlite';

export type Wenku8LinkStatus = 'linked' | 'needs_relogin';
export type Wenku8ServiceStatus = 'none' | 'linked' | 'needs_relogin';

export interface Wenku8LinkRow {
  user_id: number;
  cookies_enc: string;
  upstream_user_id: string;
  username: string;
  status: Wenku8LinkStatus;
  writeback: number;
  last_verified_at: number | null;
  created_at: number;
  updated_at: number;
}

export interface Wenku8ServiceAccountRow {
  id: number;
  username: string;
  credentials_enc: string | null;
  cookies_enc: string | null;
  status: Wenku8ServiceStatus;
  last_verified_at: number | null;
  last_login_at: number | null;
  updated_by: number | null;
  updated_at: number;
}

export interface Wenku8ShelfItem {
  bid: number;
  aid: number;
  classId: number;
  title: string;
  author: string;
  cover: string;
  cid: number | null;
  chapterTitle: string;
  sortOrder: number;
}

export function getWenku8Link(
  db: DatabaseSync,
  userId: number,
): Wenku8LinkRow | null {
  const row = db
    .prepare('SELECT * FROM wenku8_links WHERE user_id = ?')
    .get(userId) as Wenku8LinkRow | undefined;
  return row ?? null;
}

export function findWenku8LinkByUpstreamId(
  db: DatabaseSync,
  upstreamUserId: string,
): Wenku8LinkRow | null {
  const row = db
    .prepare('SELECT * FROM wenku8_links WHERE upstream_user_id = ?')
    .get(upstreamUserId) as Wenku8LinkRow | undefined;
  return row ?? null;
}

export function upsertWenku8Link(
  db: DatabaseSync,
  input: {
    userId: number;
    cookiesEnc: string;
    upstreamUserId: string;
    username: string;
  },
): void {
  const now = Date.now();
  db.prepare(
    `INSERT INTO wenku8_links
      (user_id, cookies_enc, upstream_user_id, username, status,
       last_verified_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'linked', ?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET
       cookies_enc = excluded.cookies_enc,
       upstream_user_id = excluded.upstream_user_id,
       username = excluded.username,
       status = 'linked',
       last_verified_at = excluded.last_verified_at,
       updated_at = excluded.updated_at`,
  ).run(
    input.userId,
    input.cookiesEnc,
    input.upstreamUserId,
    input.username,
    now,
    now,
    now,
  );
}

export function setWenku8LinkStatus(
  db: DatabaseSync,
  userId: number,
  status: Wenku8LinkStatus,
): void {
  db.prepare(
    'UPDATE wenku8_links SET status = ?, updated_at = ? WHERE user_id = ?',
  ).run(status, Date.now(), userId);
}

export function touchWenku8Link(db: DatabaseSync, userId: number): void {
  const now = Date.now();
  db.prepare(
    `UPDATE wenku8_links
        SET status = 'linked', last_verified_at = ?, updated_at = ?
      WHERE user_id = ?`,
  ).run(now, now, userId);
}

export function updateWenku8Writeback(
  db: DatabaseSync,
  userId: number,
  writeback: boolean,
): void {
  db.prepare(
    'UPDATE wenku8_links SET writeback = ?, updated_at = ? WHERE user_id = ?',
  ).run(writeback ? 1 : 0, Date.now(), userId);
}

export function deleteWenku8Link(db: DatabaseSync, userId: number): void {
  db.prepare('DELETE FROM wenku8_links WHERE user_id = ?').run(userId);
}

export function getWenku8ServiceAccount(
  db: DatabaseSync,
): Wenku8ServiceAccountRow | null {
  const row = db
    .prepare('SELECT * FROM wenku8_service_account WHERE id = 1')
    .get() as Wenku8ServiceAccountRow | undefined;
  return row ?? null;
}

export function saveWenku8ServiceAccount(
  db: DatabaseSync,
  input: {
    username: string;
    credentialsEnc: string | null;
    cookiesEnc: string;
    updatedBy: number | null;
  },
): void {
  const now = Date.now();
  db.prepare(
    `INSERT INTO wenku8_service_account
      (id, username, credentials_enc, cookies_enc, status,
       last_verified_at, last_login_at, updated_by, updated_at)
     VALUES (1, ?, ?, ?, 'linked', ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       username = excluded.username,
       credentials_enc = excluded.credentials_enc,
       cookies_enc = excluded.cookies_enc,
       status = 'linked',
       last_verified_at = excluded.last_verified_at,
       last_login_at = excluded.last_login_at,
       updated_by = excluded.updated_by,
       updated_at = excluded.updated_at`,
  ).run(
    input.username,
    input.credentialsEnc,
    input.cookiesEnc,
    now,
    now,
    input.updatedBy,
    now,
  );
}

export function setWenku8ServiceStatus(
  db: DatabaseSync,
  status: Wenku8ServiceStatus,
): void {
  db.prepare(
    'UPDATE wenku8_service_account SET status = ?, updated_at = ? WHERE id = 1',
  ).run(status, Date.now());
}

export function touchWenku8ServiceAccount(db: DatabaseSync): void {
  const now = Date.now();
  db.prepare(
    `UPDATE wenku8_service_account
        SET status = 'linked', last_verified_at = ?, updated_at = ?
      WHERE id = 1`,
  ).run(now, now);
}

export function clearWenku8ServiceAccount(db: DatabaseSync): void {
  db.prepare('DELETE FROM wenku8_service_account WHERE id = 1').run();
}

export function replaceWenku8ShelfCache(
  db: DatabaseSync,
  userId: number,
  items: Wenku8ShelfItem[],
): void {
  const now = Date.now();
  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare('DELETE FROM wenku8_shelf_cache WHERE user_id = ?').run(userId);
    const insert = db.prepare(
      `INSERT INTO wenku8_shelf_cache
        (user_id, bid, aid, class_id, title, author, cover, cid,
         chapter_title, sort_order, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const item of items) {
      insert.run(
        userId,
        item.bid,
        item.aid,
        item.classId,
        item.title,
        item.author,
        item.cover,
        item.cid,
        item.chapterTitle,
        item.sortOrder,
        now,
      );
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

export function listWenku8ShelfCache(
  db: DatabaseSync,
  userId: number,
): (Wenku8ShelfItem & { updatedAt: number })[] {
  const rows = db
    .prepare(
      `SELECT * FROM wenku8_shelf_cache
        WHERE user_id = ?
        ORDER BY class_id ASC, sort_order ASC, title ASC`,
    )
    .all(userId) as {
    bid: number;
    aid: number;
    class_id: number;
    title: string;
    author: string;
    cover: string;
    cid: number | null;
    chapter_title: string;
    sort_order: number;
    updated_at: number;
  }[];
  return rows.map((row) => ({
    bid: row.bid,
    aid: row.aid,
    classId: row.class_id,
    title: row.title,
    author: row.author,
    cover: row.cover,
    cid: row.cid,
    chapterTitle: row.chapter_title,
    sortOrder: row.sort_order,
    updatedAt: row.updated_at,
  }));
}

export function getWenku8ShelfCacheItem(
  db: DatabaseSync,
  userId: number,
  aid: number,
): Wenku8ShelfItem | null {
  const row = db
    .prepare(
      'SELECT * FROM wenku8_shelf_cache WHERE user_id = ? AND aid = ?',
    )
    .get(userId, aid) as
    | {
        bid: number;
        aid: number;
        class_id: number;
        title: string;
        author: string;
        cover: string;
        cid: number | null;
        chapter_title: string;
        sort_order: number;
      }
    | undefined;
  if (!row) return null;
  return {
    bid: row.bid,
    aid: row.aid,
    classId: row.class_id,
    title: row.title,
    author: row.author,
    cover: row.cover,
    cid: row.cid,
    chapterTitle: row.chapter_title,
    sortOrder: row.sort_order,
  };
}

export function deleteWenku8ShelfCache(
  db: DatabaseSync,
  userId: number,
): void {
  db.prepare('DELETE FROM wenku8_shelf_cache WHERE user_id = ?').run(userId);
}

export function deleteWenku8ShelfCacheItem(
  db: DatabaseSync,
  userId: number,
  aid: number,
): void {
  db.prepare(
    'DELETE FROM wenku8_shelf_cache WHERE user_id = ? AND aid = ?',
  ).run(userId, aid);
}
