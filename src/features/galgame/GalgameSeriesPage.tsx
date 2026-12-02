import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { EmptyState } from '../../components/feedback/EmptyState';
import { ErrorState } from '../../components/feedback/ErrorState';
import { Pagination } from '../../components/ui/Pagination';
import { Skeleton } from '../../components/ui/Skeleton';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { getSeriesList } from '../../lib/galgame/api';
import type { GalgameSeries } from '../../lib/galgame/types';
import styles from './galgame.module.css';
import { useGridColumns } from './useGridColumns';

const PAGE_SIZE = 24;

function normalizePage(value: string | null): number {
  const parsed = Number.parseInt(value ?? '', 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
}

function SeriesCard({ series }: { series: GalgameSeries }) {
  return (
    <Link to={`/galgame/series/${series.id}`} className={styles.tagCard}>
      <strong>{series.display_name}</strong>
      <small>
        {typeof series.catalog_work_count === 'number'
          ? `${series.catalog_work_count.toLocaleString('zh-CN')} 部作品`
          : '系列作品'}
        {typeof series.listed_work_count === 'number' &&
        series.listed_work_count !== series.catalog_work_count
          ? ` · 有资源 ${series.listed_work_count}`
          : ''}
      </small>
      {series.has_nsfw_works && (
        <span className={styles.tagBadges}>
          <em>含 18+</em>
        </span>
      )}
    </Link>
  );
}

export function GalgameSeriesPage() {
  useDocumentTitle('Galgame 系列');
  const [params, setParams] = useSearchParams();
  const page = normalizePage(params.get('page'));
  const [items, setItems] = useState<GalgameSeries[]>([]);
  const [total, setTotal] = useState(0);
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>(
    'loading',
  );
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const columns = useGridColumns();

  useEffect(() => {
    const controller = new AbortController();
    // oxlint-disable-next-line react/set-state-in-effect
    setStatus('loading');
    setError('');
    void getSeriesList(page, PAGE_SIZE)
      .then((data) => {
        if (controller.signal.aborted) return;
        setItems(data.items ?? []);
        setTotal(data.total ?? 0);
        setStatus('success');
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setError(reason instanceof Error ? reason.message : '系列加载失败');
        setStatus('error');
      });
    return () => controller.abort();
  }, [page, reloadKey]);

  const reload = useCallback(() => {
    setReloadKey((value) => value + 1);
  }, []);

  const changePage = (next: number) => {
    const nextParams = new URLSearchParams(params);
    if (next > 1) nextParams.set('page', String(next));
    else nextParams.delete('page');
    setParams(nextParams);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const showSkeleton = status === 'loading' && items.length === 0;
  const missing =
    status === 'success' && items.length > 0
      ? (columns - (items.length % columns)) % columns
      : 0;

  return (
    <div>
      <header className={styles.masthead}>
        <div>
          <span className={styles.kicker}>GALGAME / SERIES</span>
          <h1 className={styles.heading}>系列</h1>
          <p className={styles.subheading}>
            按作品系列浏览；系列内包含的作品会显示总数和资源数。
          </p>
        </div>
      </header>

      <div className={styles.resultHead}>
        <span>
          {status === 'success'
            ? `共 ${total.toLocaleString('zh-CN')} 个系列`
            : '正在加载…'}
        </span>
        <span>数据来自 kungal.com，非官方接入</span>
      </div>

      {showSkeleton && (
        <div className={styles.grid} aria-hidden="true">
          {Array.from({ length: PAGE_SIZE }, (_, index) => (
            <div key={index} className={styles.tagCard}>
              <Skeleton style={{ width: '72%', height: 13 }} />
              <Skeleton style={{ width: '56%', height: 10 }} />
            </div>
          ))}
        </div>
      )}

      {!showSkeleton && status === 'error' && (
        <ErrorState title="系列没加载出来" message={error} onRetry={reload} />
      )}

      {!showSkeleton && status === 'success' && items.length === 0 && (
        <EmptyState title="还没有系列" description="上游暂时没有返回系列。" />
      )}

      {!showSkeleton && items.length > 0 && (
        <div className={styles.grid}>
          {items.map((series) => (
            <SeriesCard key={series.id} series={series} />
          ))}
          {Array.from({ length: missing }, (_, index) => (
            <div
              key={`fill-${index}`}
              className={styles.fillCard}
              aria-hidden="true"
            >
              <div className={styles.tagCard}>
                <strong>占位</strong>
                <small>占位</small>
              </div>
            </div>
          ))}
        </div>
      )}

      {!showSkeleton && status === 'success' && total > PAGE_SIZE && (
        <Pagination
          page={page}
          pageSize={PAGE_SIZE}
          total={total}
          pageSizeOptions={[PAGE_SIZE]}
          onPageChange={changePage}
          unit="个"
        />
      )}
    </div>
  );
}
