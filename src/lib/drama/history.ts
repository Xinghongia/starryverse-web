/**
 * 短剧/漫剧观看历史（本机 + 账号云端）。
 *
 * 和动漫历史分开存：短剧的 id 空间、集数语义都不同，混在一起会互相覆盖。
 * 每部剧只保留一条，记录看到第几集、第几秒，刷新页面/换设备后继续看。
 */

export type DramaKind = 'video' | 'manju';

export interface DramaHistoryRecord {
  seriesId: string;
  kind: DramaKind;
  title: string;
  cover: string;
  /** 0 起的集下标。 */
  episodeIndex: number;
  episodeCount: number;
  /** 当前集视频 id。 */
  vid: string;
  /** 秒。 */
  position: number;
  /** 秒；未知时为 0。 */
  duration: number;
  updatedAt: number;
}

interface DramaStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export const DRAMA_HISTORY_KEY = 'anime-republic:drama-history';
export const DRAMA_HISTORY_EVENT = 'anime-republic:drama-history-changed';
const MAX_ITEMS = 200;

function defaultStorage(): DramaStorage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function finite(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function normalize(value: unknown): DramaHistoryRecord | null {
  if (typeof value !== 'object' || value === null) return null;
  const map = value as Record<string, unknown>;
  const seriesId = text(map.seriesId);
  if (!seriesId) return null;
  return {
    seriesId,
    kind: map.kind === 'manju' ? 'manju' : 'video',
    title: text(map.title) || seriesId,
    cover: text(map.cover),
    episodeIndex: Math.max(0, Math.trunc(finite(map.episodeIndex))),
    episodeCount: Math.max(0, Math.trunc(finite(map.episodeCount))),
    vid: text(map.vid),
    position: Math.max(0, finite(map.position)),
    duration: Math.max(0, finite(map.duration)),
    updatedAt: Math.trunc(finite(map.updatedAt)),
  };
}

export function readDramaHistory(
  storage: DramaStorage | null = defaultStorage(),
): DramaHistoryRecord[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(DRAMA_HISTORY_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const items: DramaHistoryRecord[] = [];
    for (const value of parsed) {
      const item = normalize(value);
      if (!item || seen.has(item.seriesId)) continue;
      seen.add(item.seriesId);
      items.push(item);
    }
    return items
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, MAX_ITEMS);
  } catch {
    return [];
  }
}

export function saveDramaHistory(
  record: DramaHistoryRecord,
  storage: DramaStorage | null = defaultStorage(),
): void {
  if (!storage || !record.seriesId) return;
  const normalized = normalize(record);
  if (!normalized) return;
  const current = readDramaHistory(storage).filter(
    (item) => item.seriesId !== normalized.seriesId,
  );
  try {
    storage.setItem(
      DRAMA_HISTORY_KEY,
      JSON.stringify([normalized, ...current].slice(0, MAX_ITEMS)),
    );
    emitDramaHistoryChange();
  } catch {
    // 隐私模式或配额满时忽略。
  }
}

export function replaceDramaHistory(
  records: DramaHistoryRecord[],
  storage: DramaStorage | null = defaultStorage(),
): void {
  if (!storage) return;
  const seen = new Set<string>();
  const next: DramaHistoryRecord[] = [];
  for (const value of records) {
    const item = normalize(value);
    if (!item || seen.has(item.seriesId)) continue;
    seen.add(item.seriesId);
    next.push(item);
  }
  next.sort((a, b) => b.updatedAt - a.updatedAt);
  const trimmed = next.slice(0, MAX_ITEMS);
  try {
    if (!trimmed.length) storage.removeItem(DRAMA_HISTORY_KEY);
    else storage.setItem(DRAMA_HISTORY_KEY, JSON.stringify(trimmed));
    emitDramaHistoryChange();
  } catch {
    // 写入失败时保留旧数据。
  }
}

export function removeDramaHistory(
  seriesId: string,
  storage: DramaStorage | null = defaultStorage(),
): void {
  if (!storage || !seriesId) return;
  const current = readDramaHistory(storage);
  const next = current.filter((item) => item.seriesId !== seriesId);
  if (next.length === current.length) return;
  try {
    if (!next.length) storage.removeItem(DRAMA_HISTORY_KEY);
    else storage.setItem(DRAMA_HISTORY_KEY, JSON.stringify(next));
    emitDramaHistoryChange();
  } catch {
    // 忽略删除失败。
  }
}

export function clearDramaHistory(
  storage: DramaStorage | null = defaultStorage(),
): void {
  if (!storage) return;
  try {
    storage.removeItem(DRAMA_HISTORY_KEY);
    emitDramaHistoryChange();
  } catch {
    // 忽略清理失败。
  }
}

function emitDramaHistoryChange(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(DRAMA_HISTORY_EVENT));
  }
}
