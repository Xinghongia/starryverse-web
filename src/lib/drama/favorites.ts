/**
 * 短剧/漫剧收藏（本机 + 账号云端）。
 * 短剧没有书架，收藏就是唯一的追剧入口。
 */

import type { DramaKind } from './history';

export interface DramaFavorite {
  seriesId: string;
  kind: DramaKind;
  title: string;
  cover: string;
  episodeCount: number;
  createdAt: number;
  updatedAt: number;
}

interface DramaStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export const DRAMA_FAVORITES_KEY = 'anime-republic:drama-favorites';
export const DRAMA_FAVORITES_EVENT = 'anime-republic:drama-favorites-changed';
const MAX_ITEMS = 500;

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

function time(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.trunc(value)
    : fallback;
}

function normalize(value: unknown): DramaFavorite | null {
  if (typeof value !== 'object' || value === null) return null;
  const map = value as Record<string, unknown>;
  const seriesId = text(map.seriesId);
  if (!seriesId) return null;
  const createdAt = time(map.createdAt);
  return {
    seriesId,
    kind: map.kind === 'manju' ? 'manju' : 'video',
    title: text(map.title) || seriesId,
    cover: text(map.cover),
    episodeCount: Math.max(0, time(map.episodeCount)),
    createdAt,
    updatedAt: time(map.updatedAt, createdAt),
  };
}

export function readDramaFavorites(
  storage: DramaStorage | null = defaultStorage(),
): DramaFavorite[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(DRAMA_FAVORITES_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const items: DramaFavorite[] = [];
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

export function isDramaFavorite(
  seriesId: string,
  storage: DramaStorage | null = defaultStorage(),
): boolean {
  if (!seriesId) return false;
  return readDramaFavorites(storage).some((item) => item.seriesId === seriesId);
}

export function addDramaFavorite(
  item: Omit<DramaFavorite, 'createdAt' | 'updatedAt'> & {
    createdAt?: number;
    updatedAt?: number;
  },
  storage: DramaStorage | null = defaultStorage(),
): void {
  if (!storage || !item.seriesId) return;
  const now = Date.now();
  const current = readDramaFavorites(storage).filter(
    (existing) => existing.seriesId !== item.seriesId,
  );
  const next: DramaFavorite = {
    ...item,
    title: item.title || item.seriesId,
    cover: item.cover || '',
    createdAt: item.createdAt ?? now,
    updatedAt: item.updatedAt ?? now,
  };
  try {
    storage.setItem(
      DRAMA_FAVORITES_KEY,
      JSON.stringify([next, ...current].slice(0, MAX_ITEMS)),
    );
    emitDramaFavoritesChange();
  } catch {
    // 忽略写入失败。
  }
}

export function removeDramaFavorite(
  seriesId: string,
  storage: DramaStorage | null = defaultStorage(),
): void {
  if (!storage || !seriesId) return;
  const current = readDramaFavorites(storage);
  const next = current.filter((item) => item.seriesId !== seriesId);
  if (next.length === current.length) return;
  try {
    if (!next.length) storage.removeItem(DRAMA_FAVORITES_KEY);
    else storage.setItem(DRAMA_FAVORITES_KEY, JSON.stringify(next));
    emitDramaFavoritesChange();
  } catch {
    // 忽略写入失败。
  }
}

export function replaceDramaFavorites(
  items: DramaFavorite[],
  storage: DramaStorage | null = defaultStorage(),
): void {
  if (!storage) return;
  const seen = new Set<string>();
  const next: DramaFavorite[] = [];
  for (const value of items) {
    const item = normalize(value);
    if (!item || seen.has(item.seriesId)) continue;
    seen.add(item.seriesId);
    next.push(item);
  }
  next.sort((a, b) => b.updatedAt - a.updatedAt);
  const trimmed = next.slice(0, MAX_ITEMS);
  try {
    if (!trimmed.length) storage.removeItem(DRAMA_FAVORITES_KEY);
    else storage.setItem(DRAMA_FAVORITES_KEY, JSON.stringify(trimmed));
    emitDramaFavoritesChange();
  } catch {
    // 配额满时保留旧数据。
  }
}

export function clearDramaFavorites(
  storage: DramaStorage | null = defaultStorage(),
): void {
  if (!storage) return;
  try {
    storage.removeItem(DRAMA_FAVORITES_KEY);
    emitDramaFavoritesChange();
  } catch {
    // 忽略清理失败。
  }
}

function emitDramaFavoritesChange(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(DRAMA_FAVORITES_EVENT));
  }
}
