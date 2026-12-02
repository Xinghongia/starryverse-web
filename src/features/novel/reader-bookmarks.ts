import type { ReaderStorage } from './reader-settings';

export interface ReaderBookmark {
  id: string;
  chapterId: string;
  chapterTitle: string;
  fraction: number;
  excerpt: string;
  createdAt: number;
}

const STORAGE_PREFIX = 'fanqie:reader-bookmarks:';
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
      typeof record.chapterTitle === 'string' ? record.chapterTitle : '未命名章节',
    fraction: Number.isFinite(fraction)
      ? Math.min(1, Math.max(0, fraction))
      : 0,
    excerpt: typeof record.excerpt === 'string' ? record.excerpt : '',
    createdAt: Number(record.createdAt) || 0,
  };
}

export function parseBookmarks(raw: string | null): ReaderBookmark[] {
  if (!raw) return [];
  try {
    const value = JSON.parse(raw);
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

export function readBookmarks(
  bookId: string,
  storage?: ReaderStorage | null,
): ReaderBookmark[] {
  const target = storageOf(storage);
  if (!target || !bookId) return [];
  try {
    return parseBookmarks(target.getItem(STORAGE_PREFIX + bookId));
  } catch {
    return [];
  }
}

export function saveBookmarks(
  bookId: string,
  bookmarks: ReaderBookmark[],
  storage?: ReaderStorage | null,
): ReaderBookmark[] {
  const target = storageOf(storage);
  const next = bookmarks
    .slice()
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, MAX_BOOKMARKS);
  if (target && bookId) {
    try {
      target.setItem(STORAGE_PREFIX + bookId, JSON.stringify(next));
    } catch {
      // 隐私模式下写不进去不影响阅读。
    }
  }
  return next;
}

export function addBookmark(
  bookId: string,
  bookmark: ReaderBookmark,
  storage?: ReaderStorage | null,
): ReaderBookmark[] {
  const current = readBookmarks(bookId, storage);
  return saveBookmarks(
    bookId,
    [bookmark, ...current.filter((item) => item.id !== bookmark.id)],
    storage,
  );
}

export function removeBookmark(
  bookId: string,
  id: string,
  storage?: ReaderStorage | null,
): ReaderBookmark[] {
  return saveBookmarks(
    bookId,
    readBookmarks(bookId, storage).filter((item) => item.id !== id),
    storage,
  );
}
