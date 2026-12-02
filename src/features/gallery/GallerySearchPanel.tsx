import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { EmptyState } from '../../components/feedback/EmptyState';
import { ErrorState } from '../../components/feedback/ErrorState';
import { Pagination } from '../../components/ui/Pagination';
import { Skeleton } from '../../components/ui/Skeleton';
import { getGalleryPosts } from './api';
import { GalleryCard } from './GalleryCard';
import type { GalleryListResult } from './types';
import styles from './gallery.module.css';

const PAGE_SIZE = 30;

export function GallerySearchPanel({ query }: { query: string }) {
  const [params, setParams] = useSearchParams();
  const page = Math.max(1, Number.parseInt(params.get('gpage') ?? '1', 10) || 1);
  const [result, setResult] = useState<GalleryListResult | null>(null);
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>(
    'loading',
  );
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const value = query.trim();
    if (!value) return;
    let cancelled = false;
    // oxlint-disable-next-line react/set-state-in-effect
    setStatus('loading');
    setError('');
    getGalleryPosts({ search: value, page, perPage: PAGE_SIZE })
      .then((data) => {
        if (cancelled) return;
        setResult(data);
        setStatus('success');
      })
      .catch((reason) => {
        if (cancelled) return;
        setError(reason instanceof Error ? reason.message : '美图搜索失败');
        setStatus('error');
      });
    return () => {
      cancelled = true;
    };
  }, [query, page, reloadKey]);

  if (!query.trim()) {
    return (
      <EmptyState
        title="输入关键词搜美图"
        description="可以搜标题、角色名、cosplayer 或系列。"
      />
    );
  }

  if (status === 'loading') {
    return (
      <div className={styles.skeletonGrid} aria-hidden="true">
        {Array.from({ length: 10 }, (_, index) => (
          <div key={index} className={styles.skeletonCard}>
            <Skeleton className={styles.skeletonThumb} />
            <Skeleton style={{ width: '80%', height: 12 }} />
          </div>
        ))}
      </div>
    );
  }

  if (status === 'error') {
    return (
      <ErrorState
        title="美图搜索没加载出来"
        message={error}
        onRetry={() => setReloadKey((value) => value + 1)}
      />
    );
  }

  if (!result || result.items.length === 0) {
    return (
      <EmptyState
        title="没有找到相关美图"
        description="换个关键词，或者到美图分类里按标签逛。"
      />
    );
  }

  return (
    <div className={styles.section}>
      <div className={styles.resultHead}>
        <span>
          共 {result.total} 帖 · 第 {result.page} 页
        </span>
      </div>
      <div className={styles.grid}>
        {result.items.map((item, index) => (
          <GalleryCard key={item.id} item={item} index={index} />
        ))}
      </div>
      <Pagination
        page={result.page}
        pageSize={result.perPage}
        total={result.total}
        pageSizeOptions={[PAGE_SIZE]}
        onPageChange={(next) => {
          const updated = new URLSearchParams(params);
          if (next > 1) updated.set('gpage', String(next));
          else updated.delete('gpage');
          setParams(updated);
        }}
        unit="帖"
      />
    </div>
  );
}
