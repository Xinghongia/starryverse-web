import { describe, expect, it } from 'vitest';
import {
  AUDIO_PROGRESS_PREFIX,
  clearAudioProgress,
  listAudioProgress,
  readAudioProgress,
  removeAudioProgress,
  replaceAllAudioProgress,
  saveAudioProgress,
  type AudioProgress,
} from '../src/features/audio/progress';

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

function makeProgress(overrides: Partial<AudioProgress> = {}): AudioProgress {
  return {
    bookId: 'book-1',
    title: '测试听书',
    cover: '',
    author: '主播',
    isAudio: true,
    chapterId: 'chapter-2',
    chapterTitle: '第2章',
    index: 1,
    chapterCount: 10,
    position: 123.4,
    duration: 600,
    toneId: '0',
    mode: 'narrator',
    rate: 1.25,
    updatedAt: 1000,
    ...overrides,
  };
}

describe('听书进度', () => {
  it('保存后能读回并列出', () => {
    const storage = new MemoryStorage();
    saveAudioProgress(makeProgress(), storage);
    const progress = readAudioProgress('book-1', storage);
    expect(progress).toMatchObject({
      bookId: 'book-1',
      chapterId: 'chapter-2',
      position: 123.4,
      mode: 'narrator',
      rate: 1.25,
    });
    expect(listAudioProgress(storage)).toHaveLength(1);
    expect(storage.key(0)).toBe(`${AUDIO_PROGRESS_PREFIX}book-1`);
  });

  it('按最近收听排序', () => {
    const storage = new MemoryStorage();
    saveAudioProgress(
      makeProgress({ bookId: 'a', updatedAt: 1000 }),
      storage,
    );
    saveAudioProgress(
      makeProgress({ bookId: 'b', updatedAt: 3000 }),
      storage,
    );
    expect(listAudioProgress(storage).map((item) => item.bookId)).toEqual([
      'b',
      'a',
    ]);
  });

  it('删除和清空只影响听书进度', () => {
    const storage = new MemoryStorage();
    storage.setItem('fanqie:novel-progress:book-1', '{"chapterId":"c1"}');
    saveAudioProgress(makeProgress({ bookId: 'a' }), storage);
    saveAudioProgress(makeProgress({ bookId: 'b' }), storage);
    removeAudioProgress('a', storage);
    expect(readAudioProgress('a', storage)).toBeNull();
    expect(readAudioProgress('b', storage)).not.toBeNull();
    clearAudioProgress(storage);
    expect(listAudioProgress(storage)).toEqual([]);
    expect(storage.getItem('fanqie:novel-progress:book-1')).not.toBeNull();
  });

  it('云端落地时整体替换，只保留听书进度并限制 200 本', () => {
    const storage = new MemoryStorage();
    storage.setItem('fanqie:novel-progress:keep', '{"chapterId":"c1"}');
    saveAudioProgress(makeProgress({ bookId: 'old' }), storage);
    const entries = Array.from({ length: 205 }, (_, index) =>
      makeProgress({
        bookId: `book-${index}`,
        updatedAt: index + 1,
      }),
    );
    replaceAllAudioProgress(entries, storage);
    const items = listAudioProgress(storage);
    expect(items).toHaveLength(200);
    expect(items[0]?.bookId).toBe('book-204');
    expect(items.some((item) => item.bookId === 'old')).toBe(false);
    expect(storage.getItem('fanqie:novel-progress:keep')).not.toBeNull();
  });

  it('损坏的数据返回 null', () => {
    const storage = new MemoryStorage();
    storage.setItem(`${AUDIO_PROGRESS_PREFIX}bad`, '{oops');
    expect(readAudioProgress('bad', storage)).toBeNull();
  });
});
