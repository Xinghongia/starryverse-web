import { useCallback, useEffect, useState } from 'react';
import { getDramaPage } from '../../lib/fanqie/api';
import type {
  FanqieDramaKind,
  FanqieDramaPage,
} from '../../lib/fanqie/types';

interface State {
  status: 'loading' | 'ready' | 'error';
  data: FanqieDramaPage | null;
  error: string;
}

export function useDramaPage(
  kind: FanqieDramaKind,
  page: number,
  size: number,
) {
  const [state, setState] = useState<State>({
    status: 'loading',
    data: null,
    error: '',
  });
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    // oxlint-disable-next-line react/set-state-in-effect
    setState({ status: 'loading', data: null, error: '' });
    getDramaPage(kind, page, size, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setState({ status: 'ready', data: result, error: '' });
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setState({
          status: 'error',
          data: null,
          error:
            reason instanceof Error ? reason.message : '短剧列表加载失败',
        });
      });
    return () => controller.abort();
  }, [kind, page, size, nonce]);

  const reload = useCallback(() => setNonce((value) => value + 1), []);

  return { ...state, reload };
}
