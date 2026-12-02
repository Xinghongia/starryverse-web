import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  STATS_EVENT,
  getDirtyDays,
  mergeGuestIntoUser,
} from '../../lib/stats/store';
import { flushStatsNow, setStatsOwner } from '../../lib/stats/tracker';
import { pushStats } from '../../lib/stats/sync';
import { SiteApiError } from '../../lib/site/api';
import { useSiteAuth } from './site-auth-context';
import {
  StatsSyncContext,
  type StatsSyncContextValue,
} from './stats-sync-context';

const PUSH_DEBOUNCE_MS = 4_000;
const PUSH_INTERVAL_MS = 15_000;

/**
 * 统计同步独立于收藏/进度同步：登录时合并游客桶，
 * 之后在计时心跳写入后 4 秒推送，另有 15 秒兜底。
 */
export function StatsSyncProvider({ children }: { children: ReactNode }) {
  const { user, status, refresh } = useSiteAuth();
  const userId = user?.id ?? null;
  const [syncing, setSyncing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
  const [error, setError] = useState('');
  const inFlightRef = useRef<Promise<boolean> | null>(null);
  const debounceRef = useRef<number | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (debounceRef.current) {
        window.clearTimeout(debounceRef.current);
        debounceRef.current = null;
      }
    };
  }, []);

  const doPush = useCallback(
    async (keepalive = false): Promise<boolean> => {
      if (!userId) return false;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        setError('当前处于离线状态，恢复网络后会自动同步。');
        return false;
      }
      if (inFlightRef.current) return inFlightRef.current;

      setSyncing(true);
      const task = (async (): Promise<boolean> => {
        try {
          await pushStats(userId, { keepalive });
          if (mountedRef.current) {
            setLastSyncedAt(Date.now());
            setError('');
          }
          return true;
        } catch (err) {
          if (err instanceof SiteApiError && err.status === 401) {
            void refresh().catch(() => undefined);
          }
          if (mountedRef.current) {
            setError(err instanceof Error ? err.message : '云端同步失败');
          }
          return false;
        } finally {
          if (mountedRef.current) setSyncing(false);
        }
      })();

      inFlightRef.current = task;
      try {
        return await task;
      } finally {
        if (inFlightRef.current === task) inFlightRef.current = null;
      }
    },
    [userId, refresh],
  );

  useEffect(() => {
    if (status === 'loading') return;
    setStatsOwner(userId ?? 'guest');
    if (!userId) {
      // oxlint-disable-next-line react/set-state-in-effect
      setSyncing(false);
      setLastSyncedAt(null);
      setError('');
      return;
    }
    // mergeGuestIntoUser 自己保证只合并一次。
    mergeGuestIntoUser(userId);
  }, [userId, status]);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;

    const schedule = (delay: number) => {
      if (debounceRef.current) window.clearTimeout(debounceRef.current);
      debounceRef.current = window.setTimeout(() => {
        debounceRef.current = null;
        if (!cancelled) void doPush();
      }, delay);
    };

    const onStatsChanged = (event: Event) => {
      if (cancelled) return;
      const detail = (event as CustomEvent<{ owner?: unknown }>).detail;
      if (detail?.owner !== userId) return;
      if (getDirtyDays(userId, 1).length === 0) return;
      schedule(PUSH_DEBOUNCE_MS);
    };
    const onOnline = () => {
      void doPush();
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        flushStatsNow();
        void doPush(true);
      }
    };
    const onPageHide = () => {
      flushStatsNow();
      void doPush(true);
    };

    const timer = window.setInterval(() => {
      if (getDirtyDays(userId, 1).length > 0) void doPush();
    }, PUSH_INTERVAL_MS);

    window.addEventListener(STATS_EVENT, onStatsChanged);
    window.addEventListener('online', onOnline);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onPageHide);
    // oxlint-disable-next-line react/set-state-in-effect
    void doPush();

    return () => {
      cancelled = true;
      window.clearInterval(timer);
      if (debounceRef.current) {
        window.clearTimeout(debounceRef.current);
        debounceRef.current = null;
      }
      window.removeEventListener(STATS_EVENT, onStatsChanged);
      window.removeEventListener('online', onOnline);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onPageHide);
    };
  }, [userId, doPush]);

  const syncNow = useCallback(async () => doPush(), [doPush]);

  const value = useMemo<StatsSyncContextValue>(
    () => ({ syncing, lastSyncedAt, error, syncNow }),
    [syncing, lastSyncedAt, error, syncNow],
  );

  return (
    <StatsSyncContext.Provider value={value}>
      {children}
    </StatsSyncContext.Provider>
  );
}
