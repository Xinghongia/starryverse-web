import { createContext, useContext } from 'react';

export type CloudSyncStatus = 'idle' | 'syncing' | 'error';

export interface CloudSyncContextValue {
  status: CloudSyncStatus;
  lastSyncedAt: number | null;
  error: string;
  pending: number;
  syncNow: () => Promise<void>;
}

export const CloudSyncContext = createContext<CloudSyncContextValue | null>(
  null,
);

export function useCloudSync(): CloudSyncContextValue {
  const value = useContext(CloudSyncContext);
  if (!value) throw new Error('useCloudSync 必须在 CloudSyncProvider 内使用');
  return value;
}
