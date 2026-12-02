import { describe, expect, it } from 'vitest';
import {
  LIGHTNOVEL_PROGRESS_PREFIX,
  clearLightNovelProgress,
  listLightNovelProgress,
  readLightNovelProgress,
  removeLightNovelProgress,
  replaceAllLightNovelProgress,
  saveLightNovelProgress,
} from '../src/features/lightnovel/progress';

class MemoryStorage {
  private map = new Map<string, string>();

  get length() {
    return this.map.size;
  }

  key(index: number) {
    return [...this.map.keys()][index] ?? null;
  }

  getItem(key: string) {
    return this.map.get(key) ?? null;
  }

  setItem(key: string, value: string) {
    this.map.set(key, value);
  }

  removeItem(key: string) {
    this.map.delete(key);
  }
}

function progress(chapterId: number, updatedAt: number) {
  return {
    chapterId,
    chapterTitle: `第 ${chapterId} 章`,
    index: chapterId - 1,
    fraction: 0.4,
    bookTitle: '测试轻小说',
    cover: 'https://example.com/cover.jpg',
    author: '作者',
    updatedAt,
  };
}

describe('轻小说阅读进度', () => {
  it('保存、读取、列出和删除', () => {
    const storage = new MemoryStorage();
    saveLightNovelProgress(100, progress(1, 1000), storage);
    saveLightNovelProgress(200, progress(2, 2000), storage);
    expect(readLightNovelProgress(100, storage)).toMatchObject({
      chapterId: 1,
      fraction: 0.4,
    });
    const list = listLightNovelProgress(storage);
    expect(list.map((item) => item.aid)).toEqual([200, 100]);
    removeLightNovelProgress(100, storage);
    expect(readLightNovelProgress(100, storage)).toBeNull();
    expect(listLightNovelProgress(storage)).toHaveLength(1);
  });

  it('坏数据和越界 fraction 会归一化', () => {
    const storage = new MemoryStorage();
    storage.setItem(
      `${LIGHTNOVEL_PROGRESS_PREFIX}1`,
      JSON.stringify({ chapterId: 2, fraction: 3 }),
    );
    expect(readLightNovelProgress(1, storage)?.fraction).toBe(1);
    storage.setItem(
      `${LIGHTNOVEL_PROGRESS_PREFIX}2`,
      JSON.stringify({ chapterId: 0, fraction: 0.5 }),
    );
    expect(readLightNovelProgress(2, storage)).toBeNull();
  });

  it('云端落地会整体替换并保留最近 200 本', () => {
    const storage = new MemoryStorage();
    const entries = Array.from({ length: 205 }, (_, index) => ({
      aid: index + 1,
      ...progress(index + 1, index + 1),
    }));
    replaceAllLightNovelProgress(entries, storage);
    const list = listLightNovelProgress(storage);
    expect(list).toHaveLength(200);
    expect(list[0].aid).toBe(205);
  });

  it('清空只删除轻小说进度', () => {
    const storage = new MemoryStorage();
    saveLightNovelProgress(1, progress(1, 1), storage);
    storage.setItem('fanqie:novel-progress:1', '{"chapterId":"1"}');
    clearLightNovelProgress(storage);
    expect(listLightNovelProgress(storage)).toHaveLength(0);
    expect(storage.getItem('fanqie:novel-progress:1')).not.toBeNull();
  });
});
