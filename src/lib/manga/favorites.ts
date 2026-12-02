/**
 * 漫画收藏（本机 + 账号云端）。
 * JM 官方云端默认只读；这里的收藏是我们自己的主数据。
 */
import type { MangaFavoriteRecord } from '../../features/manga/types';

interface MangaStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export const MANGA_FAVORITES_KEY = 'anime-republic:manga-favorites';
export const MANGA_FAVORITES_EVENT = 'anime-republic:manga-favorites-changed';
const MAX_ITEMS = 500;

function defaultStorage(): MangaStorage | null {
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

function normalize(value: unknown): MangaFavoriteRecord | null {
  if (typeof value !== 'object' || value === null) return null;
  const map = value as Record<string, unknown>;
  const albumId = text(map.albumId);
  if (!albumId) return null;
  const createdAt = time(map.createdAt);
  return {
    albumId,
    title: text(map.title) || `JM${albumId}`,
    cover: text(map.cover),
    coverPath: text(map.coverPath),
    author: text(map.author),
    category: text(map.category),
    categorySub: text(map.categorySub),
    createdAt,
    updatedAt: time(map.updatedAt, createdAt),
  };
}

export function readMangaFavorites(
  storage: MangaStorage | null = defaultStorage(),
): MangaFavoriteRecord[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(MANGA_FAVORITES_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const items: MangaFavoriteRecord[] = [];
    for (const value of parsed) {
      const item = normalize(value);
      if (!item || seen.has(item.albumId)) continue;
      seen.add(item.albumId);
      items.push(item);
    }
    return items.sort((a, b) => b.updatedAt - a.updatedAt).slice(0, MAX_ITEMS);
  } catch {
    return [];
  }
}

export function isMangaFavorite(
  albumId: string,
  storage: MangaStorage | null = defaultStorage(),
): boolean {
  if (!albumId) return false;
  return readMangaFavorites(storage).some((item) => item.albumId === albumId);
}

export function addMangaFavorite(
  item: Omit<MangaFavoriteRecord, 'createdAt' | 'updatedAt'> & {
    createdAt?: number;
    updatedAt?: number;
  },
  storage: MangaStorage | null = defaultStorage(),
): void {
  if (!storage || !item.albumId) return;
  const now = Date.now();
  const current = readMangaFavorites(storage).filter(
    (existing) => existing.albumId !== item.albumId,
  );
  const next: MangaFavoriteRecord = {
    ...item,
    title: item.title || `JM${item.albumId}`,
    cover: item.cover || '',
    coverPath: item.coverPath || '',
    author: item.author || '',
    category: item.category || '',
    categorySub: item.categorySub || '',
    createdAt: item.createdAt ?? now,
    updatedAt: item.updatedAt ?? now,
  };
  try {
    storage.setItem(
      MANGA_FAVORITES_KEY,
      JSON.stringify([next, ...current].slice(0, MAX_ITEMS)),
    );
    emitMangaFavoritesChange();
  } catch {
    // 忽略写入失败。
  }
}

export function removeMangaFavorite(
  albumId: string,
  storage: MangaStorage | null = defaultStorage(),
): void {
  if (!storage || !albumId) return;
  const current = readMangaFavorites(storage);
  const next = current.filter((item) => item.albumId !== albumId);
  if (next.length === current.length) return;
  try {
    if (!next.length) storage.removeItem(MANGA_FAVORITES_KEY);
    else storage.setItem(MANGA_FAVORITES_KEY, JSON.stringify(next));
    emitMangaFavoritesChange();
  } catch {
    // 忽略删除失败。
  }
}

export function replaceMangaFavorites(
  items: MangaFavoriteRecord[],
  storage: MangaStorage | null = defaultStorage(),
): void {
  if (!storage) return;
  const seen = new Set<string>();
  const next: MangaFavoriteRecord[] = [];
  for (const value of items) {
    const item = normalize(value);
    if (!item || seen.has(item.albumId)) continue;
    seen.add(item.albumId);
    next.push(item);
  }
  next.sort((a, b) => b.updatedAt - a.updatedAt);
  const trimmed = next.slice(0, MAX_ITEMS);
  try {
    if (!trimmed.length) storage.removeItem(MANGA_FAVORITES_KEY);
    else storage.setItem(MANGA_FAVORITES_KEY, JSON.stringify(trimmed));
    emitMangaFavoritesChange();
  } catch {
    // 配额满时保留旧数据。
  }
}

export function clearMangaFavorites(
  storage: MangaStorage | null = defaultStorage(),
): void {
  if (!storage) return;
  try {
    storage.removeItem(MANGA_FAVORITES_KEY);
    emitMangaFavoritesChange();
  } catch {
    // 忽略清理失败。
  }
}

function emitMangaFavoritesChange(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(MANGA_FAVORITES_EVENT));
  }
}
