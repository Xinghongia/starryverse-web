import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSiteAuth } from '../../../app/providers/site-auth-context';
import { useStatsSync } from '../../../app/providers/stats-sync-context';
import {
  isStatsDay,
  statsAddDays,
  statsDayDiff,
  statsToday,
} from '../../../lib/stats/date';
import {
  STATS_EVENT,
  summarizeLocal,
  type StatsOwner,
} from '../../../lib/stats/store';
import { fetchStatsSummary } from '../../../lib/stats/sync';
import {
  isStatsModule,
  type StatsModule,
  type StatsSummary,
} from '../../../lib/stats/types';

export type StatsRangeKey =
  | '7d'
  | '30d'
  | '90d'
  | '365d'
  | 'year'
  | 'custom';

export interface StatsRange {
  key: StatsRangeKey;
  from: string;
  to: string;
}

export const STATS_RANGE_OPTIONS: { key: StatsRangeKey; label: string }[] = [
  { key: '7d', label: '近 7 天' },
  { key: '30d', label: '近 30 天' },
  { key: '90d', label: '近 90 天' },
  { key: '365d', label: '近一年' },
  { key: 'year', label: '今年' },
  { key: 'custom', label: '自定义' },
];

export function rangeForStatsKey(
  key: Exclude<StatsRangeKey, 'custom'>,
): { from: string; to: string } {
  const today = statsToday();
  if (key === 'year') {
    return { from: `${today.slice(0, 4)}-01-01`, to: today };
  }
  const days =
    key === '7d' ? 7 : key === '90d' ? 90 : key === '365d' ? 365 : 30;
  return { from: statsAddDays(today, -(days - 1)), to: today };
}

export function resolveStatsRange(params: URLSearchParams): StatsRange {
  const raw = params.get('range');
  const key: StatsRangeKey =
    raw === '7d' ||
    raw === '90d' ||
    raw === '365d' ||
    raw === 'year' ||
    raw === 'custom'
      ? raw
      : '30d';

  if (key === 'custom') {
    const from = params.get('from') ?? '';
    const to = params.get('to') ?? '';
    if (
      isStatsDay(from) &&
      isStatsDay(to) &&
      from <= to &&
      statsDayDiff(from, to) <= 399
    ) {
      return { key, from, to };
    }
    return { key: '30d', ...rangeForStatsKey('30d') };
  }

  return { key, ...rangeForStatsKey(key) };
}

export function normalizeStatsModule(
  value: string | null,
): StatsModule | 'all' {
  return isStatsModule(value) ? value : 'all';
}

export function heatmapRange(): { from: string; to: string } {
  const today = statsToday();
  return { from: statsAddDays(today, -364), to: today };
}

interface StatsData {
  summary: StatsSummary;
  heatmap: StatsSummary;
  cloud: boolean;
  refreshing: boolean;
  error: string;
}

function localData(
  owner: StatsOwner,
  range: { from: string; to: string },
  heat: { from: string; to: string },
): StatsData {
  return {
    summary: summarizeLocal(owner, range.from, range.to),
    heatmap: summarizeLocal(owner, heat.from, heat.to),
    cloud: false,
    refreshing: false,
    error: '',
  };
}

/**
 * 游客直接读本机；登录用户先显示本机结果，推送后拉取云端聚合。
 * 云端失败时保留本机数据并提示，不影响页面使用。
 */
export function useStatsData(range: StatsRange) {
  const { user } = useSiteAuth();
  const { syncNow } = useStatsSync();
  const owner: StatsOwner = user?.id ?? 'guest';
  const from = range.from;
  const to = range.to;
  const heatDates = useMemo(() => heatmapRange(), []);
  const [data, setData] = useState<StatsData>(() =>
    localData(owner, { from, to }, heatDates),
  );

  useEffect(() => {
    // 换账号、换范围先回到本机数据，云端结果到了再覆盖。
    // oxlint-disable-next-line react/set-state-in-effect
    setData(localData(owner, { from, to }, heatDates));
  }, [owner, from, to, heatDates]);

  const loadCloud = useCallback(async () => {
    if (!user) return;
    setData((current) => ({ ...current, refreshing: true, error: '' }));
    try {
      const pushed = await syncNow();
      if (!pushed) {
        throw new Error('云端同步暂时不可用，先显示本机数据。');
      }
      const [summary, heatmap] = await Promise.all([
        fetchStatsSummary(from, to),
        fetchStatsSummary(heatDates.from, heatDates.to),
      ]);
      setData({ summary, heatmap, cloud: true, refreshing: false, error: '' });
    } catch (error) {
      setData((current) => ({
        ...current,
        cloud: false,
        refreshing: false,
        error:
          error instanceof Error
            ? error.message
            : '云端统计暂时不可用，先显示本机数据。',
      }));
    }
  }, [user, syncNow, from, to, heatDates]);

  useEffect(() => {
    void loadCloud();
  }, [loadCloud]);

  useEffect(() => {
    const refreshLocal = () => {
      setData((current) => {
        if (current.cloud && user) return current;
        return localData(owner, { from, to }, heatDates);
      });
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key.startsWith('starryverse:stats:')) {
        refreshLocal();
      }
    };
    window.addEventListener(STATS_EVENT, refreshLocal);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(STATS_EVENT, refreshLocal);
      window.removeEventListener('storage', onStorage);
    };
  }, [owner, from, to, heatDates, user]);

  useEffect(() => {
    if (!user) return;
    let last = Date.now();
    const onVisibility = () => {
      if (document.visibilityState !== 'visible') return;
      if (Date.now() - last < 60_000) return;
      last = Date.now();
      void loadCloud();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [user, loadCloud]);

  const reload = useCallback(() => {
    if (user) {
      void loadCloud();
      return;
    }
    setData(localData(owner, { from, to }, heatDates));
  }, [user, loadCloud, owner, from, to, heatDates]);

  return { ...data, isGuest: !user, reload };
}
