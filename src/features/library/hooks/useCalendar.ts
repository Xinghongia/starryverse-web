import { useEffect, useRef, useState } from 'react';
import type { CalendarDay } from '../../../lib/myuko';

interface CalendarState {
  status: 'loading' | 'success' | 'error';
  data: CalendarDay | null;
  error: Error | null;
}

const INITIAL: CalendarState = { status: 'loading', data: null, error: null };

/** 某一天的放送日历；切日期时丢弃旧请求。 */
export function useCalendar(date: string) {
  const [state, setState] = useState<CalendarState>(INITIAL);
  const [nonce, setNonce] = useState(0);
  const requestRef = useRef(0);

  useEffect(() => {
    const request = ++requestRef.current;
    // oxlint-disable-next-line react/set-state-in-effect
    setState(INITIAL);
    (async () => {
      const { myukoApi } = await import('../../../lib/myuko/browser');
      const data = await myukoApi.calendar(date);
      if (requestRef.current !== request) return;
      setState({ status: 'success', data, error: null });
    })().catch((error: unknown) => {
      if (requestRef.current !== request) return;
      setState({
        status: 'error',
        data: null,
        error: error instanceof Error ? error : new Error(String(error)),
      });
    });
    return () => {
      requestRef.current += 1;
    };
  }, [date, nonce]);

  return { ...state, reload: () => setNonce((value) => value + 1) };
}
