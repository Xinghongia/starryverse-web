import { useCallback, useEffect, useRef, useState } from 'react';
import { getDramaFeed } from '../../lib/fanqie/api';
import type { FanqieDramaCard, FanqieDramaKind } from '../../lib/fanqie/types';

export interface DramaFeedState {
  items: FanqieDramaCard[];
  status: 'loading' | 'ready' | 'error';
  error: string;
  hasMore: boolean;
  loadingMore: boolean;
  loadMore: () => void;
  reload: () => void;
}

export interface DramaFeedOptions {
  /** 首屏一次拉几页；首页/分类首屏需要多于一页时用。 */
  initialPages?: number;
  /**
   * 第一页先上屏、后面几页后台补。刷剧页是全屏沉浸式，适合；
   * 首页网格需要固定高度，开着会让页面一边加载一边变长，所以默认关。
   */
  progressive?: boolean;
}

export function useDramaFeed(
  kind: FanqieDramaKind,
  options: DramaFeedOptions = {},
): DramaFeedState {
  const initialPages = Math.max(1, Math.min(12, options.initialPages ?? 1));
  const progressive = options.progressive === true;
  const [items, setItems] = useState<FanqieDramaCard[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>(
    'loading',
  );
  const [error, setError] = useState('');
  const [hasMore, setHasMore] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const cursorRef = useRef({ offset: 0, sessionId: '' });
  const requestRef = useRef(0);
  const inflightRef = useRef(false);
  const kindRef = useRef(kind);
  const itemsRef = useRef<FanqieDramaCard[]>([]);

  const load = useCallback(async (reset: boolean, pages = 1) => {
    if (inflightRef.current) return;
    inflightRef.current = true;
    const requestId = requestRef.current + 1;
    requestRef.current = requestId;
    if (reset) {
      setStatus('loading');
      setError('');
    } else {
      setLoadingMore(true);
    }

    const collected: FanqieDramaCard[] = [];
    let cursor = reset
      ? { offset: 0, sessionId: '' }
      : { ...cursorRef.current };
    let more = true;
    let failure: unknown = null;

    const mergeItems = (incoming: FanqieDramaCard[], replace: boolean) => {
      const current = replace ? [] : itemsRef.current;
      const seen = new Set(current.map((item) => item.seriesId));
      const merged = [...current];
      for (const item of incoming) {
        if (seen.has(item.seriesId)) continue;
        seen.add(item.seriesId);
        merged.push(item);
      }
      itemsRef.current = merged;
      setItems(merged);
      return { merged, added: merged.length - current.length };
    };

    try {
      for (let page = 0; page < pages && more; page += 1) {
        try {
          const result = await getDramaFeed(kindRef.current, {
            offset: cursor.offset,
            sessionId: cursor.sessionId,
          });
          if (requestRef.current !== requestId) return;
          collected.push(...result.items);
          cursor = {
            offset: result.nextOffset,
            sessionId: result.sessionId,
          };
          more = result.hasMore && result.items.length > 0;
          if (reset && page === 0 && progressive) {
            // 第一页先上屏，后面几页在后台继续补；首屏不再等全部页拉完。
            mergeItems(collected, true);
            setStatus('ready');
          }
        } catch (reason) {
          failure = reason;
          break;
        }
      }

      if (requestRef.current !== requestId) return;
      if (!collected.length && failure) throw failure;

      const { merged, added } = mergeItems(collected, reset);
      cursorRef.current = cursor;
      // 翻页如果上游一直回重复剧，就停在这里，避免“正在翻下一批”死循环。
      setHasMore(more && (reset ? merged.length > 0 : added > 0));
      setStatus('ready');
      if (failure) {
        // 首屏有内容、后续页失败时保留已拿到的卡片，下次触底再补。
        setError(
          failure instanceof Error ? failure.message : '短剧加载失败',
        );
      }
    } catch (reason) {
      if (requestRef.current !== requestId) return;
      setError(reason instanceof Error ? reason.message : '短剧推荐加载失败');
      if (reset) setStatus('error');
    } finally {
      if (requestRef.current === requestId) {
        inflightRef.current = false;
        setLoadingMore(false);
      }
    }
  }, [progressive]);

  useEffect(() => {
    kindRef.current = kind;
    cursorRef.current = { offset: 0, sessionId: '' };
    // 让还在路上的旧频道请求作废，避免切回来时被旧数据覆盖。
    requestRef.current += 1;
    inflightRef.current = false;
    itemsRef.current = [];
    // oxlint-disable-next-line react/set-state-in-effect
    setItems([]);
    // oxlint-disable-next-line react/set-state-in-effect
    setHasMore(true);
    void load(true, initialPages);
  }, [kind, initialPages, load]);

  const loadMore = useCallback(() => {
    if (!hasMore || inflightRef.current) return;
    void load(false, 1);
  }, [hasMore, load]);

  const reload = useCallback(() => {
    cursorRef.current = { offset: 0, sessionId: '' };
    requestRef.current += 1;
    inflightRef.current = false;
    setHasMore(true);
    void load(true, initialPages);
  }, [initialPages, load]);

  return {
    items,
    status,
    error,
    hasMore,
    loadingMore,
    loadMore,
    reload,
  };
}
