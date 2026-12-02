import type { DatabaseSync } from 'node:sqlite';
import { withTransaction } from '../database.js';

export const STATS_MODULES = [
  'anime',
  'drama',
  'novel',
  'lightnovel',
  'audio',
  'manga',
  'gallery',
] as const;

export type StatsModule = (typeof STATS_MODULES)[number];

const MODULE_SET = new Set<string>(STATS_MODULES);
const ACTIVE_DAY_SECONDS = 60;
const WORK_THRESHOLD_SECONDS = 300;
const MAX_RANGE_DAYS = 400;

export function isStatsModule(value: unknown): value is StatsModule {
  return typeof value === 'string' && MODULE_SET.has(value);
}

const pad = (value: number): string => String(value).padStart(2, '0');

export function formatStatsDay(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function statsToday(): string {
  return formatStatsDay(new Date());
}

function dayToUtc(day: string): number {
  const [year, month, date] = day.split('-').map((part) => Number(part));
  return Date.UTC(year, month - 1, date);
}

export function addStatsDays(day: string, delta: number): string {
  const date = new Date(dayToUtc(day) + delta * 86_400_000);
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(
    date.getUTCDate(),
  )}`;
}

export function diffStatsDays(from: string, to: string): number {
  return Math.round((dayToUtc(to) - dayToUtc(from)) / 86_400_000);
}

export function isStatsDay(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const [year, month, date] = value.split('-').map((part) => Number(part));
  const check = new Date(Date.UTC(year, month - 1, date));
  return (
    check.getUTCFullYear() === year &&
    check.getUTCMonth() === month - 1 &&
    check.getUTCDate() === date
  );
}

/** 把 from/to 收进合法范围；缺省时取近 30 天。 */
export function normalizeStatsRange(
  fromValue: string | null,
  toValue: string | null,
): { from: string; to: string } {
  const today = statsToday();
  const to = isStatsDay(toValue) ? toValue : today;
  const from = isStatsDay(fromValue) ? fromValue : addStatsDays(to, -29);
  const orderedFrom = from <= to ? from : to;
  const orderedTo = from <= to ? to : from;
  const span = diffStatsDays(orderedFrom, orderedTo);
  if (span <= MAX_RANGE_DAYS - 1) {
    return { from: orderedFrom, to: orderedTo };
  }
  return { from: addStatsDays(orderedTo, -(MAX_RANGE_DAYS - 1)), to: orderedTo };
}

function enumerateDays(from: string, to: string): string[] {
  const span = Math.max(0, diffStatsDays(from, to));
  return Array.from({ length: span + 1 }, (_, index) =>
    addStatsDays(from, index),
  );
}

export interface StatsPushDayModule {
  module: StatsModule;
  seconds: number;
  hours: number[];
}

export interface StatsPushDayWork {
  module: StatsModule;
  workId: string;
  seconds: number;
  title: string;
  cover: string;
}

export interface StatsPushDay {
  day: string;
  modules: StatsPushDayModule[];
  works: StatsPushDayWork[];
}

export interface StatsPushPayload {
  deviceId: string;
  days: StatsPushDay[];
}

export interface StatsSummaryPayload {
  from: string;
  to: string;
  totalSeconds: number;
  previousTotalSeconds: number;
  previousModules: Partial<Record<StatsModule, number>>;
  activeDays: number;
  currentStreak: number;
  longestStreak: number;
  workCount: number;
  modules: { module: StatsModule; seconds: number; works: number }[];
  daily: {
    day: string;
    seconds: number;
    modules: Partial<Record<StatsModule, number>>;
  }[];
  hours: number[];
  moduleHours: Partial<Record<StatsModule, number[]>>;
  works: {
    module: StatsModule;
    workId: string;
    title: string;
    cover: string;
    seconds: number;
    lastAt: number;
  }[];
}

export interface AdminStatsPayload {
  from: string;
  to: string;
  activeUsers: number;
  totalSeconds: number;
  previousTotalSeconds: number;
  previousActiveUsers: number;
  avgSecondsPerUser: number;
  todayActiveUsers: number;
  activeWorks: number;
  avgActiveDays: number;
  daily: { day: string; seconds: number; users: number }[];
  modules: { module: StatsModule; seconds: number }[];
  topWorks: {
    module: StatsModule;
    workId: string;
    title: string;
    cover: string;
    seconds: number;
    users: number;
  }[];
  topUsers: {
    userId: number;
    username: string;
    nickname: string;
    avatarUrl: string;
    seconds: number;
    activeDays: number;
    lastDay: string;
  }[];
}

function computeStreaks(
  activeDays: string[],
  today: string,
): { current: number; longest: number } {
  let longest = 0;
  let run = 0;
  let previous = '';
  for (const day of activeDays) {
    run = previous && addStatsDays(previous, 1) === day ? run + 1 : 1;
    if (run > longest) longest = run;
    previous = day;
  }
  const set = new Set(activeDays);
  let cursor = set.has(today) ? today : addStatsDays(today, -1);
  let current = 0;
  while (set.has(cursor)) {
    current += 1;
    cursor = addStatsDays(cursor, -1);
  }
  return { current, longest };
}

/**
 * 每台设备上传自己当天累计的绝对值。
 * 服务端按 (user, device, day, module) 取 MAX，重复推送天然幂等。
 */
export function pushStats(
  db: DatabaseSync,
  userId: number,
  payload: StatsPushPayload,
): number {
  const now = Date.now();
  const daily = db.prepare(`
    INSERT INTO user_stats_daily
      (user_id, device_id, day, module, seconds, hours_json, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_id, device_id, day, module) DO UPDATE SET
      hours_json = CASE
        WHEN excluded.seconds > seconds THEN excluded.hours_json
        ELSE hours_json
      END,
      seconds = MAX(seconds, excluded.seconds),
      updated_at = excluded.updated_at
  `);
  const works = db.prepare(`
    INSERT INTO user_stats_works
      (user_id, device_id, day, module, work_id, seconds, title, cover, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_id, device_id, day, module, work_id) DO UPDATE SET
      title = CASE
        WHEN excluded.seconds > seconds THEN excluded.title
        ELSE title
      END,
      cover = CASE
        WHEN excluded.seconds > seconds THEN excluded.cover
        ELSE cover
      END,
      seconds = MAX(seconds, excluded.seconds),
      updated_at = excluded.updated_at
  `);

  let updated = 0;
  withTransaction(db, () => {
    for (const day of payload.days) {
      for (const item of day.modules) {
        daily.run(
          userId,
          payload.deviceId,
          day.day,
          item.module,
          item.seconds,
          JSON.stringify(item.hours),
          now,
        );
        updated += 1;
      }
      for (const item of day.works) {
        works.run(
          userId,
          payload.deviceId,
          day.day,
          item.module,
          item.workId,
          item.seconds,
          item.title,
          item.cover,
          now,
        );
        updated += 1;
      }
    }
  });
  return updated;
}

export function getUserStats(
  db: DatabaseSync,
  userId: number,
  from: string,
  to: string,
  today = statsToday(),
): StatsSummaryPayload {
  const dailyRows = db
    .prepare(
      `SELECT day, module, SUM(seconds) AS seconds
         FROM user_stats_daily
        WHERE user_id = ? AND day >= ? AND day <= ?
        GROUP BY day, module`,
    )
    .all(userId, from, to) as {
    day: string;
    module: string;
    seconds: number;
  }[];

  const dailyMap = new Map<
    string,
    Partial<Record<StatsModule, number>>
  >();
  const moduleTotals = new Map<StatsModule, number>();
  let totalSeconds = 0;
  for (const row of dailyRows) {
    if (!isStatsModule(row.module)) continue;
    const seconds = Number(row.seconds) || 0;
    if (seconds <= 0) continue;
    const modules = dailyMap.get(row.day) ?? {};
    modules[row.module] = (modules[row.module] ?? 0) + seconds;
    dailyMap.set(row.day, modules);
    moduleTotals.set(
      row.module,
      (moduleTotals.get(row.module) ?? 0) + seconds,
    );
    totalSeconds += seconds;
  }

  const daily = enumerateDays(from, to).map((day) => {
    const modules = dailyMap.get(day) ?? {};
    const seconds = Object.values(modules).reduce(
      (sum, value) => sum + (value ?? 0),
      0,
    );
    return { day, seconds, modules };
  });

  const hourRows = db
    .prepare(
      `SELECT module, hours_json
         FROM user_stats_daily
        WHERE user_id = ? AND day >= ? AND day <= ?`,
    )
    .all(userId, from, to) as { module: string; hours_json: string }[];
  const hours = Array.from({ length: 24 }, () => 0);
  const moduleHours: Partial<Record<StatsModule, number[]>> = {};
  for (const row of hourRows) {
    if (!isStatsModule(row.module)) continue;
    try {
      const values = JSON.parse(row.hours_json) as unknown;
      if (!Array.isArray(values)) continue;
      const totals =
        moduleHours[row.module] ?? Array.from({ length: 24 }, () => 0);
      for (let index = 0; index < 24; index += 1) {
        const value = Number(values[index]);
        if (Number.isFinite(value) && value > 0) {
          totals[index] += value;
          hours[index] += value;
        }
      }
      moduleHours[row.module] = totals;
    } catch {
      // 坏数据跳过。
    }
  }

  const workRows = db
    .prepare(
      `SELECT module, work_id,
              SUM(seconds) AS seconds,
              MAX(title) AS title,
              MAX(cover) AS cover,
              MAX(updated_at) AS last_at
         FROM user_stats_works
        WHERE user_id = ? AND day >= ? AND day <= ?
        GROUP BY module, work_id
       HAVING SUM(seconds) >= ?
        ORDER BY seconds DESC
        LIMIT 100`,
    )
    .all(userId, from, to, WORK_THRESHOLD_SECONDS) as {
    module: string;
    work_id: string;
    seconds: number;
    title: string;
    cover: string;
    last_at: number;
  }[];
  const works = workRows
    .filter((row) => isStatsModule(row.module))
    .map((row) => ({
      module: row.module as StatsModule,
      workId: row.work_id,
      title: row.title || row.work_id,
      cover: row.cover || '',
      seconds: Number(row.seconds) || 0,
      lastAt: Number(row.last_at) || 0,
    }));

  const workCountRow = db
    .prepare(
      `SELECT COUNT(*) AS count FROM (
         SELECT module, work_id
           FROM user_stats_works
          WHERE user_id = ? AND day >= ? AND day <= ?
          GROUP BY module, work_id
         HAVING SUM(seconds) >= ?
       )`,
    )
    .get(userId, from, to, WORK_THRESHOLD_SECONDS) as
    | { count: number }
    | undefined;

  const moduleWorkRows = db
    .prepare(
      `SELECT module, COUNT(*) AS works FROM (
         SELECT module, work_id
           FROM user_stats_works
          WHERE user_id = ? AND day >= ? AND day <= ?
          GROUP BY module, work_id
         HAVING SUM(seconds) >= ?
       )
       GROUP BY module`,
    )
    .all(userId, from, to, WORK_THRESHOLD_SECONDS) as {
    module: string;
    works: number;
  }[];
  const moduleWorks = new Map<StatsModule, number>();
  for (const row of moduleWorkRows) {
    if (isStatsModule(row.module)) {
      moduleWorks.set(row.module, Number(row.works) || 0);
    }
  }

  const modules = STATS_MODULES.map((module) => ({
    module,
    seconds: moduleTotals.get(module) ?? 0,
    works: moduleWorks.get(module) ?? 0,
  })).filter((item) => item.seconds > 0);

  const activeDayRows = db
    .prepare(
      `SELECT day, SUM(seconds) AS seconds
         FROM user_stats_daily
        WHERE user_id = ?
        GROUP BY day
        ORDER BY day`,
    )
    .all(userId) as { day: string; seconds: number }[];
  const activeDays = activeDayRows
    .filter((row) => (Number(row.seconds) || 0) >= ACTIVE_DAY_SECONDS)
    .map((row) => row.day);
  const streaks = computeStreaks(activeDays, today);

  const span = Math.max(0, diffStatsDays(from, to));
  const previousTo = addStatsDays(from, -1);
  const previousFrom = addStatsDays(previousTo, -span);
  const previousRows = db
    .prepare(
      `SELECT module, SUM(seconds) AS seconds
         FROM user_stats_daily
        WHERE user_id = ? AND day >= ? AND day <= ?
        GROUP BY module`,
    )
    .all(userId, previousFrom, previousTo) as {
    module: string;
    seconds: number;
  }[];
  const previousModules: Partial<Record<StatsModule, number>> = {};
  let previousTotalSeconds = 0;
  for (const row of previousRows) {
    if (!isStatsModule(row.module)) continue;
    const seconds = Number(row.seconds) || 0;
    if (seconds <= 0) continue;
    previousModules[row.module] = seconds;
    previousTotalSeconds += seconds;
  }

  return {
    from,
    to,
    totalSeconds,
    previousTotalSeconds,
    previousModules,
    activeDays: daily.filter((point) => point.seconds >= ACTIVE_DAY_SECONDS)
      .length,
    currentStreak: streaks.current,
    longestStreak: streaks.longest,
    workCount: Number(workCountRow?.count) || 0,
    modules,
    daily,
    hours,
    moduleHours,
    works,
  };
}

export function getAdminStats(
  db: DatabaseSync,
  from: string,
  to: string,
): AdminStatsPayload {
  const dailyRows = db
    .prepare(
      `SELECT day, SUM(seconds) AS seconds, COUNT(*) AS users
         FROM (
           SELECT user_id, day, SUM(seconds) AS seconds
             FROM user_stats_daily
            WHERE day >= ? AND day <= ?
            GROUP BY user_id, day
           HAVING SUM(seconds) >= ?
         )
        GROUP BY day
        ORDER BY day`,
    )
    .all(from, to, ACTIVE_DAY_SECONDS) as {
    day: string;
    seconds: number;
    users: number;
  }[];
  const dailyMap = new Map(
    dailyRows.map((row) => [
      row.day,
      { seconds: Number(row.seconds) || 0, users: Number(row.users) || 0 },
    ]),
  );
  const daily = enumerateDays(from, to).map((day) => ({
    day,
    seconds: dailyMap.get(day)?.seconds ?? 0,
    users: dailyMap.get(day)?.users ?? 0,
  }));

  const totalRow = db
    .prepare(
      `SELECT COALESCE(SUM(seconds), 0) AS total
         FROM user_stats_daily
        WHERE day >= ? AND day <= ?`,
    )
    .get(from, to) as { total: number } | undefined;
  const totalSeconds = Number(totalRow?.total) || 0;

  const activeUsersRow = db
    .prepare(
      `SELECT COUNT(*) AS count FROM (
         SELECT user_id
           FROM user_stats_daily
          WHERE day >= ? AND day <= ?
          GROUP BY user_id
         HAVING SUM(seconds) >= ?
       )`,
    )
    .get(from, to, ACTIVE_DAY_SECONDS) as { count: number } | undefined;
  const activeUsers = Number(activeUsersRow?.count) || 0;

  const span = Math.max(0, diffStatsDays(from, to));
  const previousTo = addStatsDays(from, -1);
  const previousFrom = addStatsDays(previousTo, -span);
  const previousTotalRow = db
    .prepare(
      `SELECT COALESCE(SUM(seconds), 0) AS total
         FROM user_stats_daily
        WHERE day >= ? AND day <= ?`,
    )
    .get(previousFrom, previousTo) as { total: number } | undefined;
  const previousTotalSeconds = Number(previousTotalRow?.total) || 0;
  const previousActiveUsersRow = db
    .prepare(
      `SELECT COUNT(*) AS count FROM (
         SELECT user_id
           FROM user_stats_daily
          WHERE day >= ? AND day <= ?
          GROUP BY user_id
         HAVING SUM(seconds) >= ?
       )`,
    )
    .get(previousFrom, previousTo, ACTIVE_DAY_SECONDS) as
    | { count: number }
    | undefined;
  const previousActiveUsers = Number(previousActiveUsersRow?.count) || 0;

  const activeWorksRow = db
    .prepare(
      `SELECT COUNT(*) AS count FROM (
         SELECT module, work_id
           FROM user_stats_works
          WHERE day >= ? AND day <= ?
          GROUP BY module, work_id
         HAVING SUM(seconds) >= ?
       )`,
    )
    .get(from, to, WORK_THRESHOLD_SECONDS) as { count: number } | undefined;
  const activeWorks = Number(activeWorksRow?.count) || 0;

  const activeUserDaysRow = db
    .prepare(
      `SELECT COUNT(*) AS count FROM (
         SELECT user_id, day
           FROM user_stats_daily
          WHERE day >= ? AND day <= ?
          GROUP BY user_id, day
         HAVING SUM(seconds) >= ?
       )`,
    )
    .get(from, to, ACTIVE_DAY_SECONDS) as { count: number } | undefined;
  const activeUserDays = Number(activeUserDaysRow?.count) || 0;
  const avgActiveDays =
    activeUsers > 0
      ? Math.round((activeUserDays / activeUsers) * 10) / 10
      : 0;

  const todayActiveRow = db
    .prepare(
      `SELECT COUNT(*) AS count FROM (
         SELECT user_id
           FROM user_stats_daily
          WHERE day = ?
          GROUP BY user_id
         HAVING SUM(seconds) >= ?
       )`,
    )
    .get(to, ACTIVE_DAY_SECONDS) as { count: number } | undefined;

  const moduleRows = db
    .prepare(
      `SELECT module, SUM(seconds) AS seconds
         FROM user_stats_daily
        WHERE day >= ? AND day <= ?
        GROUP BY module`,
    )
    .all(from, to) as { module: string; seconds: number }[];
  const modules = moduleRows
    .filter((row) => isStatsModule(row.module))
    .map((row) => ({
      module: row.module as StatsModule,
      seconds: Number(row.seconds) || 0,
    }))
    .filter((row) => row.seconds > 0);

  const topWorkRows = db
    .prepare(
      `SELECT module, work_id,
              SUM(seconds) AS seconds,
              COUNT(DISTINCT user_id) AS users,
              MAX(title) AS title,
              MAX(cover) AS cover
         FROM user_stats_works
        WHERE day >= ? AND day <= ?
        GROUP BY module, work_id
        ORDER BY seconds DESC
        LIMIT 30`,
    )
    .all(from, to) as {
    module: string;
    work_id: string;
    seconds: number;
    users: number;
    title: string;
    cover: string;
  }[];
  const topWorks = topWorkRows
    .filter((row) => isStatsModule(row.module))
    .map((row) => ({
      module: row.module as StatsModule,
      workId: row.work_id,
      title: row.title || row.work_id,
      cover: row.cover || '',
      seconds: Number(row.seconds) || 0,
      users: Number(row.users) || 0,
    }));

  const topUserRows = db
    .prepare(
      `SELECT t.user_id AS user_id,
              u.username AS username,
              u.nickname AS nickname,
              u.avatar_url AS avatar_url,
              SUM(t.seconds) AS seconds,
              SUM(CASE WHEN t.seconds >= ? THEN 1 ELSE 0 END) AS active_days,
              MAX(t.day) AS last_day
         FROM (
           SELECT user_id, day, SUM(seconds) AS seconds
             FROM user_stats_daily
            WHERE day >= ? AND day <= ?
            GROUP BY user_id, day
         ) t
         JOIN users u ON u.id = t.user_id
        GROUP BY t.user_id
        ORDER BY seconds DESC
        LIMIT 20`,
    )
    .all(ACTIVE_DAY_SECONDS, from, to) as {
    user_id: number;
    username: string;
    nickname: string;
    avatar_url: string;
    seconds: number;
    active_days: number;
    last_day: string;
  }[];

  return {
    from,
    to,
    activeUsers,
    totalSeconds,
    previousTotalSeconds,
    previousActiveUsers,
    avgSecondsPerUser:
      activeUsers > 0 ? Math.round(totalSeconds / activeUsers) : 0,
    todayActiveUsers: Number(todayActiveRow?.count) || 0,
    activeWorks,
    avgActiveDays,
    daily,
    modules,
    topWorks,
    topUsers: topUserRows.map((row) => ({
      userId: Number(row.user_id),
      username: row.username || '',
      nickname: row.nickname || '',
      avatarUrl: row.avatar_url || '',
      seconds: Number(row.seconds) || 0,
      activeDays: Number(row.active_days) || 0,
      lastDay: row.last_day || '',
    })),
  };
}
