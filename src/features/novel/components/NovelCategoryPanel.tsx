import { SlidersHorizontal, Sparkles } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { EmptyState } from '../../../components/feedback/EmptyState';
import { ErrorState } from '../../../components/feedback/ErrorState';
import { Chip } from '../../../components/ui/Chip';
import { Skeleton } from '../../../components/ui/Skeleton';
import { CursorPagination } from '../../../components/ui/CursorPagination';
import { getCategories, getGuessFeed } from '../../../lib/fanqie/api';
import type {
  FanqieCategories,
  FanqieSearchItem,
} from '../../../lib/fanqie/types';
import { NovelBookGrid } from '../NovelBookGrid';
import { NovelGridSkeleton } from '../NovelGridSkeleton';
import { NOVEL_SORT_OPTIONS, sortNovelItems, type NovelSort } from '../sort';
import { useNovelResults } from '../hooks/useNovelResults';
import { useAudioFiller } from '../../audio/useAudioFiller';
import styles from './NovelCategoryPanel.module.css';

const TAG_LIMIT = 8;

// 分类标签对所有频道是同一份；缓存后切小说/听书不会先闪骨架屏。
let categoriesCache: FanqieCategories | null = null;
let categoriesPromise: Promise<FanqieCategories> | null = null;

function loadCategories(): Promise<FanqieCategories> {
  if (categoriesCache) return Promise.resolve(categoriesCache);
  if (!categoriesPromise) {
    categoriesPromise = getCategories(1)
      .then((result) => {
        categoriesCache = result;
        return result;
      })
      .finally(() => {
        categoriesPromise = null;
      });
  }
  return categoriesPromise;
}

