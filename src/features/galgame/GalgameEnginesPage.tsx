import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { EmptyState } from '../../components/feedback/EmptyState';
import { ErrorState } from '../../components/feedback/ErrorState';
import { Pagination } from '../../components/ui/Pagination';
import { Skeleton } from '../../components/ui/Skeleton';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { getEngines } from '../../lib/galgame/api';
import type { GalgameEngine } from '../../lib/galgame/types';
import styles from './galgame.module.css';
import { useGridColumns } from './useGridColumns';

const PAGE_SIZE = 24;

function normalizePage(value: string | null): number {
  const parsed = Number.parseInt(value ?? '', 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
}

function EngineCard({ engine }: { engine: GalgameEngine }) {
  return (
    <Link to={`/galgame/engine/${engine.id}`} className={styles.tagCard}>
      <strong>{engine.display_name}</strong>
      <small>
        {typeof engine.catalog_work_count === 'number'
          ? `${engine.catalog_work_count.toLocaleString('zh-CN')} 部作品`
          : '引擎'}
        {engine.catalog_rater_count
          ? ` · ${engine.catalog_rater_count.toLocaleString('zh-CN')} 人评分`
          : ''}
      </small>
      {engine.aliases && engine.aliases.length > 0 && (
        <span className={styles.tagBadges}>
          <em>{engine.aliases.slice(0, 2).join(' / ')}</em>
        </span>
      )}
    </Link>
  );
}

export function GalgameEnginesPage() {
  useDocumentTitle('Galgame 引擎');
  const [params, setParams] = useSearchParams();
  const page = normalizePage(params.get('page'));
  const [items, setItems] = useState<GalgameEngine[]>([]);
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
    void getEngines(page, PAGE_SIZE)
      .then((data) => {
        if (controller.signal.aborted) return;
        setItems(data.items ?? []);
        setTotal(data.total ?? 0);
        setStatus('success');
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setError(reason instanceof Error ? reason.message : '引擎加载失败');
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
          <span className={styles.kicker}>GALGAME / ENGINES</span>
          <h1 className={styles.heading}>引擎</h1>
          <p className={styles.subheading}>
            按游戏引擎浏览作品，例如 Ren'Py、Kirikiri 和 RPG Maker。
          </p>
        </div>
      </header>

      <div className={styles.resultHead}>
        <span>
          {status === 'success'
            ? `共 ${total.toLocaleString('zh-CN')} 个引擎`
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
        <ErrorState title="引擎没加载出来" message={error} onRetry={reload} />
      )}

      {!showSkeleton && status === 'success' && items.length === 0 && (
        <EmptyState title="还没有引擎" description="上游暂时没有返回引擎。" />
      )}

      {!showSkeleton && items.length > 0 && (
        <div className={styles.grid}>
          {items.map((engine) => (
            <EngineCard key={engine.id} engine={engine} />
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
