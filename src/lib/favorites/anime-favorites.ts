/**
 * 动漫收藏的本机/账号云端副本。
 *
 * 动漫共和国收藏是镜像：本站账号云端才是主数据，换设备登录后从 /sync 恢复。
 */
export interface AnimeFavorite {
  /** 作品 ID。 */
  videoId: string;
  videoName: string;
  coverUrl: string;
  /** 第一次收藏的时间。 */
  createdAt: number;
  /** 最后一次加入/更新的时间，云端合并用。 */
  updatedAt: number;
  typeItemName?: string;
  updateSchedule?: string;
  currentEpisodes?: number;
  episodeNum?: string;
  watchProgress?: string;
}

interface FavoriteStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export const ANIME_FAVORITES_KEY = 'anime-republic:anime-favorites';
export const ANIME_FAVORITES_EVENT = 'anime-republic:anime-favorites-changed';
export const ANIME_FAVORITES_MIGRATED_PREFIX =
  'anime-republic:anime-favorites-migrated:';
const MAX_ITEMS = 500;

function defaultStorage(): FavoriteStorage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function time(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.trunc(value)
    : fallback;
}

function normalize(value: unknown): AnimeFavorite | null {
  if (typeof value !== 'object' || value === null) return null;
  const map = value as Record<string, unknown>;
  const videoId = text(map.videoId);
  if (!videoId) return null;
  const videoName = text(map.videoName) || videoId;
  const createdAt = time(map.createdAt);
  const updatedAt = time(map.updatedAt, createdAt);
  const currentEpisodes = time(map.currentEpisodes);
  return {
    videoId,
    videoName,
    coverUrl: text(map.coverUrl),
    createdAt,
    updatedAt,
    typeItemName: text(map.typeItemName) || undefined,
    updateSchedule: text(map.updateSchedule) || undefined,
    currentEpisodes: currentEpisodes > 0 ? currentEpisodes : undefined,
    episodeNum: text(map.episodeNum) || undefined,
    watchProgress: text(map.watchProgress) || undefined,
  };
}

export function readAnimeFavorites(
  storage: FavoriteStorage | null = defaultStorage(),
): AnimeFavorite[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(ANIME_FAVORITES_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const items: AnimeFavorite[] = [];
    for (const value of parsed) {
      const item = normalize(value);
      if (!item || seen.has(item.videoId)) continue;
      seen.add(item.videoId);
      items.push(item);
    }
    return items
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, MAX_ITEMS);
  } catch {
    return [];
  }
}

export function replaceAnimeFavorites(
  items: AnimeFavorite[],
  storage: FavoriteStorage | null = defaultStorage(),
): void {
  if (!storage) return;
  const seen = new Set<string>();
  const next: AnimeFavorite[] = [];
  for (const value of items) {
    const item = normalize(value);
    if (!item || seen.has(item.videoId)) continue;
    seen.add(item.videoId);
    next.push(item);
  }
  next.sort((a, b) => b.updatedAt - a.updatedAt);
  const trimmed = next.slice(0, MAX_ITEMS);
  try {
    if (trimmed.length === 0) storage.removeItem(ANIME_FAVORITES_KEY);
    else storage.setItem(ANIME_FAVORITES_KEY, JSON.stringify(trimmed));
    emitAnimeFavoritesChange();
  } catch {
    // 配额满时保留旧数据，下一次同步再试。
  }
}

export function isAnimeFavorite(
  videoId: string,
  storage: FavoriteStorage | null = defaultStorage(),
): boolean {
  if (!videoId) return false;
  return readAnimeFavorites(storage).some((item) => item.videoId === videoId);
}

export function addAnimeFavorite(
  item: Omit<AnimeFavorite, 'createdAt' | 'updatedAt'> & {
    createdAt?: number;
    updatedAt?: number;
  },
  storage: FavoriteStorage | null = defaultStorage(),
): void {
  if (!storage || !item.videoId) return;
  const now = Date.now();
  const current = readAnimeFavorites(storage).filter(
    (existing) => existing.videoId !== item.videoId,
  );
  const next: AnimeFavorite = {
    ...item,
    videoName: item.videoName || item.videoId,
    coverUrl: item.coverUrl || '',
    createdAt: item.createdAt ?? now,
    updatedAt: item.updatedAt ?? now,
  };
  try {
    storage.setItem(
      ANIME_FAVORITES_KEY,
      JSON.stringify([next, ...current].slice(0, MAX_ITEMS)),
    );
    emitAnimeFavoritesChange();
  } catch {
    // 忽略写入失败。
  }
}

export function removeAnimeFavorite(
  videoId: string,
  storage: FavoriteStorage | null = defaultStorage(),
): void {
  if (!storage || !videoId) return;
  const current = readAnimeFavorites(storage);
  const next = current.filter((item) => item.videoId !== videoId);
  if (next.length === current.length) return;
  try {
    if (next.length === 0) storage.removeItem(ANIME_FAVORITES_KEY);
    else storage.setItem(ANIME_FAVORITES_KEY, JSON.stringify(next));
    emitAnimeFavoritesChange();
  } catch {
    // 忽略写入失败。
  }
}

export function clearAnimeFavorites(
  storage: FavoriteStorage | null = defaultStorage(),
): void {
  if (!storage) return;
  try {
    storage.removeItem(ANIME_FAVORITES_KEY);
    emitAnimeFavoritesChange();
  } catch {
    // 忽略写入失败。
  }
}

export function readFavoritesMigrated(userId: number): boolean {
  if (!userId) return false;
  const storage = defaultStorage();
  if (!storage) return false;
  try {
    return storage.getItem(ANIME_FAVORITES_MIGRATED_PREFIX + userId) === '1';
  } catch {
    return false;
  }
}

export function markFavoritesMigrated(userId: number): void {
  if (!userId) return;
  const storage = defaultStorage();
  if (!storage) return;
  try {
    storage.setItem(ANIME_FAVORITES_MIGRATED_PREFIX + userId, '1');
  } catch {
    // 忽略写入失败。
  }
}

function emitAnimeFavoritesChange(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(ANIME_FAVORITES_EVENT));
  }
}
