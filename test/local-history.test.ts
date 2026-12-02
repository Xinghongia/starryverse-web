import { describe, expect, it } from 'vitest';
import {
  clearLocalHistory,
  localRecordToItem,
  mergeCloudHistoryIntoLocal,
  mergePlayHistory,
  readLocalHistory,
  removeLocalHistory,
  saveLocalHistory,
  type LocalHistoryRecord,
} from '../src/lib/history/local-history';
import type { PlayHistoryItem } from '../src/lib/myuko';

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

function makeRecord(overrides: Partial<LocalHistoryRecord> = {}): LocalHistoryRecord {
  return {
    videoId: 'video-1',
    videoName: '测试作品',
    coverUrl: 'https://example.com/a.jpg',
    episodeNum: 1,
    positionMs: 120_000,
    durationMs: 1_440_000,
    playerCode: 'cn',
    updatedAt: 1000,
    ...overrides,
  };
}

describe('本机观看记录', () => {
  it('按作品去重，新的进度覆盖旧的', () => {
    const storage = new MemoryStorage();
    saveLocalHistory(makeRecord({ videoId: 'v1', updatedAt: 1000 }), storage);
    saveLocalHistory(makeRecord({ videoId: 'v2', updatedAt: 2000 }), storage);
    saveLocalHistory(
      makeRecord({ videoId: 'v1', positionMs: 60_000, updatedAt: 3000 }),
      storage,
    );
    const items = readLocalHistory(storage);
    expect(items).toHaveLength(2);
    expect(items[0].videoId).toBe('v1');
    expect(items[0].positionMs).toBe(60_000);
    expect(items[1].videoId).toBe('v2');
  });

  it('最多保留 200 条，新的在前', () => {
    const storage = new MemoryStorage();
    for (let index = 0; index < 205; index += 1) {
      saveLocalHistory(
        makeRecord({ videoId: `v${index}`, updatedAt: index + 1 }),
        storage,
      );
    }
    const items = readLocalHistory(storage);
    expect(items).toHaveLength(200);
    expect(items[0].videoId).toBe('v204');
  });

  it('映射成播放记录结构，看完标记 3', () => {
    const item = localRecordToItem(
      makeRecord({ positionMs: 1_440_000, durationMs: 1_440_000 }),
    );
    expect(item.id).toBe('local:video-1');
    expect(item.playStatus).toBe(3);
    expect(item.playProgress).toBe(1_440_000);
  });

  it('损坏的 JSON 返回空列表', () => {
    const storage = new MemoryStorage();
    storage.setItem('anime-republic:local-history', '{bad');
    expect(readLocalHistory(storage)).toEqual([]);
  });

  it('清空后返回空列表', () => {
    const storage = new MemoryStorage();
    saveLocalHistory(makeRecord(), storage);
    clearLocalHistory(storage);
    expect(readLocalHistory(storage)).toEqual([]);
  });

  it('按作品删除本机记录，其他作品保留', () => {
    const storage = new MemoryStorage();
    saveLocalHistory(makeRecord({ videoId: 'v1' }), storage);
    saveLocalHistory(makeRecord({ videoId: 'v2' }), storage);
    removeLocalHistory('v1', storage);
    const items = readLocalHistory(storage);
    expect(items).toHaveLength(1);
    expect(items[0].videoId).toBe('v2');
  });
});

function makeItem(overrides: Partial<PlayHistoryItem> = {}): PlayHistoryItem {
  return {
    id: 'cloud-1',
    videoId: 'v1',
    videoName: '测试作品',
    coverUrl: '',
    episodeNum: 1,
    playProgress: 60_000,
    totalDuration: 1_440_000,
    lastPlayTime: 1000,
    playStatus: 1,
    updateSchedule: '',
    totalEpisodes: 0,
    currentEpisodes: 0,
    ...overrides,
  };
}

describe('本机与云端历史合并', () => {
  it('保留两边独有记录，并按时间倒序', () => {
    const merged = mergePlayHistory(
      [makeItem({ id: 'local:v1', videoId: 'v1', lastPlayTime: 2000 })],
      [
        makeItem({ id: 'cloud:v2', videoId: 'v2', lastPlayTime: 3000 }),
        makeItem({ id: 'cloud:v3', videoId: 'v3', lastPlayTime: 1000 }),
      ],
    );
    expect(merged.map((item) => item.videoId)).toEqual(['v2', 'v1', 'v3']);
  });

  it('同一作品保留较新的一条', () => {
    const merged = mergePlayHistory(
      [makeItem({ id: 'local:v1', videoId: 'v1', lastPlayTime: 4000, episodeNum: 3 })],
      [makeItem({ id: 'cloud:v1', videoId: 'v1', lastPlayTime: 3000, episodeNum: 2 })],
    );
    expect(merged).toHaveLength(1);
    expect(merged[0]).toMatchObject({ id: 'local:v1', episodeNum: 3 });
  });

  it('时间相同保留进度更大的一条', () => {
    const merged = mergePlayHistory(
      [makeItem({ id: 'local:v1', videoId: 'v1', lastPlayTime: 4000, playProgress: 120_000 })],
      [makeItem({ id: 'cloud:v1', videoId: 'v1', lastPlayTime: 4000, playProgress: 300_000 })],
    );
    expect(merged[0].id).toBe('cloud:v1');
  });

  it('忽略没有作品 ID 的记录', () => {
    const merged = mergePlayHistory(
      [makeItem({ videoId: '' })],
      [makeItem({ videoId: 'v2' })],
    );
    expect(merged.map((item) => item.videoId)).toEqual(['v2']);
  });

  it('首次登录把云端历史并入本机，旧进度不覆盖新进度', () => {
    const storage = new MemoryStorage();
    saveLocalHistory(
      makeRecord({
        videoId: 'v1',
        positionMs: 300_000,
        updatedAt: 5000,
        playerCode: 'cn',
      }),
      storage,
    );
    const changed = mergeCloudHistoryIntoLocal(
      [
        makeItem({
          videoId: 'v1',
          playProgress: 60_000,
          lastPlayTime: 4000,
        }),
        makeItem({
          videoId: 'v2',
          videoName: '云端作品',
          playProgress: 120_000,
          lastPlayTime: 6000,
        }),
      ],
      storage,
    );
    expect(changed).toBe(true);
    const items = readLocalHistory(storage);
    expect(items).toHaveLength(2);
    const v1 = items.find((item) => item.videoId === 'v1');
    expect(v1).toMatchObject({ positionMs: 300_000, playerCode: 'cn' });
    expect(items.some((item) => item.videoId === 'v2')).toBe(true);
  });
});
