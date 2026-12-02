import { useEffect, useState } from 'react';

export type AsyncState<T> =
  | { status: 'loading'; data: null; error: null }
  | { status: 'success'; data: T; error: null }
  | { status: 'error'; data: null; error: Error };

/**
 * 小范围数据请求 hook：不引状态库，key 变化或手动 reload 时重新请求。
 * 页面卸载后丢弃结果，避免对已卸载组件 setState。
 */
export function useAsyncData<T>(load: () => Promise<T>, key = '') {
  const [state, setState] = useState<AsyncState<T>>({
    status: 'loading',
    data: null,
    error: null,
  });
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    let alive = true;
    // 重新请求时先回到 loading；这是数据 hook 的预期行为。
    // oxlint-disable-next-line react/set-state-in-effect
    setState({ status: 'loading', data: null, error: null });
    load()
      .then((data) => {
        if (alive) setState({ status: 'success', data, error: null });
      })
      .catch((error: unknown) => {
        if (!alive) return;
        setState({
          status: 'error',
          data: null,
          error: error instanceof Error ? error : new Error(String(error)),
        });
      });
    return () => {
      alive = false;
    };
  }, [load, key, nonce]);

  return { ...state, reload: () => setNonce((value) => value + 1) };
}
