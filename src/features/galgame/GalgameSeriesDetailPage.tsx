import { ChevronLeft } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { EmptyState } from '../../components/feedback/EmptyState';
import { ErrorState } from '../../components/feedback/ErrorState';
import { Pagination } from '../../components/ui/Pagination';
import { Skeleton } from '../../components/ui/Skeleton';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { getSeriesDetail, getSeriesWorks } from '../../lib/galgame/api';
import type {
  GalgameSeries,
  GalgameWorkSummary,
} from '../../lib/galgame/types';
import { GalgameGrid } from './GalgameGrid';
import styles from './galgame.module.css';

const PAGE_SIZE = 24;

function normalizePage(value: string | null): number {
  const parsed = Number.parseInt(value ?? '', 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
}

function seriesIntro(series: GalgameSeries): string {
  const intros = series.intros ?? [];
  const preferred =
    intros.find((item) => item.locale === 'zh-Hans') ||
    intros.find((item) => item.locale === 'zh-CN') ||
    intros.find((item) => item.locale === 'zh-Hant') ||
    intros.find((item) => item.locale === 'ja') ||
    intros[0];
  return preferred?.value ?? '';
}

export function GalgameSeriesDetailPage() {
  const { id = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const page = normalizePage(params.get('page'));
  const [series, setSeries] = useState<GalgameSeries | null>(null);
  const [works, setWorks] = useState<GalgameWorkSummary[]>([]);
  const [workTotal, setWorkTotal] = useState(0);
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>(
    'loading',
  );
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  useDocumentTitle(series ? series.display_name : 'Galgame 系列');

  useEffect(() => {
    const controller = new AbortController();
    // oxlint-disable-next-line react/set-state-in-effect
    setStatus('loading');
    setError('');
    void Promise.all([getSeriesDetail(id), getSeriesWorks(id, page, PAGE_SIZE)])
      .then(([seriesData, workData]) => {
        if (controller.signal.aborted) return;
        setSeries(seriesData);
        setWorks(workData.items ?? []);
        setWorkTotal(workData.total ?? 0);
        setStatus('success');
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setError(reason instanceof Error ? reason.message : '系列加载失败');
        setStatus('error');
      });
    return () => controller.abort();
  }, [id, page, reloadKey]);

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

  if (status === 'loading' && !series) {
    return (
      <div>
        <Skeleton style={{ width: 120, height: 18, marginBottom: 18 }} />
        <Skeleton style={{ width: 280, height: 32, marginBottom: 12 }} />
        <Skeleton style={{ width: '50%', height: 13, marginBottom: 24 }} />
        <div className={styles.grid} aria-hidden="true">
          {Array.from({ length: 10 }, (_, index) => (
            <div key={index} className={styles.skeletonCard}>
              <Skeleton className={styles.skeletonThumb} />
              <Skeleton style={{ width: '82%', height: 12 }} />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (status === 'error' && !series) {
    return (
      <div>
        <Link to="/galgame/series" className={styles.backLink}>
          <ChevronLeft size={14} />
          返回系列列表
        </Link>
        <ErrorState title="系列没加载出来" message={error} onRetry={reload} />
      </div>
    );
  }

  if (!series) return null;

  const intro = seriesIntro(series);

  return (
    <div>
      <Link to="/galgame/series" className={styles.backLink}>
        <ChevronLeft size={14} />
        返回系列列表
      </Link>

      <header className={styles.tagHead}>
        <span className={styles.workKicker}>GALGAME / SERIES</span>
        <h1 className={styles.entityTitle}>{series.display_name}</h1>
        <div className={styles.entityMeta}>
          {typeof series.catalog_work_count === 'number' && (
            <span>
              资料库 {series.catalog_work_count.toLocaleString('zh-CN')} 部
            </span>
          )}
          {typeof series.listed_work_count === 'number' && (
            <span>
              有资源 {series.listed_work_count.toLocaleString('zh-CN')} 部
            </span>
          )}
          {series.has_nsfw_works && <span>含 18+ 作品</span>}
        </div>
        {intro && <p className={styles.entityIntro}>{intro}</p>}
      </header>

      <div className={styles.resultHead}>
        <span>作品 · 共 {workTotal.toLocaleString('zh-CN')} 部</span>
        <span>按资源更新时间排序</span>
      </div>

      {status === 'error' && (
        <p className={styles.inlineError}>{error}，下面是上一次加载的结果。</p>
      )}

      {works.length === 0 ? (
        <EmptyState
          title="这个系列还没有资源作品"
          description="可以到 kungal 原站查看完整资料。"
        />
      ) : (
        <GalgameGrid items={works} fill />
      )}

      {workTotal > PAGE_SIZE && (
        <Pagination
          page={page}
          pageSize={PAGE_SIZE}
          total={workTotal}
          pageSizeOptions={[PAGE_SIZE]}
          onPageChange={changePage}
          disabled={status === 'loading'}
          unit="部"
        />
      )}
    </div>
  );
}
