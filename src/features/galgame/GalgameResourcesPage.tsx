import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { EmptyState } from '../../components/feedback/EmptyState';
import { ErrorState } from '../../components/feedback/ErrorState';
import { Chip } from '../../components/ui/Chip';
import { Pagination } from '../../components/ui/Pagination';
import { Skeleton } from '../../components/ui/Skeleton';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { formatCommentTime } from '../../lib/format/date';
import { getResources } from '../../lib/galgame/api';
import type { GalgameResource } from '../../lib/galgame/types';
import styles from './galgame.module.css';
import { languageLabel, platformLabel, resourceTypeLabel } from './work';

const PAGE_SIZE = 24;

const SORTS = [
  { id: 'created_desc', label: '最新发布' },
  { id: 'download_desc', label: '下载最多' },
] as const;

type SortId = (typeof SORTS)[number]['id'];
type StateId = '' | 'valid' | 'expired';

function normalizeSort(value: string | null): SortId {
  return value === 'download_desc' ? 'download_desc' : 'created_desc';
}

function normalizeState(value: string | null): StateId {
  return value === 'valid' || value === 'expired' ? value : '';
}

function normalizePage(value: string | null): number {
  const parsed = Number.parseInt(value ?? '', 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
}

function timeText(value: string): string {
  const timestamp = new Date(value).getTime();
  return Number.isFinite(timestamp) ? formatCommentTime(timestamp) : '';
}

function ResourceRow({ resource }: { resource: GalgameResource }) {
  const work = resource.work;
  const cover = work?.cover?.url || '';
  const expired = resource.state === 'expired';
  const meta = [
    resourceTypeLabel(resource.resource_type),
    resource.resource_platforms.map(platformLabel).join(' / '),
    resource.resource_languages.map(languageLabel).join(' / '),
    resource.provider_names.join(' / '),
    resource.size,
    `${resource.download_count} 次下载`,
    timeText(resource.updated_at),
  ].filter(Boolean);

  return (
    <Link
      to={`/galgame/resource/${resource.id}`}
      className={styles.resourceListItem}
    >
      <span className={styles.resourceListCover}>
        {cover ? (
          <img src={cover} alt="" loading="lazy" />
        ) : (
          <em>G</em>
        )}
      </span>
      <span className={styles.resourceListMain}>
        <strong>
          {work?.display_name || resource.title || '资源'}
          {resource.version_label ? ` · ${resource.version_label}` : ''}
        </strong>
        <small>{meta.join(' · ')}</small>
      </span>
      <span className={expired ? styles.stateExpired : styles.stateValid}>
        {expired ? '已失效' : '可用'}
      </span>
    </Link>
  );
}

export function GalgameResourcesPage() {
  useDocumentTitle('Galgame 资源');
  const [params, setParams] = useSearchParams();
  const sort = normalizeSort(params.get('sort'));
  const state = normalizeState(params.get('state'));
  const page = normalizePage(params.get('page'));
  const [items, setItems] = useState<GalgameResource[]>([]);
  const [total, setTotal] = useState(0);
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
    void getResources({
      page,
      limit: PAGE_SIZE,
      sort,
      state: state || undefined,
    })
      .then((data) => {
        if (controller.signal.aborted) return;
        setItems(data.items ?? []);
        setTotal(data.total ?? 0);
        setStatus('success');
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setError(reason instanceof Error ? reason.message : '资源加载失败');
        setStatus('error');
      });
    return () => controller.abort();
  }, [page, sort, state, reloadKey]);

  const reload = useCallback(() => {
    setReloadKey((value) => value + 1);
  }, []);

  const patch = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(changes)) {
      if (value === null || value === '') next.delete(key);
      else next.set(key, value);
    }
    setParams(next);
  };

  const showSkeleton = status === 'loading' && items.length === 0;

  return (
    <div>
      <header className={styles.masthead}>
        <div>
          <span className={styles.kicker}>GALGAME / RESOURCES</span>
          <h1 className={styles.heading}>资源</h1>
          <p className={styles.subheading}>
            全站下载资源流，按发布时间或下载量排序；失效资源会标出来。
          </p>
        </div>
      </header>

      <div className={styles.toolbar}>
        <span className={styles.toolbarLabel}>排序</span>
        {SORTS.map((item) => (
          <Chip
            key={item.id}
            active={item.id === sort}
            onClick={() =>
              patch({
                sort: item.id === 'created_desc' ? null : item.id,
                page: null,
              })
            }
          >
            {item.label}
          </Chip>
        ))}
        <span className={styles.toolbarLabel}>状态</span>
        {[
          { id: '' as StateId, label: '全部' },
          { id: 'valid' as StateId, label: '可用' },
          { id: 'expired' as StateId, label: '已失效' },
        ].map((item) => (
          <Chip
            key={item.id || 'all'}
            active={item.id === state}
            onClick={() =>
              patch({ state: item.id || null, page: null })
            }
          >
            {item.label}
          </Chip>
        ))}
      </div>

      <div className={styles.resultHead}>
        <span>
          {status === 'success'
            ? `共 ${total.toLocaleString('zh-CN')} 个资源`
            : '正在加载…'}
        </span>
        <span>数据来自 kungal.com，非官方接入</span>
      </div>

      {showSkeleton && (
        <div className={styles.resourceList} aria-hidden="true">
          {Array.from({ length: 6 }, (_, index) => (
            <div key={index} className={styles.resourceListItem}>
              <Skeleton style={{ width: 44, height: 58, borderRadius: 4 }} />
              <div style={{ flex: 1 }}>
                <Skeleton style={{ width: '42%', height: 13 }} />
                <Skeleton
                  style={{ width: '70%', height: 10, marginTop: 8 }}
                />
              </div>
            </div>
          ))}
        </div>
      )}

      {!showSkeleton && status === 'error' && (
        <ErrorState title="资源没加载出来" message={error} onRetry={reload} />
      )}

      {!showSkeleton && status === 'success' && items.length === 0 && (
        <EmptyState
          title="没有找到资源"
          description="换个状态或稍后再刷新看看。"
        />
      )}

      {!showSkeleton && items.length > 0 && (
        <div className={styles.resourceList}>
          {items.map((resource) => (
            <ResourceRow key={resource.id} resource={resource} />
          ))}
        </div>
      )}

      {!showSkeleton && status === 'success' && total > PAGE_SIZE && (
        <Pagination
          page={page}
          pageSize={PAGE_SIZE}
          total={total}
          pageSizeOptions={[PAGE_SIZE]}
          onPageChange={(next) => patch({ page: String(next) })}
          unit="个"
        />
      )}
    </div>
  );
}
