import type { ReaderStorage } from '../novel/reader-settings';
import type { ReaderBookmark } from '../novel/reader-bookmarks';

const STORAGE_PREFIX = 'wenku8:reader-bookmarks:';
const MAX_BOOKMARKS = 200;

function storageOf(storage?: ReaderStorage | null): ReaderStorage | null {
  if (storage !== undefined) return storage;
  return typeof localStorage === 'undefined' ? null : localStorage;
}

function normalizeBookmark(value: unknown): ReaderBookmark | null {
  if (typeof value !== 'object' || value === null) return null;
  const record = value as Record<string, unknown>;
  if (typeof record.chapterId !== 'string' || !record.chapterId) return null;
  const fraction = Number(record.fraction);
  return {
    id:
      typeof record.id === 'string' && record.id
        ? record.id
        : `${record.chapterId}:${Number(record.createdAt) || 0}`,
    chapterId: record.chapterId,
    chapterTitle:
      typeof record.chapterTitle === 'string'
        ? record.chapterTitle
        : '未命名章节',
    fraction: Number.isFinite(fraction)
      ? Math.min(1, Math.max(0, fraction))
      : 0,
    excerpt: typeof record.excerpt === 'string' ? record.excerpt : '',
    createdAt: Number(record.createdAt) || 0,
  };
}

export function readLightNovelBookmarks(
  aid: number,
  storage?: ReaderStorage | null,
): ReaderBookmark[] {
  const target = storageOf(storage);
  if (!target || !Number.isInteger(aid) || aid <= 0) return [];
  try {
    const raw = target.getItem(STORAGE_PREFIX + aid);
    if (!raw) return [];
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value)) return [];
    return value
      .map(normalizeBookmark)
      .filter((item): item is ReaderBookmark => Boolean(item))
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, MAX_BOOKMARKS);
  } catch {
    return [];
  }
}

function save(
  aid: number,
  bookmarks: ReaderBookmark[],
  storage?: ReaderStorage | null,
): ReaderBookmark[] {
  const target = storageOf(storage);
  const next = bookmarks
    .slice()
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, MAX_BOOKMARKS);
  if (target && Number.isInteger(aid) && aid > 0) {
    try {
      target.setItem(STORAGE_PREFIX + aid, JSON.stringify(next));
    } catch {
      // 隐私模式下写不进去不影响阅读。
    }
  }
  return next;
}

export function addLightNovelBookmark(
  aid: number,
  bookmark: ReaderBookmark,
  storage?: ReaderStorage | null,
): ReaderBookmark[] {
  const current = readLightNovelBookmarks(aid, storage);
  return save(
    aid,
    [bookmark, ...current.filter((item) => item.id !== bookmark.id)],
    storage,
  );
}

export function removeLightNovelBookmark(
  aid: number,
  id: string,
  storage?: ReaderStorage | null,
): ReaderBookmark[] {
  return save(
    aid,
    readLightNovelBookmarks(aid, storage).filter((item) => item.id !== id),
    storage,
  );
}
