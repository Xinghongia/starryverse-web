import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { EmptyState } from '../../components/feedback/EmptyState';
import { ErrorState } from '../../components/feedback/ErrorState';
import { Pagination } from '../../components/ui/Pagination';
import { Skeleton } from '../../components/ui/Skeleton';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { getTags } from '../../lib/galgame/api';
import type { GalgameTag } from '../../lib/galgame/types';
import styles from './galgame.module.css';
import { useGridColumns } from './useGridColumns';

const PAGE_SIZE = 24;

const TAG_KIND_LABELS: Record<string, string> = {
  content: '内容',
  meta: '元标签',
};

function normalizePage(value: string | null): number {
  const parsed = Number.parseInt(value ?? '', 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
}

function TagCard({ tag }: { tag: GalgameTag }) {
  return (
    <Link to={`/galgame/tag/${tag.id}`} className={styles.tagCard}>
      <strong>{tag.display_name}</strong>
      <small>
        {typeof tag.catalog_work_count === 'number'
          ? `${tag.catalog_work_count.toLocaleString('zh-CN')} 部作品`
          : '作品'}
        {tag.descendant_count
          ? ` · ${tag.descendant_count} 个子标签`
          : ''}
      </small>
      <span className={styles.tagBadges}>
        {tag.is_sexual && <em>18+</em>}
        {tag.tag_kind && <em>{TAG_KIND_LABELS[tag.tag_kind] ?? tag.tag_kind}</em>}
      </span>
    </Link>
  );
}

function GridSkeleton() {
  return (
    <div className={styles.grid} aria-hidden="true">
      {Array.from({ length: PAGE_SIZE }, (_, index) => (
        <div key={index} className={styles.tagCard}>
          <Skeleton style={{ width: '72%', height: 13 }} />
          <Skeleton style={{ width: '56%', height: 10 }} />
          <Skeleton style={{ width: 48, height: 14 }} />
        </div>
      ))}
    </div>
  );
}

export function GalgameTagsPage() {
  useDocumentTitle('Galgame 标签');
  const [params, setParams] = useSearchParams();
  const page = normalizePage(params.get('page'));
  const [items, setItems] = useState<GalgameTag[]>([]);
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
    void getTags(page, PAGE_SIZE)
      .then((data) => {
        if (controller.signal.aborted) return;
        setItems(data.items ?? []);
        setTotal(data.total ?? 0);
        setStatus('success');
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setError(reason instanceof Error ? reason.message : '标签加载失败');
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
          <span className={styles.kicker}>GALGAME / TAGS</span>
          <h1 className={styles.heading}>标签</h1>
          <p className={styles.subheading}>
            按题材、角色和玩法标签找作品；标签树会显示子标签数量。
          </p>
        </div>
      </header>

      <div className={styles.resultHead}>
        <span>
          {status === 'success'
            ? `共 ${total.toLocaleString('zh-CN')} 个标签`
            : '正在加载…'}
        </span>
        <span>数据来自 kungal.com，非官方接入</span>
      </div>

      {showSkeleton && <GridSkeleton />}

      {!showSkeleton && status === 'error' && (
        <ErrorState title="标签没加载出来" message={error} onRetry={reload} />
      )}

      {!showSkeleton && status === 'success' && items.length === 0 && (
        <EmptyState
          title="还没有标签"
          description="上游暂时没有返回标签，稍后再刷新看看。"
        />
      )}

      {!showSkeleton && items.length > 0 && (
        <div className={styles.grid}>
          {items.map((tag) => (
            <TagCard key={tag.id} tag={tag} />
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
