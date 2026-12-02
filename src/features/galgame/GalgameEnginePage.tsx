import { ChevronLeft } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { EmptyState } from '../../components/feedback/EmptyState';
import { ErrorState } from '../../components/feedback/ErrorState';
import { Pagination } from '../../components/ui/Pagination';
import { Skeleton } from '../../components/ui/Skeleton';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { getEngine, getEngineWorks } from '../../lib/galgame/api';
import type {
  GalgameEngine,
  GalgameWorkSummary,
} from '../../lib/galgame/types';
import { GalgameGrid } from './GalgameGrid';
import styles from './galgame.module.css';

const PAGE_SIZE = 24;

function normalizePage(value: string | null): number {
  const parsed = Number.parseInt(value ?? '', 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
}

export function GalgameEnginePage() {
  const { id = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const page = normalizePage(params.get('page'));
  const [engine, setEngine] = useState<GalgameEngine | null>(null);
  const [works, setWorks] = useState<GalgameWorkSummary[]>([]);
  const [workTotal, setWorkTotal] = useState(0);
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>(
    'loading',
  );
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  useDocumentTitle(engine ? engine.display_name : 'Galgame 引擎');

  useEffect(() => {
    const controller = new AbortController();
    // oxlint-disable-next-line react/set-state-in-effect
    setStatus('loading');
    setError('');
    void Promise.all([getEngine(id), getEngineWorks(id, page, PAGE_SIZE)])
      .then(([engineData, workData]) => {
        if (controller.signal.aborted) return;
        setEngine(engineData);
        setWorks(workData.items ?? []);
        setWorkTotal(workData.total ?? 0);
        setStatus('success');
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setError(reason instanceof Error ? reason.message : '引擎加载失败');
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

  if (status === 'loading' && !engine) {
    return (
      <div>
        <Skeleton style={{ width: 120, height: 18, marginBottom: 18 }} />
        <Skeleton style={{ width: 240, height: 32, marginBottom: 12 }} />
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

  if (status === 'error' && !engine) {
    return (
      <div>
        <Link to="/galgame/engines" className={styles.backLink}>
          <ChevronLeft size={14} />
          返回引擎列表
        </Link>
        <ErrorState title="引擎没加载出来" message={error} onRetry={reload} />
      </div>
    );
  }

  if (!engine) return null;

  return (
    <div>
      <Link to="/galgame/engines" className={styles.backLink}>
        <ChevronLeft size={14} />
        返回引擎列表
      </Link>

      <header className={styles.tagHead}>
        <span className={styles.workKicker}>GALGAME / ENGINE</span>
        <h1 className={styles.entityTitle}>{engine.display_name}</h1>
        <div className={styles.entityMeta}>
          {typeof engine.catalog_work_count === 'number' && (
            <span>
              {engine.catalog_work_count.toLocaleString('zh-CN')} 部作品
            </span>
          )}
          {engine.catalog_rater_count ? (
            <span>
              {engine.catalog_rater_count.toLocaleString('zh-CN')} 人评分
            </span>
          ) : null}
          {engine.aliases && engine.aliases.length > 0 && (
            <span>别名：{engine.aliases.join('、')}</span>
          )}
        </div>
        {engine.description && (
          <p className={styles.entityIntro}>{engine.description}</p>
        )}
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
          title="这个引擎还没有资源作品"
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
