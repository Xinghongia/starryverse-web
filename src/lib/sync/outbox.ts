import type { SyncChange, SyncKind, SyncTombstone } from './types';

const OUTBOX_KEY = 'anime-republic:sync-outbox';
const TOMBSTONE_KEY = 'anime-republic:sync-tombstones';
const CURSOR_KEY = 'anime-republic:sync-cursor';
const OWNER_KEY = 'anime-republic:sync-owner';

function storage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

function readJson<T>(key: string, fallback: T): T {
  const target = storage();
  if (!target) return fallback;
  try {
    const raw = target.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown): void {
  const target = storage();
  if (!target) return;
  try {
    target.setItem(key, JSON.stringify(value));
  } catch {
    // 隐私模式或配额满时保留旧数据。
  }
}

function remove(key: string): void {
  const target = storage();
  if (!target) return;
  try {
    target.removeItem(key);
  } catch {
    // 忽略。
  }
}

function isKind(value: unknown): value is SyncKind {
  return (
    value === 'shelf' ||
    value === 'anime_history' ||
    value === 'novel_progress' ||
    value === 'audio_progress' ||
    value === 'anime_favorites' ||
    value === 'drama_history' ||
    value === 'drama_favorites' ||
    value === 'manga_favorites' ||
    value === 'manga_history' ||
    value === 'gallery_favorites' ||
    value === 'gallery_history' ||
    value === 'lightnovel_progress'
  );
}

function normalizeChange(value: unknown): SyncChange | null {
  if (typeof value !== 'object' || value === null) return null;
  const map = value as Record<string, unknown>;
  if (!isKind(map.kind)) return null;
  if (typeof map.key !== 'string' || !map.key) return null;
  if (typeof map.updatedAt !== 'number' || !Number.isFinite(map.updatedAt)) {
    return null;
  }
  const deleted = map.deleted === true;
  const payload =
    typeof map.payload === 'object' &&
    map.payload !== null &&
    !Array.isArray(map.payload)
      ? (map.payload as Record<string, unknown>)
      : null;
  return {
    kind: map.kind,
    key: map.key,
    updatedAt: Math.trunc(map.updatedAt),
    deleted,
    payload: deleted ? null : payload,
  };
}

export function readOutbox(): SyncChange[] {
  const raw = readJson<unknown>(OUTBOX_KEY, []);
  if (!Array.isArray(raw)) return [];
  return raw
    .map(normalizeChange)
    .filter((change): change is SyncChange => Boolean(change));
}

export function enqueueChange(change: SyncChange): void {
  const current = readOutbox();
  const index = current.findIndex(
    (item) => item.kind === change.kind && item.key === change.key,
  );
  if (index >= 0) {
    if (current[index]!.updatedAt > change.updatedAt) return;
    current[index] = change;
  } else {
    current.push(change);
  }
  writeJson(OUTBOX_KEY, current.slice(-1000));
  if (change.deleted) {
    addTombstone({
      kind: change.kind,
      key: change.key,
      deletedAt: change.updatedAt,
    });
  } else {
    removeTombstone(change.kind, change.key);
  }
}

export function clearOutbox(): void {
  remove(OUTBOX_KEY);
}

/** 请求期间新产生的变更保留，已发送的旧变更删掉。 */
export function clearSentChanges(
  sent: SyncChange[],
  requestStartedAt: number,
): void {
  const sentMap = new Map(
    sent.map((change) => [`${change.kind}:${change.key}`, change.updatedAt]),
  );
  const remaining = readOutbox().filter((change) => {
    const sentAt = sentMap.get(`${change.kind}:${change.key}`);
    return sentAt === undefined || change.updatedAt > sentAt;
  });
  if (remaining.length === 0) remove(OUTBOX_KEY);
  else writeJson(OUTBOX_KEY, remaining);

  const tombstones = readTombstones().filter(
    (item) => item.deletedAt > requestStartedAt,
  );
  if (tombstones.length === 0) remove(TOMBSTONE_KEY);
  else writeJson(TOMBSTONE_KEY, tombstones);
}

export function readTombstones(): SyncTombstone[] {
  const raw = readJson<unknown>(TOMBSTONE_KEY, []);
  if (!Array.isArray(raw)) return [];
  return raw
    .map((value) => {
      if (typeof value !== 'object' || value === null) return null;
      const map = value as Record<string, unknown>;
      if (!isKind(map.kind)) return null;
      if (typeof map.key !== 'string' || !map.key) return null;
      if (typeof map.deletedAt !== 'number' || !Number.isFinite(map.deletedAt)) {
        return null;
      }
      return {
        kind: map.kind,
        key: map.key,
        deletedAt: Math.trunc(map.deletedAt),
      };
    })
    .filter((item): item is SyncTombstone => Boolean(item));
}

export function addTombstone(tombstone: SyncTombstone): void {
  const current = readTombstones();
  const index = current.findIndex(
    (item) => item.kind === tombstone.kind && item.key === tombstone.key,
  );
  if (index >= 0) {
    if (current[index]!.deletedAt >= tombstone.deletedAt) return;
    current[index] = tombstone;
  } else {
    current.push(tombstone);
  }
  writeJson(TOMBSTONE_KEY, current.slice(-1000));
}

export function removeTombstone(kind: SyncKind, key: string): void {
  const current = readTombstones();
  const next = current.filter(
    (item) => !(item.kind === kind && item.key === key),
  );
  if (next.length === current.length) return;
  if (next.length === 0) remove(TOMBSTONE_KEY);
  else writeJson(TOMBSTONE_KEY, next);
}

export function clearTombstones(): void {
  remove(TOMBSTONE_KEY);
}

export function readCursor(userId: number): number {
  const raw = readJson<{ userId?: number; cursor?: number } | null>(
    CURSOR_KEY,
    null,
  );
  if (!raw || raw.userId !== userId) return 0;
  return typeof raw.cursor === 'number' && raw.cursor > 0 ? raw.cursor : 0;
}

export function writeCursor(userId: number, cursor: number): void {
  writeJson(CURSOR_KEY, { userId, cursor });
}

export function clearCursor(): void {
  remove(CURSOR_KEY);
}

export function readOwner(): string {
  const target = storage();
  if (!target) return '';
  try {
    return target.getItem(OWNER_KEY) ?? '';
  } catch {
    return '';
  }
}

export function writeOwner(userId: number): void {
  const target = storage();
  if (!target) return;
  try {
    target.setItem(OWNER_KEY, String(userId));
  } catch {
    // 忽略。
  }
}

export function clearSyncState(): void {
  clearOutbox();
  clearTombstones();
  clearCursor();
}
