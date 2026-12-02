import { createContext, useContext } from 'react';

export interface StatsSyncContextValue {
  syncing: boolean;
  lastSyncedAt: number | null;
  error: string;
  /** 立即推送一次，返回是否成功。 */
  syncNow: () => Promise<boolean>;
}

export const StatsSyncContext = createContext<StatsSyncContextValue | null>(
  null,
);

export function useStatsSync(): StatsSyncContextValue {
  const value = useContext(StatsSyncContext);
  if (!value) {
    throw new Error('useStatsSync 必须在 StatsSyncProvider 内使用');
  }
  return value;
}
