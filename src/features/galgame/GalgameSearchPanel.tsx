import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { EmptyState } from '../../components/feedback/EmptyState';
import { ErrorState } from '../../components/feedback/ErrorState';
import { Button } from '../../components/ui/Button';
import { Chip } from '../../components/ui/Chip';
import { Pagination } from '../../components/ui/Pagination';
import { Skeleton } from '../../components/ui/Skeleton';
import { searchWorks } from '../../lib/galgame/api';
import type { GalgameListPage } from '../../lib/galgame/types';
import { GalgameGrid } from './GalgameGrid';
import styles from './galgame.module.css';

const PAGE_SIZE = 24;
const PREVIEW_SIZE = 6;

const SORTS = [
  { id: 'relevance_desc', label: '相关度' },
  { id: 'popularity_desc', label: '人气' },
  { id: 'released_desc', label: '发售最新' },
  { id: 'updated_desc', label: '资料更新' },
] as const;

type SearchSort = (typeof SORTS)[number]['id'];

function normalizeSort(value: string | null): SearchSort {
  return SORTS.some((item) => item.id === value)
    ? (value as SearchSort)
    : 'relevance_desc';
}

function normalizePage(value: string | null): number {
  const parsed = Number.parseInt(value ?? '', 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
}

function SearchSkeleton({ count }: { count: number }) {
  return (
    <div className={styles.skeletonGrid} aria-hidden="true">
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className={styles.skeletonCard}>
          <Skeleton className={styles.skeletonThumb} />
          <Skeleton style={{ width: '82%', height: 12 }} />
          <Skeleton style={{ width: '56%', height: 10 }} />
        </div>
      ))}
    </div>
  );
}

export function GalgameSearchPanel({
  query,
  preview = false,
}: {
  query: string;
  preview?: boolean;
}) {
  const [params, setParams] = useSearchParams();
  const page = preview ? 1 : normalizePage(params.get('gspage'));
  const sort = preview ? 'relevance_desc' : normalizeSort(params.get('gssort'));
  const [result, setResult] = useState<GalgameListPage | null>(null);
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>(
    'loading',
  );
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const value = query.trim();
    if (!value) return;
    const controller = new AbortController();
    // oxlint-disable-next-line react/set-state-in-effect
    setStatus('loading');
    setError('');
    void searchWorks({
      q: value,
      page,
      limit: preview ? PREVIEW_SIZE : PAGE_SIZE,
      sort,
    })
      .then((data) => {
        if (controller.signal.aborted) return;
        setResult(data);
        setStatus('success');
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setError(reason instanceof Error ? reason.message : 'Galgame 搜索失败');
        setStatus('error');
      });
    return () => controller.abort();
  }, [query, page, sort, preview, reloadKey]);

  const patch = useCallback(
    (changes: Record<string, string | null>) => {
      const next = new URLSearchParams(params);
      for (const [key, value] of Object.entries(changes)) {
        if (value === null || value === '') next.delete(key);
        else next.set(key, value);
      }
      setParams(next);
    },
    [params, setParams],
  );

  const reload = useCallback(() => {
    setReloadKey((value) => value + 1);
  }, []);

  if (!query.trim()) {
    return (
      <EmptyState
        title="输入关键词搜 Galgame"
        description="可以搜作品名、会社名或标签。"
      />
    );
  }

  const totalPages = result
    ? Math.max(1, Math.ceil(result.total / PAGE_SIZE))
    : 0;

  return (
    <section className={styles.searchSection}>
      <div className={styles.resultHead}>
        <span>
          {status === 'loading'
            ? '正在搜索…'
            : result
              ? `共 ${result.total.toLocaleString('zh-CN')} 部作品${
                  !preview && totalPages ? ` · 第 ${page} / ${totalPages} 页` : ''
                }`
              : ''}
        </span>
        {preview ? (
          <Link
            to={`/search?scope=galgame&q=${encodeURIComponent(query.trim())}`}
            className={styles.moreLink}
          >
            只看 Galgame
            <ChevronRight size={13} />
          </Link>
        ) : (
          <span>数据来自 kungal.com，非官方接入</span>
        )}
      </div>

      {!preview && (
        <div className={styles.toolbar}>
          <span className={styles.toolbarLabel}>排序</span>
          {SORTS.map((item) => (
            <Chip
              key={item.id}
              active={item.id === sort}
              onClick={() =>
                patch({
                  gssort: item.id === 'relevance_desc' ? null : item.id,
                  gspage: null,
                })
              }
            >
              {item.label}
            </Chip>
          ))}
        </div>
      )}

      {status === 'loading' && (
        <SearchSkeleton count={preview ? PREVIEW_SIZE : PAGE_SIZE} />
      )}

      {status === 'error' && (
        <ErrorState
          title="Galgame 搜索没加载出来"
          message={error}
          onRetry={reload}
        />
      )}

      {status === 'success' && result && result.items.length === 0 && (
        <EmptyState
          title={`没有找到「${query.trim()}」相关的 Galgame`}
          description="换个更短的作品名或会社名试试。"
          action={
            <Button variant="secondary" onClick={reload}>
              重试
            </Button>
          }
        />
      )}

      {status === 'success' && result && result.items.length > 0 && (
        <>
          <GalgameGrid items={result.items} fill />
          {!preview && result.total > PAGE_SIZE && (
            <Pagination
              page={page}
              pageSize={PAGE_SIZE}
              total={result.total}
              pageSizeOptions={[PAGE_SIZE]}
              onPageChange={(next) => patch({ gspage: String(next) })}
              unit="部"
            />
          )}
        </>
      )}
    </section>
  );
}
