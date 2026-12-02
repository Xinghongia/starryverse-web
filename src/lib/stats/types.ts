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

export const STATS_MODULE_LABELS: Record<StatsModule, string> = {
  anime: '动漫',
  drama: '短剧',
  novel: '小说',
  lightnovel: '轻小说',
  audio: '听书',
  manga: '漫画',
  gallery: '美图',
};

export interface StatsTarget {
  module: StatsModule;
  workId: string;
  title: string;
  cover?: string;
}

export interface DayBucket {
  modules: Partial<Record<StatsModule, number>>;
  works: Partial<Record<StatsModule, Record<string, number>>>;
  hours: Partial<Record<StatsModule, number[]>>;
}

export interface OwnerStats {
  version: 1;
  deviceId: string;
  days: Record<string, DayBucket>;
  works: Record<string, StatsTarget & { lastAt: number }>;
  /** day -> 本机最后修改时间，用于增量推送。 */
  dirtyDays: Record<string, number>;
  updatedAt: number;
}

export interface StatsDailyPoint {
  day: string;
  seconds: number;
  modules: Partial<Record<StatsModule, number>>;
}

export interface StatsModuleTotal {
  module: StatsModule;
  seconds: number;
  works: number;
}

export interface StatsWorkItem {
  module: StatsModule;
  workId: string;
  title: string;
  cover: string;
  seconds: number;
  lastAt: number;
}

export interface StatsSummary {
  from: string;
  to: string;
  totalSeconds: number;
  previousTotalSeconds: number;
  previousModules: Partial<Record<StatsModule, number>>;
  activeDays: number;
  currentStreak: number;
  longestStreak: number;
  workCount: number;
  modules: StatsModuleTotal[];
  daily: StatsDailyPoint[];
  hours: number[];
  /** 每个模块各自的 24 小时分布，供分模块视图使用。 */
  moduleHours: Partial<Record<StatsModule, number[]>>;
  works: StatsWorkItem[];
}

export interface AdminStatsSummary {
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

/** 当天总时长达到这个秒数才算“活跃日”。 */
export const STATS_ACTIVE_DAY_SECONDS = 60;
/** 单部作品累计达到这个秒数才算“读过/看过”。 */
export const STATS_WORK_THRESHOLD_SECONDS = 300;
/** 每个模块每天的计时上限，防止挂机把数据撑爆。 */
export const STATS_DAILY_MODULE_CAP_SECONDS = 16 * 60 * 60;

export function isStatsModule(value: unknown): value is StatsModule {
  return (
    typeof value === 'string' &&
    (STATS_MODULES as readonly string[]).includes(value)
  );
}
