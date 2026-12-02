import { describe, expect, it } from 'vitest';
import {
  addToShelf,
  clearShelf,
  isOnShelf,
  readShelf,
  removeFromShelf,
  toggleShelf,
  type ShelfItem,
} from '../src/lib/shelf/shelf';

class MemoryStorage {
  private readonly map = new Map<string, string>();

  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }

  removeItem(key: string): void {
    this.map.delete(key);
  }
}

function makeItem(overrides: Partial<ShelfItem> = {}): ShelfItem {
  return {
    mediaType: 'novel',
    id: 'book-1',
    title: '测试小说',
    author: '测试作者',
    cover: 'https://example.com/cover.jpg',
    category: '玄幻',
    addedAt: 1000,
    ...overrides,
  };
}

describe('本地书架', () => {
  it('加入后能读到，并判断在书架里', () => {
    const storage = new MemoryStorage();
    addToShelf(makeItem(), storage);
    expect(readShelf(storage)).toHaveLength(1);
    expect(isOnShelf('novel', 'book-1', storage)).toBe(true);
    expect(isOnShelf('novel', 'book-2', storage)).toBe(false);
  });

  it('同一本书重复加入只保留一条，并移到最前', () => {
    const storage = new MemoryStorage();
    addToShelf(makeItem({ id: 'book-1', addedAt: 1000 }), storage);
    addToShelf(makeItem({ id: 'book-2', addedAt: 2000 }), storage);
    addToShelf(
      makeItem({ id: 'book-1', title: '改过的书名', addedAt: 3000 }),
      storage,
    );
    const items = readShelf(storage);
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({ id: 'book-1', title: '改过的书名' });
    expect(items[1].id).toBe('book-2');
  });

  it('不同内容类型可以有相同 ID', () => {
    const storage = new MemoryStorage();
    addToShelf(makeItem({ mediaType: 'novel', id: 'same' }), storage);
    addToShelf(makeItem({ mediaType: 'audio', id: 'same' }), storage);
    addToShelf(makeItem({ mediaType: 'manga', id: 'same' }), storage);
    expect(readShelf(storage)).toHaveLength(3);
    expect(isOnShelf('audio', 'same', storage)).toBe(true);
  });

  it('移出书架只删对应类型的那一本', () => {
    const storage = new MemoryStorage();
    addToShelf(makeItem({ mediaType: 'novel', id: 'same' }), storage);
    addToShelf(makeItem({ mediaType: 'manga', id: 'same' }), storage);
    removeFromShelf('novel', 'same', storage);
    expect(isOnShelf('novel', 'same', storage)).toBe(false);
    expect(isOnShelf('manga', 'same', storage)).toBe(true);
  });

  it('toggle 返回切换后的状态', () => {
    const storage = new MemoryStorage();
    expect(toggleShelf(makeItem(), storage)).toBe(true);
    expect(isOnShelf('novel', 'book-1', storage)).toBe(true);
    expect(toggleShelf(makeItem(), storage)).toBe(false);
    expect(isOnShelf('novel', 'book-1', storage)).toBe(false);
  });

  it('清空书架只清对应类型', () => {
    const storage = new MemoryStorage();
    addToShelf(makeItem({ mediaType: 'novel', id: 'novel-1' }), storage);
    addToShelf(makeItem({ mediaType: 'novel', id: 'novel-2' }), storage);
    addToShelf(makeItem({ mediaType: 'manga', id: 'manga-1' }), storage);
    clearShelf('novel', storage);
    expect(readShelf(storage).map((item) => item.id)).toEqual(['manga-1']);
  });

  it('损坏的 JSON 返回空书架', () => {
    const storage = new MemoryStorage();
    storage.setItem('anime-republic:shelf', '{bad');
    expect(readShelf(storage)).toEqual([]);
  });

  it('忽略字段不完整或类型非法的记录', () => {
    const storage = new MemoryStorage();
    storage.setItem(
      'anime-republic:shelf',
      JSON.stringify([
        { mediaType: 'novel', id: 'ok', title: '正常', addedAt: 2 },
        { mediaType: 'anime', id: 'bad', title: '类型不对', addedAt: 1 },
        { mediaType: 'novel', id: '', title: '缺 ID', addedAt: 1 },
        { mediaType: 'novel', id: 'no-title', title: '', addedAt: 1 },
        null,
      ]),
    );
    expect(readShelf(storage).map((item) => item.id)).toEqual(['ok']);
  });

  it('最多保留 300 本，新的在前', () => {
    const storage = new MemoryStorage();
    for (let index = 0; index < 305; index += 1) {
      addToShelf(
        makeItem({ id: `book-${index}`, addedAt: index + 1 }),
        storage,
      );
    }
    const items = readShelf(storage);
    expect(items).toHaveLength(300);
    expect(items[0].id).toBe('book-304');
  });
});
