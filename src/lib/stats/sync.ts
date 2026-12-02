import { siteFetch } from '../site/api';
import { statsToday } from './date';
import {
  clearDirtyDays,
  getDirtyDays,
  readOwnerStats,
  type StatsStorage,
} from './store';
import {
  STATS_MODULES,
  type OwnerStats,
  type StatsSummary,
} from './types';

/** 服务端 body 上限 256KB，这里留出余量。 */
const MAX_PUSH_BYTES = 180 * 1024;
/** 浏览器 keepalive 请求的常见上限约 64KB，超过就退回普通 fetch。 */
const MAX_KEEPALIVE_BYTES = 60 * 1024;
/** 一次调用最多发几批；没推完的留到 60 秒后的下一轮。 */
const MAX_BATCHES_PER_CALL = 20;
const MAX_DIRTY_DAYS = 400;

interface PushDayPayload {
  day: string;
  modules: { module: string; seconds: number; hours: number[] }[];
  works: {
    module: string;
    workId: string;
    seconds: number;
    title: string;
    cover: string;
  }[];
}

function normalizeHours(value: number[] | undefined): number[] {
  return Array.from({ length: 24 }, (_, index) => {
    const seconds = value?.[index] ?? 0;
    return Number.isFinite(seconds) && seconds > 0
      ? Math.min(3600, Math.round(seconds))
      : 0;
  });
}

function buildDay(stats: OwnerStats, day: string): PushDayPayload | null {
  const bucket = stats.days[day];
  if (!bucket) return null;

  const modules: PushDayPayload['modules'] = [];
  for (const module of STATS_MODULES) {
    const seconds = bucket.modules[module] ?? 0;
    if (seconds <= 0) continue;
    modules.push({
      module,
      seconds: Math.round(seconds),
      hours: normalizeHours(bucket.hours[module]),
    });
  }

  const works: PushDayPayload['works'] = [];
  for (const module of STATS_MODULES) {
    const record = bucket.works[module];
    if (!record) continue;
    for (const [workId, seconds] of Object.entries(record)) {
      if (seconds <= 0) continue;
      const meta = stats.works[`${module}:${workId}`];
      works.push({
        module,
        workId,
        seconds: Math.round(seconds),
        title: (meta?.title ?? '').slice(0, 120),
        cover: (meta?.cover ?? '').slice(0, 500),
      });
    }
  }

  if (modules.length === 0 && works.length === 0) return null;
  return { day, modules, works };
}

/**
 * 只推 dirtyDays；服务端按设备日桶取 MAX，重复推送不会重复累加。
 * 按序列化体积分批，避免某天作品/封面很多时超过服务端 256KB 上限。
 */
export async function pushStats(
  userId: number,
  options: { keepalive?: boolean } = {},
  storage?: StatsStorage | null,
): Promise<number> {
  let pushed = 0;
  for (let batch = 0; batch < MAX_BATCHES_PER_CALL; batch += 1) {
    const dirty = getDirtyDays(userId, MAX_DIRTY_DAYS, storage);
    if (dirty.length === 0) break;

    const stats = readOwnerStats(userId, storage);
    const entries = dirty.flatMap(({ day, updatedAt }) => {
      const payload = buildDay(stats, day);
      return payload ? [{ day, updatedAt, payload }] : [];
    });
    const snapshots: Record<string, number> = {};
    for (const item of dirty) snapshots[item.day] = item.updatedAt;

    if (entries.length === 0) {
      clearDirtyDays(userId, snapshots, storage);
      continue;
    }

    const days: PushDayPayload[] = [];
    const batchSnapshots: Record<string, number> = {};
    let size = 64;
    for (const entry of entries) {
      const daySize = JSON.stringify(entry.payload).length + 1;
      if (days.length > 0 && size + daySize > MAX_PUSH_BYTES) break;
      days.push(entry.payload);
      batchSnapshots[entry.day] = entry.updatedAt;
      size += daySize;
    }

    const body = { deviceId: stats.deviceId, days };
    const serializedSize = JSON.stringify(body).length;
    const result = await siteFetch<{ updated?: number }>('/stats/push', {
      method: 'POST',
      body,
      keepalive:
        options.keepalive === true &&
        serializedSize <= MAX_KEEPALIVE_BYTES,
    });
    clearDirtyDays(userId, batchSnapshots, storage);
    pushed +=
      typeof result.updated === 'number' ? result.updated : days.length;
  }
  return pushed;
}

export async function fetchStatsSummary(
  from: string,
  to: string,
): Promise<StatsSummary> {
  const today = statsToday();
  return siteFetch<StatsSummary>(
    `/stats/summary?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}&today=${encodeURIComponent(today)}`,
  );
}
