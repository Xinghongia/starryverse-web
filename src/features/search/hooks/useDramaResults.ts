import { useEffect, useRef, useState } from 'react';
import { searchDramas } from '../../../lib/fanqie/api';
import type { FanqieDramaCard } from '../../../lib/fanqie/types';

type Status = 'idle' | 'loading' | 'success' | 'error';

interface State {
  status: Status;
  items: FanqieDramaCard[];
  hasMore: boolean;
  error: Error | null;
}

const IDLE: State = {
  status: 'idle',
  items: [],
  hasMore: false,
  error: null,
};

function dedupe(items: FanqieDramaCard[]): FanqieDramaCard[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    if (seen.has(item.seriesId)) return false;
    seen.add(item.seriesId);
    return true;
  });
}

export function useDramaResults(
  query: string,
  page: number,
  size: number,
  enabled = true,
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

    searchDramas(
      value,
      { offset: Math.max(0, page - 1) * size, count: size },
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
  }, [query, page, size, enabled, nonce]);

  return {
    ...state,
    reload: () => setNonce((value) => value + 1),
  };
}
