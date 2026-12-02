/**
 * 美图收藏（先本机保存；后续可接账号云端）。
 */
import type { GalleryFavoriteRecord } from '../../features/gallery/types';

interface GalleryStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export const GALLERY_FAVORITES_KEY = 'anime-republic:gallery-favorites';
export const GALLERY_FAVORITES_EVENT = 'anime-republic:gallery-favorites-changed';
const MAX_ITEMS = 500;

function defaultStorage(): GalleryStorage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function number(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.trunc(value)
    : 0;
}

function normalize(value: unknown): GalleryFavoriteRecord | null {
  if (typeof value !== 'object' || value === null) return null;
  const map = value as Record<string, unknown>;
  const id = text(map.id);
  if (!id) return null;
  const createdAt = number(map.createdAt);
  return {
    id,
    title: text(map.title) || `美图 ${id}`,
    cover: text(map.cover),
    photos: number(map.photos),
    videos: number(map.videos),
    createdAt,
    updatedAt: number(map.updatedAt) || createdAt,
  };
}

export function readGalleryFavorites(
  storage: GalleryStorage | null = defaultStorage(),
): GalleryFavoriteRecord[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(GALLERY_FAVORITES_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const items: GalleryFavoriteRecord[] = [];
    for (const value of parsed) {
      const item = normalize(value);
      if (!item || seen.has(item.id)) continue;
      seen.add(item.id);
      items.push(item);
    }
    return items.sort((a, b) => b.updatedAt - a.updatedAt).slice(0, MAX_ITEMS);
  } catch {
    return [];
  }
}

export function isGalleryFavorite(
  id: string,
  storage: GalleryStorage | null = defaultStorage(),
): boolean {
  if (!id) return false;
  return readGalleryFavorites(storage).some((item) => item.id === id);
}

export function addGalleryFavorite(
  item: Omit<GalleryFavoriteRecord, 'createdAt' | 'updatedAt'> & {
    createdAt?: number;
    updatedAt?: number;
  },
  storage: GalleryStorage | null = defaultStorage(),
): void {
  if (!storage || !item.id) return;
  const now = Date.now();
  const current = readGalleryFavorites(storage).filter(
    (existing) => existing.id !== item.id,
  );
  const next: GalleryFavoriteRecord = {
    ...item,
    title: item.title || `美图 ${item.id}`,
    cover: item.cover || '',
    photos: item.photos || 0,
    videos: item.videos || 0,
    createdAt: item.createdAt ?? now,
    updatedAt: item.updatedAt ?? now,
  };
  try {
    storage.setItem(
      GALLERY_FAVORITES_KEY,
      JSON.stringify([next, ...current].slice(0, MAX_ITEMS)),
    );
    emitChange();
  } catch {
    // 忽略写入失败。
  }
}

export function removeGalleryFavorite(
  id: string,
  storage: GalleryStorage | null = defaultStorage(),
): void {
  if (!storage || !id) return;
  const current = readGalleryFavorites(storage);
  const next = current.filter((item) => item.id !== id);
  if (next.length === current.length) return;
  try {
    if (!next.length) storage.removeItem(GALLERY_FAVORITES_KEY);
    else storage.setItem(GALLERY_FAVORITES_KEY, JSON.stringify(next));
    emitChange();
  } catch {
    // 忽略删除失败。
  }
}

export function replaceGalleryFavorites(
  items: GalleryFavoriteRecord[],
  storage: GalleryStorage | null = defaultStorage(),
): void {
  if (!storage) return;
  const seen = new Set<string>();
  const next: GalleryFavoriteRecord[] = [];
  for (const value of items) {
    const item = normalize(value);
    if (!item || seen.has(item.id)) continue;
    seen.add(item.id);
    next.push(item);
  }
  next.sort((a, b) => b.updatedAt - a.updatedAt);
  const trimmed = next.slice(0, MAX_ITEMS);
  try {
    if (!trimmed.length) storage.removeItem(GALLERY_FAVORITES_KEY);
    else storage.setItem(GALLERY_FAVORITES_KEY, JSON.stringify(trimmed));
    emitChange();
  } catch {
    // 配额满时保留旧数据。
  }
}

export function clearGalleryFavorites(
  storage: GalleryStorage | null = defaultStorage(),
): void {
  if (!storage) return;
  try {
    storage.removeItem(GALLERY_FAVORITES_KEY);
    emitChange();
  } catch {
    // 忽略清理失败。
  }
}

function emitChange(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(GALLERY_FAVORITES_EVENT));
  }
}
