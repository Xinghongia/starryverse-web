import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { EmptyState } from '../../components/feedback/EmptyState';
import { ErrorState } from '../../components/feedback/ErrorState';
import { Button } from '../../components/ui/Button';
import { Skeleton } from '../../components/ui/Skeleton';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { getCalendar } from '../../lib/galgame/api';
import type {
  GalgameCalendarMonth,
  GalgameWorkSummary,
} from '../../lib/galgame/types';
import { GalgameGrid } from './GalgameGrid';
import styles from './galgame.module.css';

function currentMonth(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function normalizeMonth(value: string | null): string {
  return /^[0-9]{4}-(0[1-9]|1[0-2])$/.test(value ?? '')
    ? (value as string)
    : currentMonth();
}

function shiftMonth(month: string, delta: number): string {
  const [year, value] = month.split('-').map(Number);
  const date = new Date(year, value - 1 + delta, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

function monthLabel(month: string): string {
  const [year, value] = month.split('-');
  return `${year} 年 ${Number(value)} 月`;
}

export function GalgameCalendarPage() {
  useDocumentTitle('Galgame 发售日历');
  const [params, setParams] = useSearchParams();
  const month = normalizeMonth(params.get('month'));
  const [data, setData] = useState<GalgameCalendarMonth | null>(null);
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>(
    'loading',
  );
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    // oxlint-disable-next-line react/set-state-in-effect
    setStatus('loading');
    setError('');
    void getCalendar(month)
      .then((result) => {
        if (controller.signal.aborted) return;
        setData(result);
        setStatus('success');
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setError(reason instanceof Error ? reason.message : '日历加载失败');
        setStatus('error');
      });
    return () => controller.abort();
  }, [month, reloadKey]);

  const reload = useCallback(() => {
    setReloadKey((value) => value + 1);
  }, []);

  const groups = useMemo(() => {
    if (!data) return [];
    const map = new Map<string, GalgameWorkSummary[]>();
    for (const work of data.items) {
      const date = work.release_date?.slice(0, 10);
      if (!date || !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(date)) continue;
      const list = map.get(date) ?? [];
      list.push(work);
      map.set(date, list);
    }
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [data]);

  const changeMonth = (next: string) => {
    const nextParams = new URLSearchParams(params);
    if (next === currentMonth()) nextParams.delete('month');
    else nextParams.set('month', next);
    setParams(nextParams);
  };

  return (
    <div>
      <header className={styles.masthead}>
        <div>
          <span className={styles.kicker}>GALGAME / CALENDAR</span>
          <h1 className={styles.heading}>发售日历</h1>
          <p className={styles.subheading}>
            按发售日期查看新作；今天发售的作品会高亮。
          </p>
        </div>
      </header>

      <div className={styles.calendarToolbar}>
        <Button
          variant="secondary"
          size="sm"
          icon={<ChevronLeft size={14} />}
          onClick={() => changeMonth(shiftMonth(month, -1))}
        >
          上个月
        </Button>
        <strong className={styles.calendarMonth}>{monthLabel(month)}</strong>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => changeMonth(shiftMonth(month, 1))}
        >
          下个月
          <ChevronRight size={14} />
        </Button>
        {month !== currentMonth() && (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => changeMonth(currentMonth())}
          >
            回到本月
          </Button>
        )}
      </div>

      {status === 'loading' && (
        <div aria-hidden="true">
          <Skeleton style={{ width: 140, height: 22, marginBottom: 16 }} />
          <div className={styles.skeletonGrid}>
            {Array.from({ length: 10 }, (_, index) => (
              <div key={index} className={styles.skeletonCard}>
                <Skeleton className={styles.skeletonThumb} />
                <Skeleton style={{ width: '82%', height: 12 }} />
              </div>
            ))}
          </div>
        </div>
      )}

      {status === 'error' && (
        <ErrorState title="日历没加载出来" message={error} onRetry={reload} />
      )}

      {status === 'success' && groups.length === 0 && (
        <EmptyState
          title="这个月没有发售信息"
          description="换个时间，或者去资料库翻翻旧作。"
        />
      )}

      {status === 'success' &&
        groups.map(([date, works]) => {
          const isToday = date === data?.today_date;
          return (
            <section key={date} className={styles.calendarGroup}>
              <h2
                className={
                  isToday
                    ? `${styles.calendarDate} ${styles.calendarToday}`
                    : styles.calendarDate
                }
              >
                {date}
                {isToday && <em>今天</em>}
                <small>{works.length} 部</small>
              </h2>
              <GalgameGrid items={works} fill />
            </section>
          );
        })}
    </div>
  );
}
