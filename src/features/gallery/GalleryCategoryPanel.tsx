import { Search, SlidersHorizontal } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { EmptyState } from '../../components/feedback/EmptyState';
import { ErrorState } from '../../components/feedback/ErrorState';
import { Button } from '../../components/ui/Button';
import { Chip } from '../../components/ui/Chip';
import { Pagination } from '../../components/ui/Pagination';
import { Skeleton } from '../../components/ui/Skeleton';
import { Tabs } from '../../components/ui/Tabs';
import { getGalleryPosts, getGalleryTaxonomy } from './api';
import { GalleryCard } from './GalleryCard';
import type {
  GalleryListResult,
  GalleryTaxonomy,
  GalleryTerm,
} from './types';
import styles from './gallery.module.css';

const RANGES = [
  { id: 'last24hours', label: '24 小时' },
  { id: 'last7days', label: '7 天' },
  { id: 'last30days', label: '30 天' },
];

const PAGE_SIZE = 30;

function GridSkeleton() {
  return (
    <div className={styles.skeletonGrid} aria-hidden="true">
      {Array.from({ length: 12 }, (_, index) => (
        <div key={index} className={styles.skeletonCard}>
          <Skeleton className={styles.skeletonThumb} />
          <Skeleton style={{ width: '80%', height: 12 }} />
        </div>
      ))}
    </div>
  );
}

function TermOptions({ terms }: { terms: GalleryTerm[] }) {
  return (
    <>
      {terms.map((term) => (
        <option key={`${term.kind}:${term.id}`} value={term.id}>
          {term.name}（{term.count}）
        </option>
      ))}
    </>
  );
}

