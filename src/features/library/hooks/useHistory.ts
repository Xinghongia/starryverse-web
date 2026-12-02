import { useEffect, useRef, useState } from 'react';
import type { PlayHistoryItem } from '../../../lib/myuko';

const PAGE_SIZE = 20;

interface HistoryState {
  status: 'loading' | 'success' | 'error';
  items: PlayHistoryItem[];
  page: number;
  pages: number;
  total: number;
  error: Error | null;
}

const INITIAL: HistoryState = {
  status: 'loading',
  items: [],
  page: 0,
  pages: 0,
  total: 0,
  error: null,
};

export function useHistory(enabled: boolean) {
  const [state, setState] = useState<HistoryState>(INITIAL);
  const [nonce, setNonce] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState<string | null>(null);
  const requestRef = useRef(0);

  useEffect(() => {
    if (!enabled) return;
    const request = ++requestRef.current;
    /* oxlint-disable react/set-state-in-effect */
    setState(INITIAL);
    setLoadingMore(false);
    setMoreError(null);
    /* oxlint-enable react/set-state-in-effect */

    (async () => {
      const { myukoApi } = await import('../../../lib/myuko/browser');
      const data = await myukoApi.playHistory(1, PAGE_SIZE, true);
      if (requestRef.current !== request) return;
      setState({
        status: 'success',
        items: data.items,
        page: 1,
        pages: data.pages,
        total: data.total,
        error: null,
      });
    })().catch((error: unknown) => {
      if (requestRef.current !== request) return;
      setState({
        ...INITIAL,
        status: 'error',
        error: error instanceof Error ? error : new Error(String(error)),
      });
    });

    return () => {
      requestRef.current += 1;
    };
  }, [enabled, nonce]);

  const loadMore = async () => {
    if (state.status !== 'success' || loadingMore || state.page >= state.pages) {
      return;
    }
    const request = requestRef.current;
    const next = state.page + 1;
    setLoadingMore(true);
    setMoreError(null);
    try {
      const { myukoApi } = await import('../../../lib/myuko/browser');
      const data = await myukoApi.playHistory(next, PAGE_SIZE, true);
      if (requestRef.current !== request) return;
      setState((current) => {
        const seen = new Set(current.items.map((item) => item.id));
        return {
          ...current,
          items: [
            ...current.items,
            ...data.items.filter((item) => !seen.has(item.id)),
          ],
          page: next,
          pages: data.pages,
          total: data.total,
        };
      });
    } catch (error) {
      if (requestRef.current === request) {
        setMoreError(error instanceof Error ? error.message : String(error));
      }
    } finally {
      if (requestRef.current === request) setLoadingMore(false);
    }
  };

  const removeItems = (videoIds: string[]) => {
    const ids = new Set(videoIds);
    setState((current) => {
      const items = current.items.filter((item) => !ids.has(item.videoId));
      return {
        ...current,
        items,
        total: Math.max(0, current.total - (current.items.length - items.length)),
      };
    });
  };

  return {
    ...state,
    loadingMore,
    moreError,
    loadMore,
    removeItems,
    reload: () => setNonce((value) => value + 1),
  };
}
