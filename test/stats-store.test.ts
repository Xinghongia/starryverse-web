import { describe, expect, it } from 'vitest';
import { statsAddDays, statsToday } from '../src/lib/stats/date';
import {
  STATS_DEVICE_KEY,
  STATS_GUEST_KEY,
  applyActivityToStats,
  clearDirtyDays,
  emptyOwnerStats,
  getDeviceId,
  getDirtyDays,
  mergeGuestIntoUser,
  pruneOwnerStats,
  readOwnerStats,
  summarizeStats,
  writeOwnerStats,
} from '../src/lib/stats/store';
import type { StatsTarget } from '../src/lib/stats/types';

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

const ANIME: StatsTarget = {
  module: 'anime',
  workId: 'a1',
  title: '测试作品',
  cover: 'https://example.com/a.jpg',
};

describe('统计本机存储', () => {
  it('累加模块、作品和时段，并写入 dirtyDays', () => {
    const stats = emptyOwnerStats('device-1234');
    const added = applyActivityToStats(
      stats,
      ANIME,
      120,
      9,
      '2026-12-02',
      1000,
    );
    applyActivityToStats(stats, ANIME, 60, 10, '2026-12-02', 2000);

    expect(added).toBe(120);
    expect(stats.days['2026-12-02'].modules.anime).toBe(180);
    expect(stats.days['2026-12-02'].works.anime?.a1).toBe(180);
    expect(stats.days['2026-12-02'].hours.anime?.[9]).toBe(120);
    expect(stats.days['2026-12-02'].hours.anime?.[10]).toBe(60);
    expect(stats.works['anime:a1'].title).toBe('测试作品');
    expect(stats.dirtyDays['2026-12-02']).toBe(2000);
  });

  it('每模块每天封顶 16 小时', () => {
    const stats = emptyOwnerStats('device-1234');
    const first = applyActivityToStats(
      stats,
      ANIME,
      16 * 3600,
      0,
      '2026-12-02',
    );
    const second = applyActivityToStats(
      stats,
      ANIME,
      600,
      0,
      '2026-12-02',
    );

    expect(first).toBe(57_600);
    expect(second).toBe(0);
    expect(stats.days['2026-12-02'].modules.anime).toBe(57_600);
  });

  it('每天每模块最多保留 200 部作品', () => {
    const stats = emptyOwnerStats('device-1234');
    const works: Record<string, number> = {};
    for (let index = 0; index < 205; index += 1) {
      works[`w${index}`] = index + 1;
    }
    stats.days['2026-12-02'] = {
      modules: { anime: 0 },
      works: { anime: works },
      hours: {},
    };

    applyActivityToStats(
      stats,
      { module: 'anime', workId: 'w-extra', title: '新作品' },
      1,
      0,
      '2026-12-02',
    );

    expect(
      Object.keys(stats.days['2026-12-02'].works.anime ?? {}),
    ).toHaveLength(200);
  });

  it('保留最近 400 天，并清理无人引用的作品元数据', () => {
    const stats = emptyOwnerStats('device-1234');
    const oldDay = statsAddDays(statsToday(), -401);
    const keptDay = statsAddDays(statsToday(), -399);
    applyActivityToStats(stats, ANIME, 60, 0, oldDay);
    applyActivityToStats(
      stats,
      { module: 'novel', workId: 'n1', title: '小说' },
      60,
      0,
      keptDay,
    );

    pruneOwnerStats(stats);

    expect(stats.days[oldDay]).toBeUndefined();
    expect(stats.days[keptDay]).toBeDefined();
    expect(stats.works['anime:a1']).toBeUndefined();
    expect(stats.works['novel:n1']).toBeDefined();
  });

  it('游客桶合并进账号只发生一次', () => {
    const storage = new MemoryStorage();
    const guest = emptyOwnerStats('device-12345678');
    applyActivityToStats(guest, ANIME, 600, 12, '2026-12-02');
    writeOwnerStats('guest', guest, storage);

    const user = emptyOwnerStats('device-12345678');
    applyActivityToStats(user, ANIME, 300, 12, '2026-12-02');
    writeOwnerStats(7, user, storage);

    expect(mergeGuestIntoUser(7, storage)).toBe(600);
    const merged = readOwnerStats(7, storage);
    expect(merged.days['2026-12-02'].modules.anime).toBe(900);
    expect(merged.days['2026-12-02'].works.anime?.a1).toBe(900);
    expect(merged.dirtyDays['2026-12-02']).toBeGreaterThan(0);
    expect(storage.getItem(STATS_GUEST_KEY)).toBeNull();
    expect(mergeGuestIntoUser(7, storage)).toBe(0);
  });

  it('dirtyDays 推送期间有新写入时不会被误清', () => {
    const storage = new MemoryStorage();
    const stats = emptyOwnerStats('device-12345678');
    applyActivityToStats(stats, ANIME, 60, 9, '2026-12-02', 1000);
    writeOwnerStats(7, stats, storage);

    const [dirty] = getDirtyDays(7, 31, storage);
    const snapshots = { [dirty.day]: dirty.updatedAt };

    const current = readOwnerStats(7, storage);
    applyActivityToStats(current, ANIME, 60, 9, '2026-12-02', 2000);
    writeOwnerStats(7, current, storage);

    clearDirtyDays(7, snapshots, storage);
    expect(getDirtyDays(7, 31, storage)).toHaveLength(1);

    const latest = readOwnerStats(7, storage);
    clearDirtyDays(
      7,
      { '2026-12-02': latest.dirtyDays['2026-12-02'] },
      storage,
    );
    expect(getDirtyDays(7, 31, storage)).toHaveLength(0);
  });

  it('设备键丢失时复用 owner 桶里的 deviceId', () => {
    const storage = new MemoryStorage();
    const stats = emptyOwnerStats('device-abcdefgh');
    stats.days['2026-12-02'] = {
      modules: { anime: 60 },
      works: {},
      hours: {},
    };
    writeOwnerStats(7, stats, storage);
    expect(storage.getItem(STATS_DEVICE_KEY)).toBeNull();

    const restored = readOwnerStats(7, storage);
    expect(restored.deviceId).toBe('device-abcdefgh');
    expect(getDeviceId(storage)).toBe('device-abcdefgh');
  });

  it('汇总活跃天数、连续天数和作品阈值', () => {
    const today = statsToday();
    const yesterday = statsAddDays(today, -1);
    const stats = emptyOwnerStats('device-1234');
    applyActivityToStats(stats, ANIME, 360, 9, today);
    applyActivityToStats(stats, ANIME, 60, 10, today);
    applyActivityToStats(
      stats,
      { module: 'novel', workId: 'n1', title: '小说' },
      100,
      11,
      yesterday,
    );

    const summary = summarizeStats(
      stats,
      statsAddDays(today, -6),
      today,
    );

    expect(summary.totalSeconds).toBe(520);
    expect(summary.activeDays).toBe(2);
    expect(summary.currentStreak).toBe(2);
    expect(summary.longestStreak).toBe(2);
    expect(summary.workCount).toBe(1);
    expect(summary.works[0].workId).toBe('a1');
    expect(summary.works[0].title).toBe('测试作品');
    expect(summary.hours[9]).toBe(360);
    expect(summary.hours[10]).toBe(60);
    expect(summary.moduleHours.anime?.[9]).toBe(360);
    expect(summary.moduleHours.anime?.[10]).toBe(60);
    expect(summary.moduleHours.novel?.[11]).toBe(100);
    expect(summary.daily).toHaveLength(7);
  });

  it('计算上一周期的总时长', () => {
    const stats = emptyOwnerStats('device-1234');
    applyActivityToStats(stats, ANIME, 600, 12, '2026-12-01');
    applyActivityToStats(stats, ANIME, 300, 12, '2026-11-20');

    const summary = summarizeStats(stats, '2026-11-25', '2026-12-01');

    expect(summary.totalSeconds).toBe(600);
    expect(summary.previousTotalSeconds).toBe(300);
    expect(summary.previousModules.anime).toBe(300);
  });
});
