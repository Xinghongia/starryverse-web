export interface LightNovelProgress {
  chapterId: number;
  chapterTitle: string;
  index: number;
  fraction: number;
  bookTitle: string;
  cover: string;
  author: string;
  updatedAt: number;
}

export interface LightNovelProgressEntry extends LightNovelProgress {
  aid: number;
}

interface ProgressStorage {
  readonly length: number;
  key(index: number): string | null;
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export const LIGHTNOVEL_PROGRESS_PREFIX = 'wenku8:lightnovel-progress:';
export const LIGHTNOVEL_PROGRESS_EVENT = 'wenku8:lightnovel-progress-changed';

function defaultStorage(): ProgressStorage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

function normalizeProgress(value: unknown): LightNovelProgress | null {
  if (typeof value !== 'object' || value === null) return null;
  const map = value as Record<string, unknown>;
  const chapterId = Number(map.chapterId);
  if (!Number.isInteger(chapterId) || chapterId <= 0) return null;
  const fraction = Number(map.fraction);
  return {
    chapterId,
    chapterTitle:
      typeof map.chapterTitle === 'string' ? map.chapterTitle : '',
    index:
      typeof map.index === 'number' && Number.isFinite(map.index)
        ? Math.trunc(map.index)
        : 0,
    fraction: Number.isFinite(fraction)
      ? Math.min(1, Math.max(0, fraction))
      : 0,
    bookTitle: typeof map.bookTitle === 'string' ? map.bookTitle : '',
    cover: typeof map.cover === 'string' ? map.cover : '',
    author: typeof map.author === 'string' ? map.author : '',
    updatedAt:
      typeof map.updatedAt === 'number' && Number.isFinite(map.updatedAt)
        ? Math.trunc(map.updatedAt)
        : 0,
  };
}

export function readLightNovelProgress(
  aid: number,
  storage: ProgressStorage | null = defaultStorage(),
): LightNovelProgress | null {
  if (!storage || !Number.isInteger(aid) || aid <= 0) return null;
  try {
    const raw = storage.getItem(LIGHTNOVEL_PROGRESS_PREFIX + aid);
    if (!raw) return null;
    return normalizeProgress(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function listLightNovelProgress(
  storage: ProgressStorage | null = defaultStorage(),
): LightNovelProgressEntry[] {
  if (!storage) return [];
  const items: LightNovelProgressEntry[] = [];
  for (let index = 0; index < storage.length; index += 1) {
    const key = storage.key(index);
    if (!key || !key.startsWith(LIGHTNOVEL_PROGRESS_PREFIX)) continue;
    const aid = Number(key.slice(LIGHTNOVEL_PROGRESS_PREFIX.length));
    if (!Number.isInteger(aid) || aid <= 0) continue;
    const progress = readLightNovelProgress(aid, storage);
    if (progress) items.push({ ...progress, aid });
  }
  return items.sort(
    (a, b) => b.updatedAt - a.updatedAt || a.aid - b.aid,
  );
}

export function saveLightNovelProgress(
  aid: number,
  progress: LightNovelProgress,
  storage: ProgressStorage | null = defaultStorage(),
): void {
  if (!storage || !Number.isInteger(aid) || aid <= 0) return;
  try {
    storage.setItem(
      LIGHTNOVEL_PROGRESS_PREFIX + aid,
      JSON.stringify(progress),
    );
    emitProgressChange();
  } catch {
    // 隐私模式下写不进去不影响阅读。
  }
}

export function replaceAllLightNovelProgress(
  entries: LightNovelProgressEntry[],
  storage: ProgressStorage | null = defaultStorage(),
): void {
  if (!storage) return;
  const keys: string[] = [];
  for (let index = 0; index < storage.length; index += 1) {
    const key = storage.key(index);
    if (key?.startsWith(LIGHTNOVEL_PROGRESS_PREFIX)) keys.push(key);
  }
  try {
    for (const key of keys) storage.removeItem(key);
    const normalized = entries
      .map((entry) => {
        const progress = normalizeProgress(entry);
        return progress ? { ...progress, aid: entry.aid } : null;
      })
      .filter((entry): entry is LightNovelProgressEntry => Boolean(entry))
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, 200);
    for (const entry of normalized) {
      const { aid, ...progress } = entry;
      storage.setItem(
        LIGHTNOVEL_PROGRESS_PREFIX + aid,
        JSON.stringify(progress),
      );
    }
    emitProgressChange();
  } catch {
    // 写入失败时保留旧数据，下一次同步再试。
  }
}

export function removeLightNovelProgress(
  aid: number,
  storage: ProgressStorage | null = defaultStorage(),
): void {
  if (!storage || !Number.isInteger(aid) || aid <= 0) return;
  try {
    storage.removeItem(LIGHTNOVEL_PROGRESS_PREFIX + aid);
    emitProgressChange();
  } catch {
    // 忽略删除失败。
  }
}

export function clearLightNovelProgress(
  storage: ProgressStorage | null = defaultStorage(),
): void {
  if (!storage) return;
  const keys: string[] = [];
  for (let index = 0; index < storage.length; index += 1) {
    const key = storage.key(index);
    if (key?.startsWith(LIGHTNOVEL_PROGRESS_PREFIX)) keys.push(key);
  }
  if (!keys.length) return;
  try {
    for (const key of keys) storage.removeItem(key);
    emitProgressChange();
  } catch {
    // 忽略清理失败。
  }
}

function emitProgressChange(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(LIGHTNOVEL_PROGRESS_EVENT));
  }
}
