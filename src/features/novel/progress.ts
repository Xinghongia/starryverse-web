export interface NovelProgress {
  chapterId: string;
  chapterTitle: string;
  index: number;
  bookTitle: string;
  cover: string;
  updatedAt: number;
}

export interface NovelProgressEntry extends NovelProgress {
  bookId: string;
}

interface ProgressStorage {
  readonly length: number;
  key(index: number): string | null;
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export const NOVEL_PROGRESS_PREFIX = 'fanqie:novel-progress:';
export const NOVEL_PROGRESS_EVENT = 'anime-republic:novel-progress-changed';

function defaultStorage(): ProgressStorage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

function normalizeProgress(value: unknown): NovelProgress | null {
  if (typeof value !== 'object' || value === null) return null;
  const map = value as Record<string, unknown>;
  if (typeof map.chapterId !== 'string' || !map.chapterId) return null;
  return {
    chapterId: map.chapterId,
    chapterTitle: typeof map.chapterTitle === 'string' ? map.chapterTitle : '',
    index:
      typeof map.index === 'number' && Number.isFinite(map.index)
        ? Math.trunc(map.index)
        : 0,
    bookTitle: typeof map.bookTitle === 'string' ? map.bookTitle : '',
    cover: typeof map.cover === 'string' ? map.cover : '',
    updatedAt:
      typeof map.updatedAt === 'number' && Number.isFinite(map.updatedAt)
        ? Math.trunc(map.updatedAt)
        : 0,
  };
}

export function readProgress(
  bookId: string,
  storage: ProgressStorage | null = defaultStorage(),
): NovelProgress | null {
  if (!storage || !bookId) return null;
  try {
    const raw = storage.getItem(NOVEL_PROGRESS_PREFIX + bookId);
    if (!raw) return null;
    return normalizeProgress(JSON.parse(raw));
  } catch {
    return null;
  }
}

/** 列出所有读过的书，按最近阅读排序；历史页直接用它。 */
export function listProgress(
  storage: ProgressStorage | null = defaultStorage(),
): NovelProgressEntry[] {
  if (!storage) return [];
  const items: NovelProgressEntry[] = [];
  for (let index = 0; index < storage.length; index += 1) {
    const key = storage.key(index);
    if (!key || !key.startsWith(NOVEL_PROGRESS_PREFIX)) continue;
    const bookId = key.slice(NOVEL_PROGRESS_PREFIX.length);
    if (!bookId) continue;
    const progress = readProgress(bookId, storage);
    if (progress) items.push({ ...progress, bookId });
  }
  return items.sort(
    (a, b) => b.updatedAt - a.updatedAt || a.bookId.localeCompare(b.bookId),
  );
}

export function saveProgress(
  bookId: string,
  progress: NovelProgress,
  storage: ProgressStorage | null = defaultStorage(),
): void {
  if (!storage || !bookId) return;
  try {
    storage.setItem(NOVEL_PROGRESS_PREFIX + bookId, JSON.stringify(progress));
    emitProgressChange();
  } catch {
    // 隐私模式下写不进去不影响阅读。
  }
}

/** 云端同步落地用：整体替换本机阅读进度，只保留最近 200 本。 */
export function replaceAllProgress(
  entries: NovelProgressEntry[],
  storage: ProgressStorage | null = defaultStorage(),
): void {
  if (!storage) return;
  const keys: string[] = [];
  for (let index = 0; index < storage.length; index += 1) {
    const key = storage.key(index);
    if (key?.startsWith(NOVEL_PROGRESS_PREFIX)) keys.push(key);
  }
  try {
    for (const key of keys) storage.removeItem(key);
    const normalized = entries
      .map((entry) => {
        const progress = normalizeProgress(entry);
        return progress ? { ...progress, bookId: entry.bookId } : null;
      })
      .filter((entry): entry is NovelProgressEntry => Boolean(entry))
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, 200);
    for (const entry of normalized) {
      const { bookId, ...progress } = entry;
      storage.setItem(
        NOVEL_PROGRESS_PREFIX + bookId,
        JSON.stringify(progress),
      );
    }
    emitProgressChange();
  } catch {
    // 写入失败时保留旧数据，下一次同步再试。
  }
}

export function removeProgress(
  bookId: string,
  storage: ProgressStorage | null = defaultStorage(),
): void {
  if (!storage || !bookId) return;
  try {
    storage.removeItem(NOVEL_PROGRESS_PREFIX + bookId);
    emitProgressChange();
  } catch {
    // 忽略删除失败。
  }
}

export function clearProgress(
  storage: ProgressStorage | null = defaultStorage(),
): void {
  if (!storage) return;
  const keys: string[] = [];
  for (let index = 0; index < storage.length; index += 1) {
    const key = storage.key(index);
    if (key?.startsWith(NOVEL_PROGRESS_PREFIX)) keys.push(key);
  }
  if (keys.length === 0) return;
  try {
    for (const key of keys) storage.removeItem(key);
    emitProgressChange();
  } catch {
    // 忽略清理失败。
  }
}

function emitProgressChange(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(NOVEL_PROGRESS_EVENT));
  }
}
