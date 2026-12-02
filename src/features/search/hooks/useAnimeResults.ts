import { useEffect, useRef, useState } from 'react';
import type { VideoSummary } from '../../../lib/myuko';

type Status = 'idle' | 'loading' | 'success' | 'error';

interface State {
  status: Status;
  items: VideoSummary[];
  total: number;
  pages: number;
  pageSize: number;
  error: Error | null;
}

const IDLE: State = {
  status: 'idle',
  items: [],
  total: 0,
  pages: 0,
  pageSize: 20,
  error: null,
};

export function useAnimeResults(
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
    setState({ ...IDLE, status: 'loading', pageSize: size });

    (async () => {
      const { myukoApi } = await import('../../../lib/myuko/browser');
      const result = await myukoApi.search(value, page, size);
      if (requestRef.current !== request) return;
      setState({
        status: 'success',
        items: result.videos,
        total: result.total,
        pages: result.pages,
        pageSize: result.pageSize || size,
        error: null,
      });
    })().catch((reason: unknown) => {
      if (controller.signal.aborted || requestRef.current !== request) return;
      setState({
        status: 'error',
        items: [],
        total: 0,
        pages: 0,
        pageSize: size,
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
