/**
 * 漫画阅读历史（本机 + 账号云端）。
 * 每部漫画只保留一条，记录看到第几章、第几页。
 */
import type { MangaHistoryRecord } from '../../features/manga/types';

interface MangaStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export const MANGA_HISTORY_KEY = 'anime-republic:manga-history';
export const MANGA_HISTORY_EVENT = 'anime-republic:manga-history-changed';
const MAX_ITEMS = 200;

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

function finite(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function normalize(value: unknown): MangaHistoryRecord | null {
  if (typeof value !== 'object' || value === null) return null;
  const map = value as Record<string, unknown>;
  const albumId = text(map.albumId);
  if (!albumId) return null;
  return {
    albumId,
    title: text(map.title) || `JM${albumId}`,
    cover: text(map.cover),
    coverPath: text(map.coverPath),
    author: text(map.author),
    chapterId: text(map.chapterId),
    chapterIndex: Math.max(0, Math.trunc(finite(map.chapterIndex))),
    chapterName: text(map.chapterName),
    page: Math.max(0, Math.trunc(finite(map.page))),
    total: Math.max(0, Math.trunc(finite(map.total))),
    updatedAt: Math.trunc(finite(map.updatedAt)),
  };
}

export function readMangaHistory(
  storage: MangaStorage | null = defaultStorage(),
): MangaHistoryRecord[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(MANGA_HISTORY_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const items: MangaHistoryRecord[] = [];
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

export function saveMangaHistory(
  record: MangaHistoryRecord,
  storage: MangaStorage | null = defaultStorage(),
): void {
  if (!storage || !record.albumId) return;
  const normalized = normalize(record);
  if (!normalized) return;
  const current = readMangaHistory(storage).filter(
    (item) => item.albumId !== normalized.albumId,
  );
  try {
    storage.setItem(
      MANGA_HISTORY_KEY,
      JSON.stringify([normalized, ...current].slice(0, MAX_ITEMS)),
    );
    emitMangaHistoryChange();
  } catch {
    // 隐私模式或配额满时忽略。
  }
}

export function removeMangaHistory(
  albumId: string,
  storage: MangaStorage | null = defaultStorage(),
): void {
  if (!storage || !albumId) return;
  const current = readMangaHistory(storage);
  const next = current.filter((item) => item.albumId !== albumId);
  if (next.length === current.length) return;
  try {
    if (!next.length) storage.removeItem(MANGA_HISTORY_KEY);
    else storage.setItem(MANGA_HISTORY_KEY, JSON.stringify(next));
    emitMangaHistoryChange();
  } catch {
    // 忽略删除失败。
  }
}

export function replaceMangaHistory(
  records: MangaHistoryRecord[],
  storage: MangaStorage | null = defaultStorage(),
): void {
  if (!storage) return;
  const seen = new Set<string>();
  const next: MangaHistoryRecord[] = [];
  for (const value of records) {
    const item = normalize(value);
    if (!item || seen.has(item.albumId)) continue;
    seen.add(item.albumId);
    next.push(item);
  }
  next.sort((a, b) => b.updatedAt - a.updatedAt);
  const trimmed = next.slice(0, MAX_ITEMS);
  try {
    if (!trimmed.length) storage.removeItem(MANGA_HISTORY_KEY);
    else storage.setItem(MANGA_HISTORY_KEY, JSON.stringify(trimmed));
    emitMangaHistoryChange();
  } catch {
    // 写入失败时保留旧数据。
  }
}

export function clearMangaHistory(
  storage: MangaStorage | null = defaultStorage(),
): void {
  if (!storage) return;
  try {
    storage.removeItem(MANGA_HISTORY_KEY);
    emitMangaHistoryChange();
  } catch {
    // 忽略清理失败。
  }
}

function emitMangaHistoryChange(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(MANGA_HISTORY_EVENT));
  }
}
