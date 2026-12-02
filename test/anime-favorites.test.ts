import { describe, expect, it } from 'vitest';
import {
  addAnimeFavorite,
  isAnimeFavorite,
  readAnimeFavorites,
  removeAnimeFavorite,
  replaceAnimeFavorites,
  type AnimeFavorite,
} from '../src/lib/favorites/anime-favorites';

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

function makeFavorite(
  overrides: Partial<AnimeFavorite> = {},
): AnimeFavorite {
  return {
    videoId: 'video-1',
    videoName: '测试动画',
    coverUrl: '',
    createdAt: 1000,
    updatedAt: 1000,
    ...overrides,
  };
}

describe('动漫收藏本机云端副本', () => {
  it('加入、去重和移除', () => {
    const storage = new MemoryStorage();
    addAnimeFavorite(makeFavorite(), storage);
    addAnimeFavorite(
      makeFavorite({ videoName: '改过的名字', updatedAt: 2000 }),
      storage,
    );
    expect(readAnimeFavorites(storage)).toHaveLength(1);
    expect(readAnimeFavorites(storage)[0]?.videoName).toBe('改过的名字');
    expect(isAnimeFavorite('video-1', storage)).toBe(true);
    removeAnimeFavorite('video-1', storage);
    expect(isAnimeFavorite('video-1', storage)).toBe(false);
  });

  it('整体替换会排序、去重并忽略损坏记录', () => {
    const storage = new MemoryStorage();
    storage.setItem('anime-republic:anime-favorites', '{bad');
    expect(readAnimeFavorites(storage)).toEqual([]);
    replaceAnimeFavorites(
      [
        makeFavorite({ videoId: 'a', updatedAt: 10 }),
        makeFavorite({ videoId: 'b', updatedAt: 30 }),
        makeFavorite({ videoId: 'a', videoName: '重复', updatedAt: 20 }),
        makeFavorite({ videoId: '', videoName: '缺 ID' }),
      ],
      storage,
    );
    expect(readAnimeFavorites(storage).map((item) => item.videoId)).toEqual([
      'b',
      'a',
    ]);
  });
});
