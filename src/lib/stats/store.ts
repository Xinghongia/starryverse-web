import { statsAddDays, statsDayDiff, statsDayKey, statsToday } from './date';
import {
  STATS_ACTIVE_DAY_SECONDS,
  STATS_DAILY_MODULE_CAP_SECONDS,
  STATS_MODULES,
  STATS_WORK_THRESHOLD_SECONDS,
  type DayBucket,
  type OwnerStats,
  type StatsModule,
  type StatsSummary,
  type StatsTarget,
  type StatsWorkItem,
} from './types';

export interface StatsStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export type StatsOwner = 'guest' | number;

export const STATS_DEVICE_KEY = 'starryverse:stats:device';
export const STATS_GUEST_KEY = 'starryverse:stats:guest';
export const STATS_USER_PREFIX = 'starryverse:stats:user:';
export const STATS_EVENT = 'starryverse:stats-changed';
export const STATS_RETENTION_DAYS = 400;
export const STATS_DAILY_WORKS_LIMIT = 200;

const DEVICE_ID_PATTERN = /^[A-Za-z0-9-]{8,64}$/;

function resolveStorage(storage?: StatsStorage | null): StatsStorage | null {
  if (storage !== undefined) return storage;
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

function safeGet(store: StatsStorage, key: string): string | null {
  try {
    return store.getItem(key);
  } catch {
    return null;
  }
}

function safeSet(store: StatsStorage, key: string, value: string): void {
  try {
    store.setItem(key, value);
  } catch {
    // 配额不足或隐私模式禁用存储时静默降级，不打断播放/阅读。
  }
}

function safeRemove(store: StatsStorage, key: string): void {
  try {
    store.removeItem(key);
  } catch {
    // 同上。
  }
}

export function ownerKey(owner: StatsOwner): string {
  return owner === 'guest' ? STATS_GUEST_KEY : `${STATS_USER_PREFIX}${owner}`;
}

function createDeviceId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
  } catch {
    // 非安全上下文没有 randomUUID，退回随机串。
  }
  return `dev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

export function getDeviceId(storage?: StatsStorage | null): string {
  const store = resolveStorage(storage);
  if (!store) return 'unknown-device';
  const existing = safeGet(store, STATS_DEVICE_KEY);
  if (existing && DEVICE_ID_PATTERN.test(existing)) return existing;
  const next = createDeviceId();
  safeSet(store, STATS_DEVICE_KEY, next);
  return next;
}

export function emptyOwnerStats(deviceId = getDeviceId()): OwnerStats {
  return {
    version: 1,
    deviceId,
    days: {},
    works: {},
    dirtyDays: {},
    updatedAt: 0,
  };
}

export function readOwnerStats(
  owner: StatsOwner,
  storage?: StatsStorage | null,
): OwnerStats {
  const store = resolveStorage(storage);
  const fallback = emptyOwnerStats(getDeviceId(store));
  if (!store) return fallback;
  const raw = safeGet(store, ownerKey(owner));
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw) as Partial<OwnerStats> | null;
    if (!parsed || parsed.version !== 1) return fallback;

    const days: Record<string, DayBucket> = {};
    if (parsed.days && typeof parsed.days === 'object') {
      for (const [day, bucket] of Object.entries(parsed.days)) {
        if (!bucket || typeof bucket !== 'object') continue;
        days[day] = {
          modules: { ...(bucket.modules ?? {}) },
          works: { ...(bucket.works ?? {}) },
          hours: { ...(bucket.hours ?? {}) },
        };
      }
    }

    const works: OwnerStats['works'] = {};
    if (parsed.works && typeof parsed.works === 'object') {
      for (const [key, meta] of Object.entries(parsed.works)) {
        if (!meta || typeof meta !== 'object') continue;
        if (typeof meta.workId !== 'string' || typeof meta.title !== 'string') {
          continue;
        }
        works[key] = {
          module: meta.module,
          workId: meta.workId,
          title: meta.title,
          cover: typeof meta.cover === 'string' ? meta.cover : '',
          lastAt: typeof meta.lastAt === 'number' ? meta.lastAt : 0,
        };
      }
    }

    const dirtyDays: Record<string, number> = {};
    if (parsed.dirtyDays && typeof parsed.dirtyDays === 'object') {
      for (const [day, updatedAt] of Object.entries(parsed.dirtyDays)) {
        if (typeof updatedAt === 'number' && Number.isFinite(updatedAt)) {
          dirtyDays[day] = updatedAt;
        }
      }
    }

    const deviceId =
      typeof parsed.deviceId === 'string' &&
      DEVICE_ID_PATTERN.test(parsed.deviceId)
        ? parsed.deviceId
        : fallback.deviceId;
    // 设备键丢失时复用 owner 桶里的 ID，避免服务端把同一台设备算两遍。
    if (safeGet(store, STATS_DEVICE_KEY) !== deviceId) {
      safeSet(store, STATS_DEVICE_KEY, deviceId);
    }

    return {
      version: 1,
      deviceId,
      days,
      works,
      dirtyDays,
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : 0,
    };
  } catch {
    return fallback;
  }
}

export function emitStatsChanged(owner: StatsOwner): void {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(
      new CustomEvent(STATS_EVENT, { detail: { owner } }),
    );
  } catch {
    // 自定义事件不可用时忽略。
  }
}

export function writeOwnerStats(
  owner: StatsOwner,
  stats: OwnerStats,
  storage?: StatsStorage | null,
): void {
  const store = resolveStorage(storage);
  if (!store) return;
  stats.updatedAt = Date.now();
  try {
    store.setItem(ownerKey(owner), JSON.stringify(stats));
  } catch {
    return;
  }
  emitStatsChanged(owner);
}

function ensureBucket(stats: OwnerStats, day: string): DayBucket {
  let bucket = stats.days[day];
  if (!bucket) {
    bucket = { modules: {}, works: {}, hours: {} };
    stats.days[day] = bucket;
  }
  return bucket;
}

function trimWorks(works: Record<string, number>): void {
  const entries = Object.entries(works);
  if (entries.length <= STATS_DAILY_WORKS_LIMIT) return;
  entries.sort((a, b) => b[1] - a[1]);
  for (const key of Object.keys(works)) delete works[key];
  for (const [key, value] of entries.slice(0, STATS_DAILY_WORKS_LIMIT)) {
    works[key] = value;
  }
}

/**
 * 把一段活动时长写进日桶，返回真正计入的秒数（受 16 小时封顶限制）。
 * 纯函数式修改传入的 stats，便于计时器和测试复用。
 */
export function applyActivityToStats(
  stats: OwnerStats,
  target: StatsTarget,
  seconds: number,
  hour: number,
  day: string,
  now = Date.now(),
): number {
  if (!Number.isFinite(seconds) || seconds <= 0) return 0;
  const bucket = ensureBucket(stats, day);
  const current = bucket.modules[target.module] ?? 0;
  const allowed = Math.max(
    0,
    Math.min(
      Math.round(seconds),
      STATS_DAILY_MODULE_CAP_SECONDS - current,
    ),
  );
  if (allowed <= 0) return 0;

  bucket.modules[target.module] = current + allowed;

  const hours =
    bucket.hours[target.module] ?? Array.from({ length: 24 }, () => 0);
  const slot = Math.min(23, Math.max(0, Math.trunc(hour)));
  hours[slot] = (hours[slot] ?? 0) + allowed;
  bucket.hours[target.module] = hours;

  const works = bucket.works[target.module] ?? {};
  works[target.workId] = (works[target.workId] ?? 0) + allowed;
  bucket.works[target.module] = works;
  trimWorks(works);

  stats.works[`${target.module}:${target.workId}`] = {
    module: target.module,
    workId: target.workId,
    title: target.title,
    cover: target.cover ?? '',
    lastAt: now,
  };
  stats.dirtyDays[day] = now;
  stats.updatedAt = now;
  return allowed;
}

/** 保留最近 400 天，并清掉不再被任何日桶引用的作品元数据。 */
export function pruneOwnerStats(stats: OwnerStats, now = Date.now()): void {
  const cutoff = statsAddDays(
    statsDayKey(new Date(now)),
    -(STATS_RETENTION_DAYS - 1),
  );
  const referenced = new Set<string>();
  for (const [day, bucket] of Object.entries(stats.days)) {
    if (day < cutoff) {
      delete stats.days[day];
      continue;
    }
    const total = Object.values(bucket.modules).reduce(
      (sum, value) => sum + (value ?? 0),
      0,
    );
    if (total <= 0 && Object.keys(bucket.works).length === 0) {
      delete stats.days[day];
      continue;
    }
    for (const module of STATS_MODULES) {
      const record = bucket.works[module];
      if (!record) continue;
      for (const workId of Object.keys(record)) {
        referenced.add(`${module}:${workId}`);
      }
    }
  }
  for (const key of Object.keys(stats.works)) {
    if (!referenced.has(key)) delete stats.works[key];
  }
  for (const day of Object.keys(stats.dirtyDays)) {
    if (day < cutoff) delete stats.dirtyDays[day];
  }
}

/**
 * 把游客桶并入账号桶。只做一次：合并后删除游客键。
 * 返回合并进账号的秒数，用于提示。
 */
export function mergeGuestIntoUser(
  userId: number,
  storage?: StatsStorage | null,
): number {
  const store = resolveStorage(storage);
  if (!store) return 0;
  if (!safeGet(store, STATS_GUEST_KEY)) return 0;

  const guest = readOwnerStats('guest', store);
  if (Object.keys(guest.days).length === 0) {
    safeRemove(store, STATS_GUEST_KEY);
    return 0;
  }

  const user = readOwnerStats(userId, store);
  const now = Date.now();
  let mergedSeconds = 0;

  for (const [day, guestBucket] of Object.entries(guest.days)) {
    const bucket =
      user.days[day] ?? ({ modules: {}, works: {}, hours: {} } as DayBucket);
    user.days[day] = bucket;

    for (const module of STATS_MODULES) {
      const seconds = guestBucket.modules[module] ?? 0;
      if (seconds > 0) {
        bucket.modules[module] = (bucket.modules[module] ?? 0) + seconds;
        mergedSeconds += seconds;
      }

      const guestWorks = guestBucket.works[module];
      if (guestWorks) {
        const works = bucket.works[module] ?? {};
        for (const [workId, value] of Object.entries(guestWorks)) {
          works[workId] = (works[workId] ?? 0) + value;
        }
        bucket.works[module] = works;
        trimWorks(works);
      }

      const guestHours = guestBucket.hours[module];
      if (guestHours) {
        const hours =
          bucket.hours[module] ?? Array.from({ length: 24 }, () => 0);
        for (let index = 0; index < 24; index += 1) {
          hours[index] = (hours[index] ?? 0) + (guestHours[index] ?? 0);
        }
        bucket.hours[module] = hours;
      }
    }
    user.dirtyDays[day] = now;
  }

  for (const [key, meta] of Object.entries(guest.works)) {
    if (!user.works[key]) user.works[key] = meta;
  }

  user.updatedAt = now;
  pruneOwnerStats(user, now);
  writeOwnerStats(userId, user, store);
  safeRemove(store, STATS_GUEST_KEY);
  emitStatsChanged('guest');
  return mergedSeconds;
}

export interface DirtyDay {
  day: string;
  updatedAt: number;
}

export function getDirtyDays(
  owner: StatsOwner,
  limit = 31,
  storage?: StatsStorage | null,
): DirtyDay[] {
  const stats = readOwnerStats(owner, storage);
  return Object.entries(stats.dirtyDays)
    .filter(([day]) => Boolean(stats.days[day]))
    .map(([day, updatedAt]) => ({ day, updatedAt }))
    .sort((a, b) => a.day.localeCompare(b.day))
    .slice(0, limit);
}

/** 只清理请求期间没有再次被修改的日期，避免丢掉推送过程中新增的秒数。 */
export function clearDirtyDays(
  owner: StatsOwner,
  snapshots: Record<string, number>,
  storage?: StatsStorage | null,
): void {
  const store = resolveStorage(storage);
  if (!store) return;
  const stats = readOwnerStats(owner, store);
  let changed = false;
  for (const [day, updatedAt] of Object.entries(snapshots)) {
    if (stats.dirtyDays[day] === updatedAt) {
      delete stats.dirtyDays[day];
      changed = true;
    }
  }
  if (changed) writeOwnerStats(owner, stats, store);
}

export function computeStreaks(
  stats: OwnerStats,
  today: string,
): { current: number; longest: number } {
  const activeDays = Object.entries(stats.days)
    .filter(([, bucket]) => {
      let total = 0;
      for (const module of STATS_MODULES) {
        total += bucket.modules[module] ?? 0;
      }
      return total >= STATS_ACTIVE_DAY_SECONDS;
    })
    .map(([day]) => day)
    .sort();

  let longest = 0;
  let run = 0;
  let previous = '';
  for (const day of activeDays) {
    run = previous && statsAddDays(previous, 1) === day ? run + 1 : 1;
    if (run > longest) longest = run;
    previous = day;
  }

  const set = new Set(activeDays);
  let cursor = set.has(today) ? today : statsAddDays(today, -1);
  let current = 0;
  while (set.has(cursor)) {
    current += 1;
    cursor = statsAddDays(cursor, -1);
  }
  return { current, longest };
}

function rangeModuleTotals(
  stats: OwnerStats,
  from: string,
  to: string,
): Partial<Record<StatsModule, number>> {
  const totals: Partial<Record<StatsModule, number>> = {};
  const span = Math.max(0, statsDayDiff(from, to));
  for (let index = 0; index <= span; index += 1) {
    const bucket = stats.days[statsAddDays(from, index)];
    if (!bucket) continue;
    for (const module of STATS_MODULES) {
      const seconds = bucket.modules[module] ?? 0;
      if (seconds > 0) totals[module] = (totals[module] ?? 0) + seconds;
    }
  }
  return totals;
}

function previousRange(from: string, to: string): { from: string; to: string } {
  const span = Math.max(0, statsDayDiff(from, to));
  const previousTo = statsAddDays(from, -1);
  return { from: statsAddDays(previousTo, -span), to: previousTo };
}

export function summarizeStats(
  stats: OwnerStats,
  from: string,
  to: string,
): StatsSummary {
  const safeFrom = from <= to ? from : to;
  const safeTo = from <= to ? to : from;

  const daily: StatsSummary['daily'] = [];
  const moduleSeconds = new Map<StatsModule, number>();
  const workTotals = new Map<
    string,
    { module: StatsModule; workId: string; seconds: number }
  >();
  const hours = Array.from({ length: 24 }, () => 0);
  const moduleHours: Partial<Record<StatsModule, number[]>> = {};
  let totalSeconds = 0;

  const span = Math.max(0, statsDayDiff(safeFrom, safeTo));
  for (let index = 0; index <= span; index += 1) {
    const day = statsAddDays(safeFrom, index);
    const bucket = stats.days[day];
    const point: StatsSummary['daily'][number] = {
      day,
      seconds: 0,
      modules: {},
    };
    if (bucket) {
      for (const module of STATS_MODULES) {
        const seconds = bucket.modules[module] ?? 0;
        if (seconds > 0) {
          point.modules[module] = seconds;
          point.seconds += seconds;
          totalSeconds += seconds;
          moduleSeconds.set(module, (moduleSeconds.get(module) ?? 0) + seconds);
        }
        const record = bucket.works[module];
        if (record) {
          for (const [workId, value] of Object.entries(record)) {
            const key = `${module}:${workId}`;
            const current = workTotals.get(key);
            if (current) current.seconds += value;
            else workTotals.set(key, { module, workId, seconds: value });
          }
        }
        const hourBuckets = bucket.hours[module];
        if (hourBuckets) {
          const moduleTotals =
            moduleHours[module] ?? Array.from({ length: 24 }, () => 0);
          for (let hour = 0; hour < 24; hour += 1) {
            const value = hourBuckets[hour] ?? 0;
            moduleTotals[hour] += value;
            hours[hour] += value;
          }
          moduleHours[module] = moduleTotals;
        }
      }
    }
    daily.push(point);
  }

  const works: StatsWorkItem[] = [...workTotals.values()]
    .filter((item) => item.seconds >= STATS_WORK_THRESHOLD_SECONDS)
    .map((item) => {
      const meta = stats.works[`${item.module}:${item.workId}`];
      return {
        module: item.module,
        workId: item.workId,
        title: meta?.title ?? item.workId,
        cover: meta?.cover ?? '',
        seconds: item.seconds,
        lastAt: meta?.lastAt ?? 0,
      };
    })
    .sort((a, b) => b.seconds - a.seconds)
    .slice(0, 100);

  const workCount = [...workTotals.values()].filter(
    (item) => item.seconds >= STATS_WORK_THRESHOLD_SECONDS,
  ).length;

  const modules = STATS_MODULES.map((module) => {
    let worksCount = 0;
    for (const item of workTotals.values()) {
      if (
        item.module === module &&
        item.seconds >= STATS_WORK_THRESHOLD_SECONDS
      ) {
        worksCount += 1;
      }
    }
    return {
      module,
      seconds: moduleSeconds.get(module) ?? 0,
      works: worksCount,
    };
  }).filter((item) => item.seconds > 0);

  const activeDays = daily.filter(
    (point) => point.seconds >= STATS_ACTIVE_DAY_SECONDS,
  ).length;
  const streaks = computeStreaks(stats, statsToday());
  const previous = previousRange(safeFrom, safeTo);
  const previousModules = rangeModuleTotals(
    stats,
    previous.from,
    previous.to,
  );
  const previousTotalSeconds = Object.values(previousModules).reduce(
    (sum, value) => sum + (value ?? 0),
    0,
  );

  return {
    from: safeFrom,
    to: safeTo,
    totalSeconds,
    previousTotalSeconds,
    previousModules,
    activeDays,
    currentStreak: streaks.current,
    longestStreak: streaks.longest,
    workCount,
    modules,
    daily,
    hours,
    moduleHours,
    works,
  };
}

export function summarizeLocal(
  owner: StatsOwner,
  from: string,
  to: string,
  storage?: StatsStorage | null,
): StatsSummary {
  return summarizeStats(readOwnerStats(owner, storage), from, to);
}
