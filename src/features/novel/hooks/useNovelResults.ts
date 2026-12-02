import { useEffect, useRef, useState } from 'react';
import { searchNovels } from '../../../lib/fanqie/api';
import type { FanqieSearchItem } from '../../../lib/fanqie/types';

type Status = 'idle' | 'loading' | 'success' | 'error';

interface State {
  status: Status;
  items: FanqieSearchItem[];
  hasMore: boolean;
  error: Error | null;
}

const IDLE: State = {
  status: 'idle',
  items: [],
  hasMore: false,
  error: null,
};

function dedupe(items: FanqieSearchItem[]): FanqieSearchItem[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    if (seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  });
}

/**
 * 番茄搜索按 offset 翻页；没有总数，只信 hasMore。
 * 标签书单和统一搜索共用这个 hook。
 */
export function useNovelResults(
  query: string,
  page: number,
  size: number,
  enabled = true,
  tabType = 1,
) {
  const [state, setState] = useState<State>(IDLE);
  const [nonce, setNonce] = useState(0);
  const requestRef = useRef(0);

  useEffect(() => {
    const value = query.trim();
    if (!enabled || !value) {
      // oxlint-disable-next-line react/set-state-in-effect
      setState(IDLE);
      return;
    }

    const controller = new AbortController();
    const request = ++requestRef.current;
    // oxlint-disable-next-line react/set-state-in-effect
    setState({ status: 'loading', items: [], hasMore: false, error: null });

    searchNovels(
      value,
      { offset: Math.max(0, page - 1) * size, count: size, tabType },
      controller.signal,
    )
      .then((result) => {
        if (requestRef.current !== request) return;
        setState({
          status: 'success',
          items: dedupe(result.items),
          hasMore: result.hasMore,
          error: null,
        });
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted || requestRef.current !== request) return;
        setState({
          status: 'error',
          items: [],
          hasMore: false,
          error: reason instanceof Error ? reason : new Error(String(reason)),
        });
      });

    return () => controller.abort();
  }, [query, page, size, enabled, tabType, nonce]);

  return {
    ...state,
    reload: () => setNonce((value) => value + 1),
  };
}
