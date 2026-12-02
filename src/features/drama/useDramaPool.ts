import { useCallback, useEffect, useState } from 'react';
import { getDramaPool } from '../../lib/fanqie/api';
import type {
  FanqieDramaKind,
  FanqieDramaPool,
} from '../../lib/fanqie/types';

interface PoolEntry {
  value: FanqieDramaPool;
  expiresAt: number;
}

const poolCache = new Map<string, PoolEntry>();
const POOL_TTL = 5 * 60_000;

function cacheKey(kind: FanqieDramaKind, pages: number): string {
  return `${kind}:${pages}`;
}

function readCache(kind: FanqieDramaKind, pages: number): FanqieDramaPool | null {
  const entry = poolCache.get(cacheKey(kind, pages));
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    poolCache.delete(cacheKey(kind, pages));
    return null;
  }
  return entry.value;
}

export function useDramaPool(kind: FanqieDramaKind, pages = 24) {
  const [data, setData] = useState<FanqieDramaPool | null>(() =>
    readCache(kind, pages),
  );
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>(() =>
    readCache(kind, pages) ? 'ready' : 'loading',
  );
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);

  useEffect(() => {
    const cached = readCache(kind, pages);
    if (cached) {
      // oxlint-disable-next-line react/set-state-in-effect
      setData(cached);
      // oxlint-disable-next-line react/set-state-in-effect
      setStatus('ready');
      return;
    }
    const controller = new AbortController();
    // oxlint-disable-next-line react/set-state-in-effect
    setStatus('loading');
    // oxlint-disable-next-line react/set-state-in-effect
    setData(null);
    // oxlint-disable-next-line react/set-state-in-effect
    setError('');
    getDramaPool(kind, pages, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        poolCache.set(cacheKey(kind, pages), {
          value: result,
          expiresAt: Date.now() + POOL_TTL,
        });
        setData(result);
        setStatus('ready');
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setError(reason instanceof Error ? reason.message : '短剧列表加载失败');
        setStatus('error');
      });
    return () => controller.abort();
  }, [kind, pages, reload]);

  const retry = useCallback(() => {
    poolCache.delete(cacheKey(kind, pages));
    setReload((value) => value + 1);
  }, [kind, pages]);

  return { data, status, error, retry };
}
