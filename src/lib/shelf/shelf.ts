/**
 * 书架：小说、听书现在用，漫画以后也用。
 * 本机按 mediaType + id 去重；登录后由 CloudSyncProvider 同步到账号云端。
 */
export type ShelfMediaType = 'novel' | 'audio' | 'manga' | 'lightnovel';

export interface ShelfItem {
  mediaType: ShelfMediaType;
  id: string;
  title: string;
  author: string;
  cover: string;
  category: string;
  addedAt: number;
}

interface ShelfStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export const SHELF_STORAGE_KEY = 'anime-republic:shelf';
const MAX_ITEMS = 300;
export const SHELF_EVENT = 'anime-republic:shelf-changed';

function defaultStorage(): ShelfStorage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

function normalizeItem(value: unknown): ShelfItem | null {
  if (typeof value !== 'object' || value === null) return null;
  const map = value as Record<string, unknown>;
  const mediaType = map.mediaType;
  if (
    mediaType !== 'novel' &&
    mediaType !== 'audio' &&
    mediaType !== 'manga' &&
    mediaType !== 'lightnovel'
  ) {
    return null;
  }
  const id = typeof map.id === 'string' ? map.id : '';
  const title = typeof map.title === 'string' ? map.title : '';
  if (!id || !title) return null;
  return {
    mediaType,
    id,
    title,
    author: typeof map.author === 'string' ? map.author : '',
    cover: typeof map.cover === 'string' ? map.cover : '',
    category: typeof map.category === 'string' ? map.category : '',
    addedAt:
      typeof map.addedAt === 'number' && Number.isFinite(map.addedAt)
        ? Math.trunc(map.addedAt)
        : 0,
  };
}

export function readShelf(
  storage: ShelfStorage | null = defaultStorage(),
): ShelfItem[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(SHELF_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const items: ShelfItem[] = [];
    for (const value of parsed) {
      const item = normalizeItem(value);
      if (!item) continue;
      const key = `${item.mediaType}:${item.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      items.push(item);
    }
    return items
      .sort((a, b) => b.addedAt - a.addedAt)
      .slice(0, MAX_ITEMS);
  } catch {
    return [];
  }
}

/** 云端同步落地用：整体替换本机书架，保留去重、排序和上限。 */
export function replaceShelf(
  items: ShelfItem[],
  storage: ShelfStorage | null = defaultStorage(),
): void {
  if (!storage) return;
  const seen = new Set<string>();
  const next: ShelfItem[] = [];
  for (const value of items) {
    const item = normalizeItem(value);
    if (!item) continue;
    const key = `${item.mediaType}:${item.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    next.push(item);
  }
  next.sort((a, b) => b.addedAt - a.addedAt);
  const trimmed = next.slice(0, MAX_ITEMS);
  try {
    if (trimmed.length === 0) storage.removeItem(SHELF_STORAGE_KEY);
    else storage.setItem(SHELF_STORAGE_KEY, JSON.stringify(trimmed));
    emitShelfChange();
  } catch {
    // 配额满时保持旧数据，下一次同步再试。
  }
}

export function isOnShelf(
  mediaType: ShelfMediaType,
  id: string,
  storage: ShelfStorage | null = defaultStorage(),
): boolean {
  if (!id) return false;
  return readShelf(storage).some(
    (item) => item.mediaType === mediaType && item.id === id,
  );
}

export function addToShelf(
  item: Omit<ShelfItem, 'addedAt'> & { addedAt?: number },
  storage: ShelfStorage | null = defaultStorage(),
): void {
  if (!storage || !item.id || !item.title) return;
  const current = readShelf(storage).filter(
    (existing) =>
      !(existing.mediaType === item.mediaType && existing.id === item.id),
  );
  const next: ShelfItem = {
    mediaType: item.mediaType,
    id: item.id,
    title: item.title,
    author: item.author,
    cover: item.cover,
    category: item.category,
    addedAt: item.addedAt ?? Date.now(),
  };
  try {
    storage.setItem(
      SHELF_STORAGE_KEY,
      JSON.stringify([next, ...current].slice(0, MAX_ITEMS)),
    );
    emitShelfChange();
  } catch {
    // 隐私模式或配额满时放弃写入，不影响阅读。
  }
}

export function removeFromShelf(
  mediaType: ShelfMediaType,
  id: string,
  storage: ShelfStorage | null = defaultStorage(),
): void {
  if (!storage || !id) return;
  const current = readShelf(storage);
  const next = current.filter(
    (item) => !(item.mediaType === mediaType && item.id === id),
  );
  if (next.length === current.length) return;
  try {
    if (next.length === 0) storage.removeItem(SHELF_STORAGE_KEY);
    else storage.setItem(SHELF_STORAGE_KEY, JSON.stringify(next));
    emitShelfChange();
  } catch {
    // 忽略写入失败。
  }
}

export function clearShelf(
  mediaType: ShelfMediaType,
  storage: ShelfStorage | null = defaultStorage(),
): void {
  if (!storage) return;
  const current = readShelf(storage);
  const next = current.filter((item) => item.mediaType !== mediaType);
  if (next.length === current.length) return;
  try {
    if (next.length === 0) storage.removeItem(SHELF_STORAGE_KEY);
    else storage.setItem(SHELF_STORAGE_KEY, JSON.stringify(next));
    emitShelfChange();
  } catch {
    // 忽略写入失败。
  }
}

/** 返回切换后是否在书架里。 */
export function toggleShelf(
  item: Omit<ShelfItem, 'addedAt'> & { addedAt?: number },
  storage: ShelfStorage | null = defaultStorage(),
): boolean {
  if (isOnShelf(item.mediaType, item.id, storage)) {
    removeFromShelf(item.mediaType, item.id, storage);
    return false;
  }
  addToShelf(item, storage);
  return true;
}

function emitShelfChange(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(SHELF_EVENT));
  }
}
