import type { DatabaseSync } from 'node:sqlite';

export const COLLECTION_KINDS = [
  'shelf',
  'anime_history',
  'novel_progress',
  'audio_progress',
  'anime_favorites',
  'drama_history',
  'drama_favorites',
  'manga_favorites',
  'manga_history',
  'gallery_favorites',
  'gallery_history',
  'lightnovel_progress',
] as const;

export type CollectionKind = (typeof COLLECTION_KINDS)[number];

export interface CollectionItemRow {
  user_id: number;
  kind: CollectionKind;
  item_key: string;
  payload_json: string | null;
  updated_at: number;
  deleted: number;
  deleted_at: number | null;
  server_seq: number;
}

export function isCollectionKind(value: unknown): value is CollectionKind {
  return (
    typeof value === 'string' &&
    (COLLECTION_KINDS as readonly string[]).includes(value)
  );
}

export function findCollectionItem(
  db: DatabaseSync,
  userId: number,
  kind: CollectionKind,
  itemKey: string,
): CollectionItemRow | null {
  const row = db
    .prepare(
      `SELECT * FROM collection_items
        WHERE user_id = ? AND kind = ? AND item_key = ?`,
    )
    .get(userId, kind, itemKey) as CollectionItemRow | undefined;
  return row ?? null;
}

export function listCollectionItems(
  db: DatabaseSync,
  userId: number,
  kind: CollectionKind,
  options: { includeDeleted?: boolean; limit?: number } = {},
): CollectionItemRow[] {
  const includeDeleted = options.includeDeleted ?? false;
  const limit = Math.min(500, Math.max(1, options.limit ?? 300));
  const rows = db
    .prepare(
      `SELECT * FROM collection_items
        WHERE user_id = ? AND kind = ?
          ${includeDeleted ? '' : 'AND deleted = 0'}
        ORDER BY updated_at DESC, item_key ASC
        LIMIT ?`,
    )
    .all(userId, kind, limit) as unknown as CollectionItemRow[];
  return rows;
}

export function countCollectionsForUser(
  db: DatabaseSync,
  userId: number,
): Record<CollectionKind, number> {
  const rows = db
    .prepare(
      `SELECT kind, COUNT(*) AS count FROM collection_items
        WHERE user_id = ? AND deleted = 0 GROUP BY kind`,
    )
    .all(userId) as { kind: CollectionKind; count: number }[];
  const counts = {
    shelf: 0,
    anime_history: 0,
    novel_progress: 0,
    audio_progress: 0,
    anime_favorites: 0,
    drama_history: 0,
    drama_favorites: 0,
    manga_favorites: 0,
    manga_history: 0,
    gallery_favorites: 0,
    gallery_history: 0,
    lightnovel_progress: 0,
  } satisfies Record<CollectionKind, number>;
  for (const row of rows) counts[row.kind] = Number(row.count);
  return counts;
}

export function countAllCollections(
  db: DatabaseSync,
): Record<CollectionKind, number> {
  const rows = db
    .prepare(
      `SELECT kind, COUNT(*) AS count FROM collection_items
        WHERE deleted = 0 GROUP BY kind`,
    )
    .all() as { kind: CollectionKind; count: number }[];
  const counts = {
    shelf: 0,
    anime_history: 0,
    novel_progress: 0,
    audio_progress: 0,
    anime_favorites: 0,
    drama_history: 0,
    drama_favorites: 0,
    manga_favorites: 0,
    manga_history: 0,
    gallery_favorites: 0,
    gallery_history: 0,
    lightnovel_progress: 0,
  } satisfies Record<CollectionKind, number>;
  for (const row of rows) counts[row.kind] = Number(row.count);
  return counts;
}

export function countDeletedCollections(
  db: DatabaseSync,
  userId: number,
  kind: CollectionKind,
): number {
  const row = db
    .prepare(
      `SELECT COUNT(*) AS count FROM collection_items
        WHERE user_id = ? AND kind = ? AND deleted = 1`,
    )
    .get(userId, kind) as { count: number };
  return Number(row.count);
}

export const COLLECTION_CAPS: Record<CollectionKind, number> = {
  shelf: 300,
  anime_history: 200,
  novel_progress: 200,
  audio_progress: 200,
  anime_favorites: 500,
  drama_history: 200,
  drama_favorites: 500,
  manga_favorites: 500,
  manga_history: 200,
  gallery_favorites: 500,
  gallery_history: 300,
  lightnovel_progress: 200,
};

const TOMBSTONE_TTL_MS = 180 * 24 * 60 * 60 * 1000;

export interface CollectionChange {
  kind: CollectionKind;
  key: string;
  updatedAt: number;
  deleted: boolean;
  payload: Record<string, unknown> | null;
}

export interface CollectionChangeRow {
  kind: CollectionKind;
  key: string;
  updatedAt: number;
  deleted: boolean;
  deletedAt: number | null;
  payload: Record<string, unknown> | null;
  seq: number;
}

export function nextServerSeq(db: DatabaseSync): number {
  db.prepare('UPDATE sync_counter SET value = value + 1 WHERE id = 1').run();
  const row = db
    .prepare('SELECT value FROM sync_counter WHERE id = 1')
    .get() as { value: number };
  return Number(row.value);
}

