/**
 * 美图浏览历史（先本机保存；后续可接账号云端）。
 */
import type { GalleryHistoryRecord } from '../../features/gallery/types';

interface GalleryStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export const GALLERY_HISTORY_KEY = 'anime-republic:gallery-history';
export const GALLERY_HISTORY_EVENT = 'anime-republic:gallery-history-changed';
const MAX_ITEMS = 300;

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

function normalize(value: unknown): GalleryHistoryRecord | null {
  if (typeof value !== 'object' || value === null) return null;
  const map = value as Record<string, unknown>;
  const id = text(map.id);
  if (!id) return null;
  return {
    id,
    title: text(map.title) || `美图 ${id}`,
    cover: text(map.cover),
    viewedAt: number(map.viewedAt),
  };
}

export function readGalleryHistory(
  storage: GalleryStorage | null = defaultStorage(),
): GalleryHistoryRecord[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(GALLERY_HISTORY_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const items: GalleryHistoryRecord[] = [];
    for (const value of parsed) {
      const item = normalize(value);
      if (!item || seen.has(item.id)) continue;
      seen.add(item.id);
      items.push(item);
    }
    return items.sort((a, b) => b.viewedAt - a.viewedAt).slice(0, MAX_ITEMS);
  } catch {
    return [];
  }
}

export function saveGalleryHistory(
  record: GalleryHistoryRecord,
  storage: GalleryStorage | null = defaultStorage(),
): void {
  if (!storage || !record.id) return;
  const normalized = normalize({ ...record, viewedAt: record.viewedAt || Date.now() });
  if (!normalized) return;
  const current = readGalleryHistory(storage).filter(
    (item) => item.id !== normalized.id,
  );
  try {
    storage.setItem(
      GALLERY_HISTORY_KEY,
      JSON.stringify([normalized, ...current].slice(0, MAX_ITEMS)),
    );
    emitChange();
  } catch {
    // 忽略写入失败。
  }
}

export function removeGalleryHistory(
  id: string,
  storage: GalleryStorage | null = defaultStorage(),
): void {
  if (!storage || !id) return;
  const current = readGalleryHistory(storage);
  const next = current.filter((item) => item.id !== id);
  if (next.length === current.length) return;
  try {
    if (!next.length) storage.removeItem(GALLERY_HISTORY_KEY);
    else storage.setItem(GALLERY_HISTORY_KEY, JSON.stringify(next));
    emitChange();
  } catch {
    // 忽略删除失败。
  }
}

export function replaceGalleryHistory(
  records: GalleryHistoryRecord[],
  storage: GalleryStorage | null = defaultStorage(),
): void {
  if (!storage) return;
  const seen = new Set<string>();
  const next: GalleryHistoryRecord[] = [];
  for (const value of records) {
    const item = normalize(value);
    if (!item || seen.has(item.id)) continue;
    seen.add(item.id);
    next.push(item);
  }
  next.sort((a, b) => b.viewedAt - a.viewedAt);
  const trimmed = next.slice(0, MAX_ITEMS);
  try {
    if (!trimmed.length) storage.removeItem(GALLERY_HISTORY_KEY);
    else storage.setItem(GALLERY_HISTORY_KEY, JSON.stringify(trimmed));
    emitChange();
  } catch {
    // 写入失败时保留旧数据。
  }
}

export function clearGalleryHistory(
  storage: GalleryStorage | null = defaultStorage(),
): void {
  if (!storage) return;
  try {
    storage.removeItem(GALLERY_HISTORY_KEY);
    emitChange();
  } catch {
    // 忽略清理失败。
  }
}

function emitChange(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(GALLERY_HISTORY_EVENT));
  }
}
