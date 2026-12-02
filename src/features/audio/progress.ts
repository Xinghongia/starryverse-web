/**
 * 听书进度：每本书一条，存章节、秒数和音色。
 *
 * 和阅读进度分开存（`fanqie:audio-progress:*`），这样同一本书的
 * 阅读位置和收听位置互不覆盖；历史页按类型分别展示。
 */

export type AudioMode = 'narrator' | 'tts';

export interface AudioProgress {
  bookId: string;
  title: string;
  cover: string;
  author: string;
  isAudio: boolean;
  chapterId: string;
  chapterTitle: string;
  index: number;
  chapterCount: number;
  /** 秒。 */
  position: number;
  /** 秒；未知时为 0。 */
  duration: number;
  toneId: string;
  mode: AudioMode;
  rate: number;
  updatedAt: number;
}

interface ProgressStorage {
  readonly length: number;
  key(index: number): string | null;
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export const AUDIO_PROGRESS_PREFIX = 'fanqie:audio-progress:';
export const AUDIO_PROGRESS_EVENT = 'anime-republic:audio-progress-changed';

function defaultStorage(): ProgressStorage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

function finite(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? value
    : fallback;
}

function normalize(value: unknown, bookId: string): AudioProgress | null {
  if (typeof value !== 'object' || value === null) return null;
  const map = value as Record<string, unknown>;
  const chapterId = typeof map.chapterId === 'string' ? map.chapterId : '';
  if (!chapterId) return null;
  return {
    bookId,
    title: typeof map.title === 'string' ? map.title : '',
    cover: typeof map.cover === 'string' ? map.cover : '',
    author: typeof map.author === 'string' ? map.author : '',
    isAudio: map.isAudio === true,
    chapterId,
    chapterTitle:
      typeof map.chapterTitle === 'string' ? map.chapterTitle : '',
    index: Math.max(0, Math.trunc(finite(map.index))),
    chapterCount: Math.max(0, Math.trunc(finite(map.chapterCount))),
    position: Math.max(0, finite(map.position)),
    duration: Math.max(0, finite(map.duration)),
    toneId: typeof map.toneId === 'string' ? map.toneId : '0',
    mode: map.mode === 'narrator' ? 'narrator' : 'tts',
    rate: finite(map.rate, 1) > 0 ? finite(map.rate, 1) : 1,
    updatedAt: Math.trunc(finite(map.updatedAt)),
  };
}

export function readAudioProgress(
  bookId: string,
  storage: ProgressStorage | null = defaultStorage(),
): AudioProgress | null {
  if (!storage || !bookId) return null;
  try {
    const raw = storage.getItem(AUDIO_PROGRESS_PREFIX + bookId);
    if (!raw) return null;
    return normalize(JSON.parse(raw), bookId);
  } catch {
    return null;
  }
}

export function listAudioProgress(
  storage: ProgressStorage | null = defaultStorage(),
): AudioProgress[] {
  if (!storage) return [];
  const items: AudioProgress[] = [];
  for (let index = 0; index < storage.length; index += 1) {
    const key = storage.key(index);
    if (!key || !key.startsWith(AUDIO_PROGRESS_PREFIX)) continue;
    const bookId = key.slice(AUDIO_PROGRESS_PREFIX.length);
    if (!bookId) continue;
    const progress = readAudioProgress(bookId, storage);
    if (progress) items.push(progress);
  }
  return items.sort(
    (a, b) => b.updatedAt - a.updatedAt || a.bookId.localeCompare(b.bookId),
  );
}

export function saveAudioProgress(
  progress: AudioProgress,
  storage: ProgressStorage | null = defaultStorage(),
): void {
  if (!storage || !progress.bookId) return;
  try {
    const { bookId, ...rest } = progress;
    storage.setItem(
      AUDIO_PROGRESS_PREFIX + bookId,
      JSON.stringify(rest),
    );
    emitAudioProgressChange();
  } catch {
    // 隐私模式下写不进去不影响播放。
  }
}

/** 云端同步落地用：整体替换本机听书进度，只保留最近 200 本。 */
export function replaceAllAudioProgress(
  entries: AudioProgress[],
  storage: ProgressStorage | null = defaultStorage(),
): void {
  if (!storage) return;
  const keys: string[] = [];
  for (let index = 0; index < storage.length; index += 1) {
    const key = storage.key(index);
    if (key?.startsWith(AUDIO_PROGRESS_PREFIX)) keys.push(key);
  }
  try {
    for (const key of keys) storage.removeItem(key);
    const normalized = entries
      .map((entry) => normalize(entry, entry.bookId))
      .filter((entry): entry is AudioProgress => Boolean(entry))
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, 200);
    for (const entry of normalized) {
      const { bookId, ...rest } = entry;
      storage.setItem(AUDIO_PROGRESS_PREFIX + bookId, JSON.stringify(rest));
    }
    emitAudioProgressChange();
  } catch {
    // 写入失败时保留旧数据，下一次同步再试。
  }
}

export function removeAudioProgress(
  bookId: string,
  storage: ProgressStorage | null = defaultStorage(),
): void {
  if (!storage || !bookId) return;
  try {
    storage.removeItem(AUDIO_PROGRESS_PREFIX + bookId);
    emitAudioProgressChange();
  } catch {
    // 忽略删除失败。
  }
}

export function clearAudioProgress(
  storage: ProgressStorage | null = defaultStorage(),
): void {
  if (!storage) return;
  const keys: string[] = [];
  for (let index = 0; index < storage.length; index += 1) {
    const key = storage.key(index);
    if (key?.startsWith(AUDIO_PROGRESS_PREFIX)) keys.push(key);
  }
  if (!keys.length) return;
  try {
    for (const key of keys) storage.removeItem(key);
    emitAudioProgressChange();
  } catch {
    // 忽略清理失败。
  }
}

function emitAudioProgressChange(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(AUDIO_PROGRESS_EVENT));
  }
}
