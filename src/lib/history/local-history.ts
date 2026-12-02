import type { PlayHistoryItem } from '../myuko';

/**
 * 本机观看记录：云端 history/list 需要登录，游客用 localStorage 兜底。
 * 同一作品只保留最近一条，最多 50 条，登录后仍会写入，方便退出登录后查看。
 */
export interface LocalHistoryRecord {
  videoId: string;
  videoName: string;
  coverUrl: string;
  episodeNum: number;
  positionMs: number;
  durationMs: number;
  playerCode: string;
  updatedAt: number;
}

interface HistoryStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

const STORAGE_KEY = 'anime-republic:local-history';
const MAX_RECORDS = 200;
export const LOCAL_HISTORY_EVENT = 'anime-republic:local-history-changed';
const IMPORTED_PREFIX = 'anime-republic:local-history-imported:';

function defaultStorage(): HistoryStorage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

function normalizeRecord(value: unknown): LocalHistoryRecord | null {
  if (typeof value !== 'object' || value === null) return null;
  const map = value as Record<string, unknown>;
  const videoId = typeof map.videoId === 'string' ? map.videoId : '';
  const videoName = typeof map.videoName === 'string' ? map.videoName : '';
  if (!videoId || !videoName) return null;
  return {
    videoId,
    videoName,
    coverUrl: typeof map.coverUrl === 'string' ? map.coverUrl : '',
    episodeNum: toInt(map.episodeNum, 1),
    positionMs: toInt(map.positionMs, 0),
    durationMs: toInt(map.durationMs, 0),
    playerCode: typeof map.playerCode === 'string' ? map.playerCode : '',
    updatedAt: toInt(map.updatedAt, 0),
  };
}

function toInt(value: unknown, fallback: number): number {
  if (typeof value === 'number' && Number.isFinite(value)) return Math.trunc(value);
  return fallback;
}

export function readLocalHistory(
  storage: HistoryStorage | null = defaultStorage(),
): LocalHistoryRecord[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map(normalizeRecord)
      .filter((record): record is LocalHistoryRecord => !!record)
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, MAX_RECORDS);
  } catch {
    return [];
  }
}

export function saveLocalHistory(
  record: LocalHistoryRecord,
  storage: HistoryStorage | null = defaultStorage(),
): void {
  if (!storage || !record.videoId || !record.videoName) return;
  const current = readLocalHistory(storage).filter(
    (item) => item.videoId !== record.videoId,
  );
  const next = [record, ...current].slice(0, MAX_RECORDS);
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(next));
    emitLocalHistoryChange();
  } catch {
    // 隐私模式或配额满时放弃写入，不影响播放。
  }
}

/** 云端同步落地用：整体替换本机历史。 */
export function replaceLocalHistory(
  records: LocalHistoryRecord[],
  storage: HistoryStorage | null = defaultStorage(),
): void {
  if (!storage) return;
  const byVideo = new Map<string, LocalHistoryRecord>();
  for (const value of records) {
    const record = normalizeRecord(value);
    if (!record) continue;
    const existing = byVideo.get(record.videoId);
    if (!existing || record.updatedAt >= existing.updatedAt) {
      byVideo.set(record.videoId, record);
    }
  }
  const next = [...byVideo.values()]
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, MAX_RECORDS);
  try {
    if (next.length === 0) storage.removeItem(STORAGE_KEY);
    else storage.setItem(STORAGE_KEY, JSON.stringify(next));
    emitLocalHistoryChange();
  } catch {
    // 配额满时保持旧数据，下一次同步再试。
  }
}

/** 删除单个作品的本机记录。 */
export function removeLocalHistory(
  videoId: string,
  storage: HistoryStorage | null = defaultStorage(),
): void {
  if (!storage || !videoId) return;
  const current = readLocalHistory(storage);
  const next = current.filter((item) => item.videoId !== videoId);
  if (next.length === current.length) return;
  try {
    if (next.length === 0) storage.removeItem(STORAGE_KEY);
    else storage.setItem(STORAGE_KEY, JSON.stringify(next));
    emitLocalHistoryChange();
  } catch {
    // 忽略写入失败。
  }
}

