import {
  ArrowUpRight,
  Clapperboard,
  Flame,
  SlidersHorizontal,
  Sparkles,
  Star,
  Trophy,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { EmptyState } from '../../components/feedback/EmptyState';
import { ErrorState } from '../../components/feedback/ErrorState';
import { PosterGridSkeleton } from '../../components/media/PosterGridSkeleton';
import { Button } from '../../components/ui/Button';
import { Chip } from '../../components/ui/Chip';
import { CursorPagination } from '../../components/ui/CursorPagination';
import { Skeleton } from '../../components/ui/Skeleton';
import { Tabs } from '../../components/ui/Tabs';
import { formatPlayCount, formatScore } from '../../lib/format/number';
import type {
  FanqieDramaCard,
  FanqieDramaKind,
} from '../../lib/fanqie/types';
import { parsePageParam, parsePageSize } from '../search/pagination';
import { DramaGrid } from './DramaGrid';
import {
  DRAMA_SORT_OPTIONS,
  sortDramaItems,
  type DramaSort,
} from './sort';
import { useDramaPage } from './useDramaPage';
import { useDramaPool } from './useDramaPool';
import styles from './DramaBrowsePanel.module.css';

type BrowseView = 'category' | 'rank';
type RankSort = 'hot' | 'score' | 'episodes';

const VIEW_ITEMS = [
  { id: 'category', label: '分类' },
  { id: 'rank', label: '排行榜' },
];

const KIND_ITEMS: Array<{ id: FanqieDramaKind; label: string }> = [
  { id: 'video', label: '短剧' },
  { id: 'manju', label: '漫剧' },
];

const RANK_ITEMS: Array<{ id: RankSort; label: string }> = [
  { id: 'hot', label: '热播榜' },
  { id: 'score', label: '高分榜' },
  { id: 'episodes', label: '长篇榜' },
];

const CATEGORY_LIMIT = 12;
/** 12 / 24 / 30 都能被桌面 6 列和手机 3 列整除。 */
const DRAMA_PAGE_SIZES = [12, 24, 30] as const;
const DEFAULT_PAGE_SIZE = 30;

function normalizeView(value: string | null): BrowseView {
  return value === 'rank' ? 'rank' : 'category';
}

function normalizeKind(value: string | null): FanqieDramaKind {
  return value === 'manju' ? 'manju' : 'video';
}

function normalizeSort(value: string | null): DramaSort {
  return value === 'hot' || value === 'score' || value === 'episodes'
    ? value
    : 'default';
}

function normalizeRank(value: string | null): RankSort {
  return value === 'score' || value === 'episodes' ? value : 'hot';
}

function scoreOf(item: FanqieDramaCard): number {
  const value = Number(item.score);
  return Number.isFinite(value) ? value : 0;
}

function sortForRank(
  items: FanqieDramaCard[],
  rank: RankSort,
): FanqieDramaCard[] {
  const copy = [...items];
  if (rank === 'score') {
    copy.sort(
      (left, right) =>
        scoreOf(right) - scoreOf(left) ||
        right.playCount - left.playCount ||
        right.episodeCount - left.episodeCount,
    );
  } else if (rank === 'episodes') {
    copy.sort(
      (left, right) =>
        right.episodeCount - left.episodeCount ||
        right.playCount - left.playCount ||
        scoreOf(right) - scoreOf(left),
    );
  } else {
    copy.sort(
      (left, right) =>
        right.playCount - left.playCount ||
        scoreOf(right) - scoreOf(left) ||
        right.episodeCount - left.episodeCount,
    );
  }
  return copy;
}

function KindSwitch({
  kind,
  onChange,
}: {
  kind: FanqieDramaKind;
  onChange: (kind: FanqieDramaKind) => void;
}) {
  return (
    <div className={styles.kindSwitch} role="group" aria-label="短剧类型">
      {KIND_ITEMS.map((item) => (
        <button
          key={item.id}
          type="button"
          className={styles.kindButton}
          data-active={kind === item.id}
          onClick={() => onChange(item.id)}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}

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
        {Array.from({ length: 2 }, (_, row) => (
          <div key={row} className={styles.filterRow}>
            <Skeleton style={{ width: 34, height: 12, marginTop: 6 }} />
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

function CategoryView({
  kind,
  sort,
  category,
  page,
  size,
  onSort,
  onCategory,
  onKind,
  onPageChange,
  onPageSizeChange,
}: {
  kind: FanqieDramaKind;
  sort: DramaSort;
  category: string;
  page: number;
  size: number;
  onSort: (sort: DramaSort) => void;
  onCategory: (category: string) => void;
  onKind: (kind: FanqieDramaKind) => void;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
}) {
  const pageData = useDramaPage(kind, page, size);
  const [filterOpen, setFilterOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [knownCategories, setKnownCategories] = useState<string[]>([]);
  const resultsRef = useRef<HTMLDivElement>(null);

  const items = useMemo(
    () => pageData.data?.items ?? [],
    [pageData.data],
  );

  // 分类标签按翻到的页累积，翻页后不会突然消失。
  useEffect(() => {
    if (!items.length) return;
    // oxlint-disable-next-line react/set-state-in-effect
    setKnownCategories((current) => {
      const set = new Set(current);
      for (const item of items) {
        for (const name of item.categories) set.add(name);
      }
      return [...set];
    });
  }, [items]);

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect
    setKnownCategories([]);
  }, [kind]);

  const categories = knownCategories;
  const visibleCategories = useMemo(() => {
    const shown = expanded ? categories : categories.slice(0, CATEGORY_LIMIT);
    if (category && !shown.includes(category)) {
      return [...shown, category];
    }
    return shown;
  }, [categories, expanded, category]);

  const filtered = useMemo(
    () =>
      category
        ? items.filter((item) => item.categories.includes(category))
        : items,
    [items, category],
  );
  const pageItems = useMemo(
    () => sortDramaItems(filtered, sort),
    [filtered, sort],
  );
  const hasMore = pageData.data?.hasMore ?? false;
  const activeCount = (category ? 1 : 0) + (sort !== 'default' ? 1 : 0);
  const kindLabel = kind === 'manju' ? '漫剧' : '短剧';

  const resetFilters = () => {
    onSort('default');
    onCategory('');
  };

  const jumpToResults = () => {
    resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className={styles.panel}>
      <div className={styles.toolbar}>
        <KindSwitch kind={kind} onChange={onKind} />
        <div className={styles.toolbarActions}>
          <Link to="/drama/feed" className={styles.feedLink}>
            <Clapperboard size={14} />
            竖屏刷剧
          </Link>
        </div>
      </div>

      {pageData.status === 'loading' && !knownCategories.length ? (
        <FilterSkeleton />
      ) : (
        <section className={styles.filterPanel} aria-label="筛选与排序">
          <header className={styles.filterHead}>
            <div>
              <span className={styles.eyebrow}>FILTER</span>
              <h2 className={styles.filterTitle}>筛选</h2>
            </div>
            <div className={styles.filterHeadActions}>
              {activeCount > 0 && (
                <Button variant="ghost" size="sm" onClick={resetFilters}>
                  重置 {activeCount}
                </Button>
              )}
              <button
                type="button"
                className={styles.filterToggle}
                aria-expanded={filterOpen}
                onClick={() => setFilterOpen((value) => !value)}
              >
                <SlidersHorizontal size={15} />
                筛选
                {activeCount > 0 && (
                  <span className={styles.filterBadge}>{activeCount}</span>
                )}
              </button>
            </div>
          </header>

          <div className={styles.filterBody} data-open={filterOpen}>
            <div className={styles.filterRow}>
              <span className={styles.filterLabel}>排序</span>
              <div className={styles.filterOptions}>
                {DRAMA_SORT_OPTIONS.map((option) => (
                  <Chip
                    key={option.id}
                    active={sort === option.id}
                    onClick={() => onSort(option.id)}
                  >
                    {option.label}
                  </Chip>
                ))}
                <span className={styles.filterNote}>作用于整个剧集池</span>
              </div>
            </div>

            <div className={styles.filterRow}>
              <span className={styles.filterLabel}>分类</span>
              <div className={styles.filterOptions}>
                <Chip active={!category} onClick={() => onCategory('')}>
                  全部
                </Chip>
                {visibleCategories.map((name) => (
                  <Chip
                    key={name}
                    active={category === name}
                    onClick={() => onCategory(category === name ? '' : name)}
                  >
                    {name}
                  </Chip>
                ))}
                {categories.length > CATEGORY_LIMIT && (
                  <button
                    type="button"
                    className={styles.more}
                    onClick={() => setExpanded((value) => !value)}
                  >
                    {expanded
                      ? '收起'
                      : `更多 (${categories.length - CATEGORY_LIMIT})`}
                  </button>
                )}
              </div>
            </div>
          </div>
        </section>
      )}

      <div ref={resultsRef} className={styles.resultsHead}>
        <div>
          <span className={styles.kicker}>
            {kind === 'manju' ? 'MOTION COMIC' : 'SHORT PLAY'}
          </span>
          <h2>
            {category ? `「${category}」的${kindLabel}` : `${kindLabel}片库`}
          </h2>
          <p className={styles.note}>
            {pageData.status === 'ready'
              ? `第 ${page} 页 · 本页 ${items.length} 部；筛选和排序只作用于本页。`
              : '正在把剧集搬过来…'}
          </p>
        </div>
        <span className={styles.loaded}>
          {pageData.status === 'ready' ? `第 ${page} 页` : ''}
        </span>
      </div>

      {pageData.status === 'loading' && (
        <PosterGridSkeleton count={size} />
      )}

      {pageData.status === 'error' && (
        <ErrorState
          title="短剧列表暂时打不开"
          message={pageData.error}
          onRetry={pageData.reload}
        />
      )}

      {pageData.status === 'ready' && pageItems.length === 0 && (
        <EmptyState
          title={
            category ? '本页没有这个分类的剧' : '这一页暂时没有剧'
          }
          description={
            category
              ? '翻下一页看看，或者清除筛选。'
              : '往前翻一页，或者回到第一页看看。'
          }
          action={
            category && hasMore ? (
              <Button
                variant="primary"
                onClick={() => {
                  onPageChange(page + 1);
                  jumpToResults();
                }}
              >
                看下一页
              </Button>
            ) : activeCount > 0 ? (
              <Button variant="secondary" onClick={resetFilters}>
                清除筛选
              </Button>
            ) : undefined
          }
        />
      )}

      {pageData.status === 'ready' && pageItems.length > 0 && (
        <>
          <DramaGrid items={pageItems} />
          <CursorPagination
            page={page}
            pageSize={size}
            loadedCount={pageItems.length}
            hasMore={hasMore}
            pageSizeOptions={DRAMA_PAGE_SIZES}
            unit="部"
            note="可以一直往后翻；筛选和排序只作用于当前页。"
            onPageChange={(next) => {
              onPageChange(next);
              jumpToResults();
            }}
            onPageSizeChange={(next) => {
              onPageSizeChange(next);
              jumpToResults();
            }}
          />
        </>
      )}
    </div>
  );
}

function RankRow({
  entry,
  position,
}: {
  entry: FanqieDramaCard;
  position: number;
}) {
  const score = formatScore(scoreOf(entry));
  const heat = formatPlayCount(entry.playCount);
  return (
    <Link
      to={`/drama/${encodeURIComponent(entry.seriesId)}`}
      className={styles.rankRow}
    >
      <span
        className={styles.position}
        data-top={position <= 3 ? position : undefined}
      >
        {position}
      </span>
      <div className={styles.rankCover}>
        {entry.cover ? (
          <img src={entry.cover} alt="" loading="lazy" />
        ) : (
          <span>{entry.title.slice(0, 1)}</span>
        )}
        <em data-kind={entry.kind}>
          {entry.kind === 'manju' ? '漫剧' : '短剧'}
        </em>
      </div>
      <div className={styles.rankInfo}>
        <div className={styles.rankTitleRow}>
          <h3>{entry.title}</h3>
          {score && (
            <span className={styles.rankScore}>
              <Star size={10} fill="currentColor" />
              {score}
            </span>
          )}
        </div>
        <p className={styles.rankMeta}>
          {entry.categories.slice(0, 2).join(' · ') || '热播短剧'}
          {entry.episodeLabel ? ` · ${entry.episodeLabel}` : ''}
        </p>
        {entry.intro && <p className={styles.rankIntro}>{entry.intro}</p>}
        <div className={styles.rankFooter}>
          {heat && (
            <span className={styles.rankHeat}>
              <Flame size={11} />
              {heat}热度
            </span>
          )}
          {entry.followerCount > 0 && (
            <span>{formatPlayCount(entry.followerCount)}人追</span>
          )}
          {entry.episodeCount > 0 && <span>共 {entry.episodeCount} 集</span>}
        </div>
      </div>
      <ArrowUpRight size={16} className={styles.rankArrow} />
    </Link>
  );
}

function RankSkeleton() {
  return (
    <div className={styles.rankList} aria-hidden="true">
      {Array.from({ length: 8 }, (_, index) => (
        <div key={index} className={styles.rankSkeletonRow}>
          <Skeleton style={{ width: 26, height: 26 }} />
          <Skeleton className={styles.rankSkeletonCover} />
          <div className={styles.rankSkeletonInfo}>
            <Skeleton style={{ width: '42%', height: 18 }} />
            <Skeleton style={{ width: '28%', height: 11, marginTop: 8 }} />
            <Skeleton style={{ width: '82%', height: 11, marginTop: 14 }} />
          </div>
        </div>
      ))}
    </div>
  );
}

function RankView({
  kind,
  rank,
  onRank,
  onKind,
}: {
  kind: FanqieDramaKind;
  rank: RankSort;
  onRank: (rank: RankSort) => void;
  onKind: (kind: FanqieDramaKind) => void;
}) {
  const pool = useDramaPool(kind, 24);
  const [visible, setVisible] = useState(20);

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect
    setVisible(20);
  }, [kind, rank]);

  const sorted = useMemo(
    () => sortForRank(pool.data?.items ?? [], rank),
    [pool.data, rank],
  );
  const shown = sorted.slice(0, visible);
  const kindLabel = kind === 'manju' ? '漫剧' : '短剧';
  const rankLabel =
    RANK_ITEMS.find((item) => item.id === rank)?.label ?? '热播榜';

  return (
    <div className={styles.panel}>
      <div className={styles.toolbar}>
        <KindSwitch kind={kind} onChange={onKind} />
        <div className={styles.toolbarActions}>
          <Link to="/drama/feed" className={styles.feedLink}>
            <Clapperboard size={14} />
            竖屏刷剧
          </Link>
        </div>
      </div>

      <div className={styles.rankTabs}>
        {RANK_ITEMS.map((item) => (
          <button
            key={item.id}
            type="button"
            className={styles.rankTab}
            data-active={rank === item.id}
            onClick={() => onRank(item.id)}
          >
            {item.id === 'hot' && <Flame size={14} />}
            {item.id === 'score' && <Star size={14} />}
            {item.id === 'episodes' && <Trophy size={14} />}
            {item.label}
          </button>
        ))}
      </div>

      <header className={styles.resultsHead}>
        <div>
          <span className={styles.kicker}>RANKING</span>
          <h2>
            {kindLabel}
            {rankLabel}
          </h2>
          <p className={styles.note}>
            {pool.data
              ? `从 ${pool.data.total} 部热播${kindLabel}里排出来，每天看看谁在上头。`
              : '正在把榜单搬过来…'}
          </p>
        </div>
        <span className={styles.loaded}>
          {pool.status === 'ready' ? `TOP ${sorted.length}` : ''}
        </span>
      </header>

      {pool.status === 'loading' && <RankSkeleton />}

      {pool.status === 'error' && (
        <ErrorState
          title="榜单暂时打不开"
          message={pool.error}
          onRetry={pool.retry}
        />
      )}

      {pool.status === 'ready' && sorted.length === 0 && (
        <EmptyState
          title="暂时没有上榜的剧"
          description="等下一批热播剧上来，再回来看看。"
        />
      )}

      {pool.status === 'ready' && sorted.length > 0 && (
        <>
          <div className={styles.rankList}>
            {shown.map((entry, index) => (
              <RankRow
                key={entry.seriesId}
                entry={entry}
                position={index + 1}
              />
            ))}
          </div>
          <div className={styles.rankMore}>
            {visible < sorted.length ? (
              <Button
                variant="secondary"
                onClick={() => setVisible((value) => value + 20)}
              >
                <Sparkles size={14} />
                再看 20 部
              </Button>
            ) : (
              <span className={styles.end}>
                已展示全部 {sorted.length} 部
              </span>
            )}
          </div>
        </>
      )}
    </div>
  );
}

export function DramaBrowsePanel() {
  const [params, setParams] = useSearchParams();
  const view = normalizeView(params.get('dview'));
  const kind = normalizeKind(params.get('kind'));
  const sort = normalizeSort(params.get('dsort'));
  const category = params.get('dcat') ?? '';
  const rank = normalizeRank(params.get('drank'));
  const page = parsePageParam(params.get('dpage'), 1);
  const size = parsePageSize(
    params.get('dsize'),
    DRAMA_PAGE_SIZES,
    DEFAULT_PAGE_SIZE,
  );

  const update = (
    changes: Record<string, string | null>,
    options?: { replace?: boolean },
  ) => {
    const next = new URLSearchParams(params);
    next.set('type', 'drama');
    for (const [key, value] of Object.entries(changes)) {
      if (value === null || value === '') next.delete(key);
      else next.set(key, value);
    }
    setParams(next, { replace: options?.replace });
  };

  const changeView = (next: string) => {
    if (next === view) return;
    update({ dview: next });
  };

  const changeKind = (next: FanqieDramaKind) => {
    if (next === kind) return;
    update({ kind: next, dcat: null, dpage: null });
  };

  return (
    <div className={styles.panelWrap}>
      <Tabs
        items={VIEW_ITEMS}
        activeId={view}
        onChange={changeView}
        groupId="drama-browse-view"
      />

      {view === 'category' ? (
        <CategoryView
          kind={kind}
          sort={sort}
          category={category}
          page={page}
          size={size}
          onSort={(next) =>
            update({
              dsort: next === 'default' ? null : next,
              dpage: null,
            })
          }
          onCategory={(next) =>
            update({ dcat: next || null, dpage: null })
          }
          onKind={changeKind}
          onPageChange={(next) =>
            update({ dpage: next <= 1 ? null : String(next) })
          }
          onPageSizeChange={(next) =>
            update({
              dsize: next === DEFAULT_PAGE_SIZE ? null : String(next),
              dpage: null,
            })
          }
        />
      ) : (
        <RankView
          kind={kind}
          rank={rank}
          onRank={(next) => update({ drank: next === 'hot' ? null : next })}
          onKind={changeKind}
        />
      )}
    </div>
  );
}
