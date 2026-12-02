import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { EmptyState } from '../../components/feedback/EmptyState';
import { ErrorState } from '../../components/feedback/ErrorState';
import { Pagination } from '../../components/ui/Pagination';
import { Skeleton } from '../../components/ui/Skeleton';
import { searchManga } from './api';
import { MangaGrid } from './MangaGrid';
import type { MangaListPage } from './types';
import styles from './MangaSearchPanel.module.css';

const PAGE_SIZE = 30;
const ORDERS = [
  ['mr', '最新'],
  ['mv', '最多收藏'],
  ['mp', '最多图片'],
  ['tf', '最多爱心'],
] as const;

export function MangaSearchPanel({ query }: { query: string }) {
  const [params, setParams] = useSearchParams();
  const page = Math.max(1, Number.parseInt(params.get('mpage') ?? '1', 10) || 1);
  const order = params.get('mo') ?? 'mr';
  const [list, setList] = useState<MangaListPage | null>(null);
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>('loading');
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const value = query.trim();
    if (!value) return;
    const controller = new AbortController();
    // oxlint-disable-next-line react/set-state-in-effect
    setStatus('loading');
    setError('');
    void searchManga(value, order, page, controller.signal, PAGE_SIZE)
      .then((result) => {
        if (controller.signal.aborted) return;
        setList(result);
        setStatus('success');
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setError(reason instanceof Error ? reason.message : '漫画搜索失败');
        setStatus('error');
      });
    return () => controller.abort();
  }, [query, order, page, reloadKey]);

  const update = (changes: { mo?: string; mpage?: number }) => {
    const next = new URLSearchParams(params);
    if (changes.mo !== undefined) {
      if (changes.mo) next.set('mo', changes.mo);
      else next.delete('mo');
      next.delete('mpage');
    }
    if (changes.mpage !== undefined) {
      if (changes.mpage > 1) next.set('mpage', String(changes.mpage));
      else next.delete('mpage');
    }
    setParams(next);
  };

  return (
    <section className={styles.panel}>
      <header className={styles.head}>
        <div>
          <span className={styles.kicker}>MANGA RESULTS</span>
          <h2>漫画结果</h2>
        </div>
        <div className={styles.orders} role="group" aria-label="漫画搜索排序">
          {ORDERS.map(([value, label]) => (
            <button
              key={value}
              type="button"
              className={`${styles.order} ${order === value ? styles.orderActive : ''}`}
              onClick={() => update({ mo: value })}
            >
              {label}
            </button>
          ))}
        </div>
      </header>

      {status === 'loading' ? (
        <div className={styles.skeletonGrid} aria-hidden="true">
          {Array.from({ length: 12 }, (_, index) => (
            <div key={index}>
              <Skeleton className={styles.skeletonCover} />
              <Skeleton style={{ width: '76%', height: 12, marginTop: 8 }} />
            </div>
          ))}
        </div>
      ) : status === 'error' ? (
        <ErrorState
          message={error}
          onRetry={() => setReloadKey((value) => value + 1)}
        />
      ) : !list?.items.length ? (
        <EmptyState
          title="没有搜到漫画"
          description="换一个关键词，或者去漫画库按分类找找。"
        />
      ) : (
        <>
          <MangaGrid items={list.items} />
          <p className={styles.note}>
            每页 30 部；JM 上游按页返回，排序只作用于当前页。
          </p>
          <Pagination
            page={page}
            pageSize={PAGE_SIZE}
            total={list.total}
            pageSizeOptions={[PAGE_SIZE]}
            onPageChange={(next) => update({ mpage: next })}
            unit="部"
          />
        </>
      )}
    </section>
  );
}
