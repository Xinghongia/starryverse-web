import { describe, expect, it } from 'vitest';
import {
  NOVEL_PROGRESS_PREFIX,
  clearProgress,
  listProgress,
  readProgress,
  removeProgress,
  saveProgress,
  type NovelProgress,
} from '../src/features/novel/progress';

class MemoryStorage {
  private readonly map = new Map<string, string>();

  get length(): number {
    return this.map.size;
  }

  key(index: number): string | null {
    return [...this.map.keys()][index] ?? null;
  }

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

function makeProgress(overrides: Partial<NovelProgress> = {}): NovelProgress {
  return {
    chapterId: 'chapter-1',
    chapterTitle: '第一章 开端',
    index: 0,
    bookTitle: '测试小说',
    cover: 'https://example.com/cover.jpg',
    updatedAt: 1000,
    ...overrides,
  };
}

describe('小说阅读进度', () => {
  it('保存后能读回，同一本书只占一个键', () => {
    const storage = new MemoryStorage();
    saveProgress('book-1', makeProgress(), storage);
    saveProgress(
      'book-1',
      makeProgress({ chapterId: 'chapter-2', index: 1, updatedAt: 2000 }),
      storage,
    );
    expect(storage.length).toBe(1);
    expect(readProgress('book-1', storage)).toMatchObject({
      chapterId: 'chapter-2',
      index: 1,
      updatedAt: 2000,
    });
  });

  it('列出所有读过的书，按最近阅读倒序', () => {
    const storage = new MemoryStorage();
    saveProgress('book-1', makeProgress({ updatedAt: 1000 }), storage);
    saveProgress('book-2', makeProgress({ updatedAt: 3000 }), storage);
    saveProgress('book-3', makeProgress({ updatedAt: 2000 }), storage);
    expect(listProgress(storage).map((item) => item.bookId)).toEqual([
      'book-2',
      'book-3',
      'book-1',
    ]);
  });

  it('忽略非进度键和损坏的记录', () => {
    const storage = new MemoryStorage();
    storage.setItem('anime-republic:theme', 'dark');
    storage.setItem(NOVEL_PROGRESS_PREFIX + 'bad', '{bad');
    storage.setItem(
      NOVEL_PROGRESS_PREFIX + 'empty',
      JSON.stringify({ chapterTitle: '缺章节 ID' }),
    );
    saveProgress('good', makeProgress(), storage);
    expect(listProgress(storage).map((item) => item.bookId)).toEqual(['good']);
  });

  it('删除单本书的进度，其他书保留', () => {
    const storage = new MemoryStorage();
    saveProgress('book-1', makeProgress(), storage);
    saveProgress('book-2', makeProgress(), storage);
    removeProgress('book-1', storage);
    expect(readProgress('book-1', storage)).toBeNull();
    expect(readProgress('book-2', storage)).not.toBeNull();
  });

  it('清空阅读记录只删小说进度，不动其他本机数据', () => {
    const storage = new MemoryStorage();
    storage.setItem('anime-republic:theme', 'dark');
    saveProgress('book-1', makeProgress(), storage);
    saveProgress('book-2', makeProgress(), storage);
    clearProgress(storage);
    expect(listProgress(storage)).toEqual([]);
    expect(storage.getItem('anime-republic:theme')).toBe('dark');
  });

  it('缺少章节 ID 的记录按无效处理', () => {
    const storage = new MemoryStorage();
    storage.setItem(
      NOVEL_PROGRESS_PREFIX + 'book-1',
      JSON.stringify({ chapterId: '', index: 3 }),
    );
    expect(readProgress('book-1', storage)).toBeNull();
  });
});