export function clearLocalHistory(
  storage: HistoryStorage | null = defaultStorage(),
): void {
  if (!storage) return;
  try {
    storage.removeItem(STORAGE_KEY);
    emitLocalHistoryChange();
  } catch {
    // 忽略清理失败。
  }
}

function emitLocalHistoryChange(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(LOCAL_HISTORY_EVENT));
  }
}

/**
 * 第一次登录时把动漫共和国云端历史并入本机，随后由本站云端同步。
 * 只保留更新的记录；同一时间取进度更大的。
 */
export function mergeCloudHistoryIntoLocal(
  items: PlayHistoryItem[],
  storage: HistoryStorage | null = defaultStorage(),
): boolean {
  if (!storage || items.length === 0) return false;
  const current = readLocalHistory(storage);
  const byVideo = new Map(current.map((record) => [record.videoId, record]));
  let changed = false;
  for (const item of items) {
    if (!item.videoId || !item.videoName) continue;
    const existing = byVideo.get(item.videoId);
    const record: LocalHistoryRecord = {
      videoId: item.videoId,
      videoName: item.videoName,
      coverUrl: item.coverUrl,
      episodeNum: item.episodeNum || 1,
      positionMs: Math.max(0, item.playProgress),
      durationMs: Math.max(0, item.totalDuration),
      playerCode: existing?.playerCode ?? '',
      updatedAt: item.lastPlayTime || 0,
    };
    if (
      !existing ||
      record.updatedAt > existing.updatedAt ||
      (record.updatedAt === existing.updatedAt &&
        record.positionMs > existing.positionMs)
    ) {
      byVideo.set(item.videoId, record);
      changed = true;
    }
  }
  if (changed) replaceLocalHistory([...byVideo.values()], storage);
  return changed;
}

export function readHistoryImported(userId: number): boolean {
  if (!userId) return false;
  const storage = defaultStorage();
  if (!storage) return false;
  try {
    return storage.getItem(IMPORTED_PREFIX + userId) === '1';
  } catch {
    return false;
  }
}

export function markHistoryImported(userId: number): void {
  if (!userId) return;
  const storage = defaultStorage();
  if (!storage) return;
  try {
    storage.setItem(IMPORTED_PREFIX + userId, '1');
  } catch {
    // 忽略写入失败。
  }
}

/** 本机记录映射成与云端一致的结构，直接复用 HistoryList。 */
export function localRecordToItem(record: LocalHistoryRecord): PlayHistoryItem {
  const finished =
    record.durationMs > 0 && record.positionMs >= record.durationMs * 0.98;
  return {
    id: `local:${record.videoId}`,
    videoId: record.videoId,
    videoName: record.videoName,
    coverUrl: record.coverUrl,
    episodeNum: record.episodeNum,
    playProgress: record.positionMs,
    totalDuration: record.durationMs,
    lastPlayTime: record.updatedAt,
    playStatus: finished ? 3 : 1,
    updateSchedule: '',
    totalEpisodes: 0,
    currentEpisodes: 0,
  };
}

/**
 * 合并本机与云端历史：同一作品只保留较新的一条（时间相同则进度更大），
 * 再按时间倒序。与 StarryVerse / 官方 MergedPlayHistoryPage 的规则一致。
 * 登录后即使云端为空或失败，也能看到本机记录。
 */
export function mergePlayHistory(
  local: PlayHistoryItem[],
  cloud: PlayHistoryItem[],
): PlayHistoryItem[] {
  const byVideo = new Map<string, PlayHistoryItem>();
  for (const item of [...local, ...cloud]) {
    if (!item.videoId) continue;
    const existing = byVideo.get(item.videoId);
    if (
      !existing ||
      item.lastPlayTime > existing.lastPlayTime ||
      (item.lastPlayTime === existing.lastPlayTime &&
        item.playProgress > existing.playProgress)
    ) {
      byVideo.set(item.videoId, item);
    }
  }
  return [...byVideo.values()].sort(
    (a, b) =>
      b.lastPlayTime - a.lastPlayTime || b.episodeNum - a.episodeNum,
  );
}