function payloadProgress(
  kind: CollectionKind,
  payload: Record<string, unknown> | null,
): number {
  if (!payload) return 0;
  if (kind === 'anime_history') {
    return typeof payload.positionMs === 'number' ? payload.positionMs : 0;
  }
  if (kind === 'novel_progress' || kind === 'audio_progress') {
    return typeof payload.index === 'number' ? payload.index : 0;
  }
  if (kind === 'drama_history') {
    const episode =
      typeof payload.episodeIndex === 'number' ? payload.episodeIndex : 0;
    const position =
      typeof payload.position === 'number' ? payload.position : 0;
    return episode * 1_000_000 + Math.min(999_999, position);
  }
  if (kind === 'manga_history') {
    const chapter =
      typeof payload.chapterIndex === 'number' ? payload.chapterIndex : 0;
    const page = typeof payload.page === 'number' ? payload.page : 0;
    return chapter * 1_000_000 + Math.min(999_999, page);
  }
  if (kind === 'lightnovel_progress') {
    const chapter =
      typeof payload.chapterIndex === 'number' ? payload.chapterIndex : 0;
    const fraction =
      typeof payload.fraction === 'number' ? payload.fraction : 0;
    return chapter * 1_000_000 + Math.min(999_999, Math.round(fraction * 999_999));
  }
  return 0;
}

/**
 * 合并规则：updatedAt 大者胜；同一时间删除胜；
 * 动漫历史平局取进度大者，小说进度平局取章节索引大者。
 */
export function applyCollectionChange(
  db: DatabaseSync,
  userId: number,
  change: CollectionChange,
): boolean {
  const existing = db
    .prepare(
      `SELECT * FROM collection_items
        WHERE user_id = ? AND kind = ? AND item_key = ?`,
    )
    .get(userId, change.kind, change.key) as CollectionItemRow | undefined;

  if (existing) {
    if (change.updatedAt < existing.updated_at) return false;
    if (change.updatedAt === existing.updated_at) {
      if (existing.deleted === 1) return false;
      if (!change.deleted) {
        const existingPayload = existing.payload_json
          ? (JSON.parse(existing.payload_json) as Record<string, unknown>)
          : null;
        if (
          payloadProgress(change.kind, change.payload) <=
          payloadProgress(change.kind, existingPayload)
        ) {
          return false;
        }
      }
    }
  }

  const seq = nextServerSeq(db);
  const deletedAt = change.deleted ? change.updatedAt : null;
  const payloadJson = change.deleted ? null : JSON.stringify(change.payload);
  if (existing) {
    db.prepare(
      `UPDATE collection_items
          SET payload_json = ?, updated_at = ?, deleted = ?,
              deleted_at = ?, server_seq = ?
        WHERE user_id = ? AND kind = ? AND item_key = ?`,
    ).run(
      payloadJson,
      change.updatedAt,
      change.deleted ? 1 : 0,
      deletedAt,
      seq,
      userId,
      change.kind,
      change.key,
    );
  } else {
    db.prepare(
      `INSERT INTO collection_items
        (user_id, kind, item_key, payload_json, updated_at, deleted,
         deleted_at, server_seq)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      userId,
      change.kind,
      change.key,
      payloadJson,
      change.updatedAt,
      change.deleted ? 1 : 0,
      deletedAt,
      seq,
    );
  }
  return true;
}

function parsePayload(value: string | null): Record<string, unknown> | null {
  if (!value) return null;
  try {
    const parsed: unknown = JSON.parse(value);
    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

export function listCollectionChanges(
  db: DatabaseSync,
  userId: number,
  since: number,
  limit = 500,
): { items: CollectionChangeRow[]; hasMore: boolean; cursor: number } {
  const rows = db
    .prepare(
      `SELECT * FROM collection_items
        WHERE user_id = ? AND server_seq > ?
        ORDER BY server_seq ASC
        LIMIT ?`,
    )
    .all(userId, since, limit + 1) as unknown as CollectionItemRow[];
  const hasMore = rows.length > limit;
  const visible = hasMore ? rows.slice(0, limit) : rows;
  const items = visible.map((row) => ({
    kind: row.kind,
    key: row.item_key,
    updatedAt: row.updated_at,
    deleted: row.deleted === 1,
    deletedAt: row.deleted_at,
    payload: parsePayload(row.payload_json),
    seq: row.server_seq,
  }));
  return {
    items,
    hasMore,
    cursor: items.length > 0 ? items[items.length - 1]!.seq : since,
  };
}

/** 超过上限时把最旧的活动记录变成墓碑，客户端下次同步会收到删除。 */
export function enforceCollectionCaps(
  db: DatabaseSync,
  userId: number,
  now = Date.now(),
): void {
  for (const kind of COLLECTION_KINDS) {
    const cap = COLLECTION_CAPS[kind];
    const extra = db
      .prepare(
        `SELECT item_key FROM collection_items
          WHERE user_id = ? AND kind = ? AND deleted = 0
          ORDER BY updated_at DESC, server_seq DESC
          LIMIT -1 OFFSET ?`,
      )
      .all(userId, kind, cap) as { item_key: string }[];
    for (const row of extra) {
      const seq = nextServerSeq(db);
      db.prepare(
        `UPDATE collection_items
            SET payload_json = NULL, updated_at = ?, deleted = 1,
                deleted_at = ?, server_seq = ?
          WHERE user_id = ? AND kind = ? AND item_key = ?`,
      ).run(now, now, seq, userId, kind, row.item_key);
    }
  }
}

export function purgeOldTombstones(
  db: DatabaseSync,
  userId: number,
  now = Date.now(),
): void {
  db.prepare(
    `DELETE FROM collection_items
      WHERE user_id = ? AND deleted = 1 AND deleted_at IS NOT NULL
        AND deleted_at < ?`,
  ).run(userId, now - TOMBSTONE_TTL_MS);
}