export function GalleryCategoryPanel() {
  const [params, setParams] = useSearchParams();
  const view = params.get('gv') === 'popular' ? 'popular' : 'latest';
  const range = RANGES.some((item) => item.id === params.get('gr'))
    ? (params.get('gr') as string)
    : 'last24hours';
  const category = params.get('gc') ?? '';
  const tag = params.get('gt') ?? '';
  const search = params.get('gq') ?? '';
  const page = Math.max(1, Number.parseInt(params.get('gpage') ?? '1', 10) || 1);
  const [input, setInput] = useState(search);
  const [result, setResult] = useState<GalleryListResult | null>(null);
  const [taxonomy, setTaxonomy] = useState<GalleryTaxonomy | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const patch = useCallback(
    (changes: Record<string, string | null>) => {
      const next = new URLSearchParams(params);
      for (const [key, value] of Object.entries(changes)) {
        if (!value) next.delete(key);
        else next.set(key, value);
      }
      setParams(next);
    },
    [params, setParams],
  );

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect
    setInput(search);
  }, [search]);

  useEffect(() => {
    let cancelled = false;
    getGalleryTaxonomy()
      .then((data) => {
        if (!cancelled) setTaxonomy(data);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    // oxlint-disable-next-line react/set-state-in-effect
    setLoading(true);
    setError('');
    const task =
      view === 'popular'
        ? getGalleryPosts({ sort: 'popular', range })
        : getGalleryPosts({
            page,
            perPage: PAGE_SIZE,
            category: category ? Number(category) : undefined,
            tag: tag ? Number(tag) : undefined,
            search: search || undefined,
          });
    task
      .then((data) => {
        if (!cancelled) setResult(data);
      })
      .catch((reason) => {
        if (!cancelled) {
          setError(reason instanceof Error ? reason.message : '美图加载失败');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [view, range, page, category, tag, search]);

  const submitSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    patch({ gq: input.trim() || null, gpage: null });
  };

  const activeTerm = (() => {
    if (!taxonomy) return '';
    if (category) {
      const all = [
        ...taxonomy.types,
        ...taxonomy.series,
        ...taxonomy.cosplayers,
      ];
      return all.find((term) => String(term.id) === category)?.name ?? '';
    }
    if (tag) {
      return taxonomy.tags.find((term) => String(term.id) === tag)?.name ?? '';
    }
    return '';
  })();

  return (
    <div className={styles.section}>
      <Tabs
        items={[
          { id: 'latest', label: '最新' },
          { id: 'popular', label: '热榜' },
        ]}
        activeId={view}
        onChange={(next) =>
          patch({
            gv: next === 'popular' ? 'popular' : null,
            gpage: null,
          })
        }
        groupId="gallery-browse"
      />

      {view === 'popular' ? (
        <div className={styles.toolbar}>
          <span className={styles.toolbarLabel}>时间范围</span>
          <div className={styles.chips}>
            {RANGES.map((item) => (
              <Chip
                key={item.id}
                active={range === item.id}
                onClick={() => patch({ gr: item.id })}
              >
                {item.label}
              </Chip>
            ))}
          </div>
        </div>
      ) : (
        <form className={styles.toolbar} onSubmit={submitSearch}>
          <span className={styles.toolbarLabel}>
            <SlidersHorizontal size={13} /> 筛选
          </span>
          <select
            className={styles.select}
            value={category}
            onChange={(event) =>
              patch({ gc: event.target.value || null, gpage: null })
            }
            aria-label="按分类筛选"
          >
            <option value="">全部分类</option>
            {taxonomy && (
              <>
                <optgroup label="内容类型">
                  <TermOptions terms={taxonomy.types} />
                </optgroup>
                <optgroup label="游戏 / 动漫">
                  <TermOptions terms={taxonomy.series} />
                </optgroup>
                <optgroup label="cosplayer">
                  <TermOptions terms={taxonomy.cosplayers} />
                </optgroup>
              </>
            )}
          </select>
          <select
            className={styles.select}
            value={tag}
            onChange={(event) =>
              patch({ gt: event.target.value || null, gpage: null })
            }
            aria-label="按标签筛选"
          >
            <option value="">全部标签</option>
            {taxonomy && <TermOptions terms={taxonomy.tags} />}
          </select>
          <input
            className={styles.searchInput}
            value={input}
            onChange={(event) => setInput(event.target.value)}
            placeholder="搜标题、角色或 cosplayer"
            aria-label="搜索美图"
          />
          <Button type="submit" variant="secondary" size="sm">
            <Search size={13} />
            搜索
          </Button>
          {(category || tag || search) && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() =>
                patch({ gc: null, gt: null, gq: null, gpage: null })
              }
            >
              清除筛选
            </Button>
          )}
        </form>
      )}

      <div className={styles.resultHead}>
        <span>
          {loading
            ? '正在加载…'
            : view === 'popular'
              ? `热榜 ${RANGES.find((item) => item.id === range)?.label ?? ''}`
              : `共 ${result?.total ?? 0} 帖${
                  activeTerm ? ` · ${activeTerm}` : ''
                }${search ? ` · 搜索「${search}」` : ''}`}
        </span>
        {view === 'popular' && (
          <span>按上游浏览量排序，最多 50 条</span>
        )}
      </div>

      {loading && <GridSkeleton />}

      {!loading && error && (
        <ErrorState
          title="美图没加载出来"
          message={error}
          onRetry={() => patch({ gpage: null })}
        />
      )}

      {!loading && !error && result && result.items.length === 0 && (
        <EmptyState
          title="没有找到"
          description="换个分类、标签或关键词试试。"
        />
      )}

      {!loading && !error && result && result.items.length > 0 && (
        <div className={styles.grid}>
          {result.items.map((item, index) => (
            <GalleryCard key={item.id} item={item} index={index} />
          ))}
        </div>
      )}

      {!loading && !error && result && view === 'latest' && result.total > 0 && (
        <Pagination
          page={result.page}
          pageSize={result.perPage}
          total={result.total}
          pageSizeOptions={[PAGE_SIZE]}
          onPageChange={(next) => patch({ gpage: String(next) })}
          unit="帖"
        />
      )}
    </div>
  );
}