/** 频道切换时先把筛选区的高度占住，标签加载完再换成真内容。 */
function FilterSkeleton() {
  return (
    <section className={styles.filterPanel} aria-hidden="true">
      <header className={styles.filterHead}>
        <div>
          <Skeleton style={{ width: 54, height: 9 }} />
          <Skeleton style={{ width: 84, height: 20, marginTop: 6 }} />
        </div>
      </header>
      <div className={styles.filterBody}>
        {Array.from({ length: 4 }, (_, row) => (
          <div key={row} className={styles.filterRow}>
            <Skeleton
              style={{ width: 34, height: 12, marginTop: 6 }}
            />
            <div className={styles.filterOptions}>
              {Array.from({ length: 6 }, (_, chip) => (
                <Skeleton
                  key={chip}
                  style={{
                    width: chip % 3 === 0 ? 66 : 52,
                    height: 26,
                    borderRadius: 999,
                  }}
                />
              ))}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

export function NovelCategoryPanel({
  tag,
  page,
  size,
  sort,
  tabType = 3,
  audio = false,
  defaultTag,
  onTagChange,
  onPageChange,
  onPageSizeChange,
  onSortChange,
}: {
  tag: string;
  page: number;
  size: number;
  sort: NovelSort;
  /** 2 = 听书，3 = 书籍。 */
  tabType?: number;
  audio?: boolean;
  /** 没有 tag 时优先选中的标签，不存在则退回第一个。 */
  defaultTag?: string;
  onTagChange: (tag: string, options?: { replace?: boolean }) => void;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
  onSortChange: (sort: NovelSort) => void;
}) {
  const [categories, setCategories] = useState<FanqieCategories | null>(
    () => categoriesCache,
  );
  const [categoryError, setCategoryError] = useState('');
  const [categoryReload, setCategoryReload] = useState(0);
  const [filterOpen, setFilterOpen] = useState(false);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [fillerBooks, setFillerBooks] = useState<FanqieSearchItem[]>([]);
  const resultsRef = useRef<HTMLDivElement>(null);
  const fillRef = useRef({
    loading: false,
    seen: new Set<string>(),
    offset: 0,
  });
  // tab_type=3 是「书籍」，2 是「听书」；听书条目没有字数。
  const results = useNovelResults(tag, page, size, Boolean(tag), tabType);
  const {
    fillers: audioFillers,
    fill: fillAudio,
    reset: resetAudio,
  } = useAudioFiller();

  useEffect(() => {
    // 已有缓存时直接渲染真实筛选，不再经历骨架屏的高度变化。
    if (categoriesCache && categoryReload === 0) return;
    let cancelled = false;
    // oxlint-disable-next-line react/set-state-in-effect
    setCategoryError('');
    loadCategories()
      .then((result) => {
        if (!cancelled) setCategories(result);
      })
      .catch((reason: unknown) => {
        if (cancelled) return;
        setCategoryError(
          reason instanceof Error ? reason.message : '分类标签加载失败',
        );
      });
    return () => {
      cancelled = true;
    };
  }, [categoryReload]);

  useEffect(() => {
    if (tag || !categories) return;
    const tiles = categories.groups.flatMap((group) => group.tiles);
    const preferred = defaultTag
      ? tiles.find((tile) => tile.name === defaultTag)
      : undefined;
    const first = preferred ?? tiles[0];
    if (first) onTagChange(first.name, { replace: true });
  }, [tag, categories, defaultTag, onTagChange]);

  const sorted = useMemo(
    () => sortNovelItems(results.items, sort),
    [results.items, sort],
  );

  useEffect(() => {
    // 换页、换标签、换排序或换频道后，上一页的补位书不再使用。
    // oxlint-disable-next-line react/set-state-in-effect
    setFillerBooks([]);
    fillRef.current = {
      loading: false,
      seen: new Set(results.items.map((item) => item.id)),
      offset: 0,
    };
    if (audio) resetAudio(results.items.map((item) => item.id));
  }, [results.items, tag, page, size, sort, audio, resetAudio]);

  const fillMissing = useCallback(
    async (missing: number) => {
      if (audio) {
        await fillAudio(
          missing,
          results.items.map((item) => item.id),
        );
        return;
      }
      if (fillRef.current.loading) return;
      fillRef.current.loading = true;
      try {
        const result = await getGuessFeed(fillRef.current.offset, 1);
        fillRef.current.offset = result.nextOffset;
        const fresh = result.books
          .filter((book) => !fillRef.current.seen.has(book.id))
          .slice(0, missing);
        for (const book of fresh) fillRef.current.seen.add(book.id);
        if (fresh.length) {
          setFillerBooks((previous) => [...previous, ...fresh]);
        }
      } catch {
        // 补位失败就留白，不影响本页正文。
      } finally {
        fillRef.current.loading = false;
      }
    },
    [audio, fillAudio, results.items],
  );

  const chooseTag = (name: string) => {
    if (name === tag) return;
    onTagChange(name);
    resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className={styles.panel}>
      {categoryError && !categories && (
        <ErrorState
          title="分类标签暂时打不开"
          message={categoryError}
          onRetry={() => setCategoryReload((value) => value + 1)}
        />
      )}

      {!categories && !categoryError && <FilterSkeleton />}

      {categories && (
        <section className={styles.filterPanel} aria-label="筛选与排序">
          <header className={styles.filterHead}>
            <div>
              <span className={styles.eyebrow}>FILTER</span>
              <h2 className={styles.filterTitle}>筛选</h2>
            </div>
            <div className={styles.filterHeadActions}>
              <button
                type="button"
                className={styles.filterToggle}
                aria-expanded={filterOpen}
                onClick={() => setFilterOpen((value) => !value)}
              >
                <SlidersHorizontal size={15} />
                筛选
                {tag && <span className={styles.filterBadge}>1</span>}
              </button>
            </div>
          </header>

          <div className={styles.filterBody} data-open={filterOpen}>
            <div className={styles.filterRow}>
              <span className={styles.filterLabel}>排序</span>
              <div className={styles.filterOptions}>
                {NOVEL_SORT_OPTIONS.filter(
                  (option) => !audio || option.id !== 'word',
                ).map((option) => (
                  <Chip
                    key={option.id}
                    active={sort === option.id}
                    onClick={() => onSortChange(option.id)}
                  >
                    {option.label}
                  </Chip>
                ))}
                <span className={styles.filterNote}>只排当前页</span>
              </div>
            </div>

            {categories.groups.map((group) => {
              const isExpanded = expanded[group.value] ?? false;
              let tiles = isExpanded
                ? group.tiles
                : group.tiles.slice(0, TAG_LIMIT);
              const selectedTile = group.tiles.find((tile) => tile.name === tag);
              if (
                selectedTile &&
                !tiles.some((tile) => tile.name === selectedTile.name)
              ) {
                tiles = [...tiles, selectedTile];
              }
              return (
                <div key={group.value} className={styles.filterRow}>
                  <span className={styles.filterLabel}>{group.name}</span>
                  <div className={styles.filterOptions}>
                    {tiles.map((tile) => (
                      <Chip
                        key={`${group.value}-${tile.id}-${tile.name}`}
                        active={tile.name === tag}
                        onClick={() => chooseTag(tile.name)}
                      >
                        {tile.hot && <Sparkles size={11} />}
                        {tile.name}
                      </Chip>
                    ))}
                    {group.tiles.length > TAG_LIMIT && (
                      <button
                        type="button"
                        className={styles.more}
                        onClick={() =>
                          setExpanded((current) => ({
                            ...current,
                            [group.value]: !isExpanded,
                          }))
                        }
                      >
                        {isExpanded
                          ? '收起'
                          : `更多 (${group.tiles.length - TAG_LIMIT})`}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      <div ref={resultsRef} className={styles.resultsHead}>
        <div>
          <span className={styles.kicker}>TAG BOOKS</span>
          <h2>
            {audio
              ? tag
                ? `「${tag}」的听书`
                : '挑一个标签听书'
              : tag
                ? `「${tag}」的书籍`
                : '挑一个标签看书籍'}
          </h2>
          <p className={styles.note}>
            番茄按标签搜索，没有分类总数；页码按每页条数估算，排序只作用于当前页。
          </p>
        </div>
        <span className={styles.loaded}>
          {results.status === 'success'
            ? `第 ${page} 页 · 本页 ${sorted.length} 本`
            : results.status === 'loading'
              ? '正在翻书…'
              : ''}
        </span>
      </div>

      {results.status === 'loading' && (
        <NovelGridSkeleton count={Math.max(24, size)} />
      )}

      {results.status === 'error' && (
        <ErrorState
          title="这个标签的书籍没加载出来"
          message={results.error?.message}
          onRetry={results.reload}
        />
      )}

      {results.status === 'success' && sorted.length === 0 && (
        <EmptyState
          title={audio ? '这个标签暂时没有听书' : '这个标签暂时没有书'}
          description="换一个标签，或者直接去搜索书名。"
        />
      )}

      {results.status === 'success' && sorted.length > 0 && (
        <>
          <NovelBookGrid
            books={audio ? [...sorted, ...audioFillers] : [...sorted, ...fillerBooks]}
            fill
            onMissing={fillMissing}
          />
          <CursorPagination
            page={page}
            pageSize={size}
            loadedCount={sorted.length}
            hasMore={results.hasMore}
            onPageChange={onPageChange}
            onPageSizeChange={onPageSizeChange}
          />
        </>
      )}
    </div>
  );
}
