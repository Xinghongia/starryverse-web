import clsx from 'clsx';
import { ChevronRight, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { EmptyState } from '../../components/feedback/EmptyState';
import { ErrorState } from '../../components/feedback/ErrorState';
import motion from '../../components/motion/Stagger.module.css';
import { staggerStyle } from '../../components/motion/stagger';
import { Chip } from '../../components/ui/Chip';
import { CursorPagination } from '../../components/ui/CursorPagination';
import { Skeleton } from '../../components/ui/Skeleton';
import { Tabs } from '../../components/ui/Tabs';
import { NovelGridSkeleton } from '../novel/NovelGridSkeleton';
import { getLightNovelList, getLightNovelRank, getLightNovelTags } from './api';
import { LightNovelAwardsPanel } from './LightNovelAwardsPanel';
import { LightNovelBookGrid } from './LightNovelBookGrid';
import { LIGHTNOVEL_LIBRARIES as LIBRARIES } from './constants';
import { formatLightNovelWordCount } from './format';
import type { LightNovelBook, LightNovelPage } from './types';
import browseStyles from '../browse/components/NovelBrowsePanel.module.css';
import categoryStyles from '../novel/components/NovelCategoryPanel.module.css';
import rankStyles from '../novel/components/NovelRankPanel.module.css';
import styles from './LightNovelBrowse.module.css';

const RANKS = [
  { id: 'allvisit', label: '总榜' },
  { id: 'allvote', label: '总推荐' },
  { id: 'monthvisit', label: '月榜' },
  { id: 'monthvote', label: '月推荐' },
  { id: 'weekvisit', label: '周榜' },
  { id: 'weekvote', label: '周推荐' },
  { id: 'dayvisit', label: '日榜' },
  { id: 'dayvote', label: '日推荐' },
  { id: 'goodnum', label: '收藏榜' },
  { id: 'size', label: '字数榜' },
  { id: 'postdate', label: '最新入库' },
  { id: 'lastupdate', label: '最近更新' },
  { id: 'anime', label: '动画化' },
  { id: 'sugoi', label: '真厉害榜' },
] as const;

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
const CURRENT_YEAR = new Date().getFullYear();

function parsePage(value: string | null): number {
  const parsed = Number.parseInt(value ?? '1', 10);
  return Number.isInteger(parsed) && parsed >= 1 ? parsed : 1;
}

function usePage(
  loader: (signal: AbortSignal) => Promise<LightNovelPage>,
  deps: unknown[],
) {
  const [data, setData] = useState<LightNovelPage | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    // oxlint-disable-next-line react/set-state-in-effect
    setLoading(true);
    setError('');
    loader(controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setData(result);
        setLoading(false);
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setError(reason instanceof Error ? reason.message : '加载失败');
        setLoading(false);
      });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, reload]);
  return { data, error, loading, reload: () => setReload((v) => v + 1) };
}

function CategoryPanel({
  classId,
  initial,
  fullflag,
  tag,
  page,
  onClassChange,
  onInitialChange,
  onFullChange,
  onTagChange,
  onPageChange,
}: {
  classId: string;
  initial: string;
  fullflag: boolean;
  tag: string;
  page: number;
  onClassChange: (value: string) => void;
  onInitialChange: (value: string) => void;
  onFullChange: (value: boolean) => void;
  onTagChange: (value: string) => void;
  onPageChange: (value: number) => void;
}) {
  const [tags, setTags] = useState<string[]>([]);
  const [tagsOpen, setTagsOpen] = useState(false);
  const result = usePage(
    (signal) =>
      getLightNovelList(
        {
          classId,
          initial,
          fullflag,
          tag,
          page,
        },
        signal,
      ),
    [classId, initial, fullflag, tag, page],
  );

  useEffect(() => {
    const controller = new AbortController();
    getLightNovelTags(controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) setTags(value.tags);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, []);

  const [fillerBooks, setFillerBooks] = useState<LightNovelBook[]>([]);
  const fillSession = useRef(0);
  const fillRef = useRef({
    loading: false,
    seen: new Set<number>(),
    nextPage: page + 1,
    done: false,
  });

  useEffect(() => {
    // 换页、换筛选后，上一页的补位书不再使用。
    fillSession.current += 1;
    // oxlint-disable-next-line react/set-state-in-effect
    setFillerBooks([]);
    fillRef.current = {
      loading: false,
      seen: new Set<number>(),
      nextPage: page + 1,
      done: false,
    };
  }, [classId, initial, fullflag, tag, page]);

  useEffect(() => {
    if (!result.data) return;
    const state = fillRef.current;
    state.seen = new Set(result.data.books.map((book) => book.aid));
    state.nextPage = result.data.page + 1;
    state.done = result.data.page >= result.data.totalPages;
  }, [result.data]);

  const fillMissing = useCallback(
    async (missing: number) => {
      const state = fillRef.current;
      const session = fillSession.current;
      if (state.loading || state.done || !result.data) return;
      state.loading = true;
      try {
        let need = missing;
        let attempts = 0;
        while (need > 0 && !state.done && attempts < 3) {
          const nextPage = state.nextPage;
          if (nextPage > result.data.totalPages) {
            state.done = true;
            break;
          }
          attempts += 1;
          const pageData = await getLightNovelList({
            classId,
            initial,
            fullflag,
            tag,
            page: nextPage,
          });
          if (fillSession.current !== session) return;
          state.nextPage = pageData.page + 1;
          if (pageData.page >= pageData.totalPages) state.done = true;
          const fresh = pageData.books
            .filter((book) => !state.seen.has(book.aid))
            .slice(0, need);
          for (const book of fresh) state.seen.add(book.aid);
          if (fresh.length) {
            need -= fresh.length;
            setFillerBooks((previous) => [...previous, ...fresh]);
          }
          if (!pageData.books.length) state.done = true;
        }
      } catch {
        // 补位失败就留白，不影响本页正文。
      } finally {
        state.loading = false;
      }
    },
    [classId, fullflag, initial, result.data, tag],
  );

  const visibleTags = tagsOpen ? tags : tags.slice(0, 18);

  return (
    <div className={categoryStyles.panel}>
      <section className={categoryStyles.filterPanel} aria-label="筛选">
        <header className={categoryStyles.filterHead}>
          <div>
            <span className={categoryStyles.eyebrow}>FILTER</span>
            <h2 className={categoryStyles.filterTitle}>筛选</h2>
          </div>
        </header>
        <div className={categoryStyles.filterBody} data-open="true">
          <div className={categoryStyles.filterRow}>
            <span className={categoryStyles.filterLabel}>文库</span>
            <div className={categoryStyles.filterOptions}>
              <Chip active={!classId} onClick={() => onClassChange('')}>
                全部
              </Chip>
              {LIBRARIES.map((library) => (
                <Chip
                  key={library.id}
                  active={classId === library.id}
                  onClick={() => onClassChange(library.id)}
                >
                  {library.label}
                </Chip>
              ))}
            </div>
          </div>
          <div className={categoryStyles.filterRow}>
            <span className={categoryStyles.filterLabel}>状态</span>
            <div className={categoryStyles.filterOptions}>
              <Chip active={!fullflag} onClick={() => onFullChange(false)}>
                全部
              </Chip>
              <Chip active={fullflag} onClick={() => onFullChange(true)}>
                完结
              </Chip>
            </div>
          </div>
          <div className={categoryStyles.filterRow}>
            <span className={categoryStyles.filterLabel}>首字母</span>
            <div className={categoryStyles.filterOptions}>
              <Chip active={!initial} onClick={() => onInitialChange('')}>
                全部
              </Chip>
              {LETTERS.map((letter) => (
                <Chip
                  key={letter}
                  active={initial === letter}
                  onClick={() => onInitialChange(letter)}
                >
                  {letter}
                </Chip>
              ))}
            </div>
          </div>
          {tags.length > 0 && (
            <div className={categoryStyles.filterRow}>
              <span className={categoryStyles.filterLabel}>标签</span>
              <div className={categoryStyles.filterOptions}>
                <Chip active={!tag} onClick={() => onTagChange('')}>
                  全部
                </Chip>
                {visibleTags.map((item) => (
                  <Chip
                    key={item}
                    active={tag === item}
                    onClick={() => onTagChange(item)}
                  >
                    {item}
                  </Chip>
                ))}
                {tags.length > 18 && (
                  <button
                    type="button"
                    className={categoryStyles.more}
                    onClick={() => setTagsOpen((value) => !value)}
                  >
                    {tagsOpen ? '收起' : `更多 (${tags.length - 18})`}
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </section>

      <div className={categoryStyles.resultsHead}>
        <div>
          <span className={categoryStyles.kicker}>LIGHT NOVEL</span>
          <h2>
            {tag
              ? `「${tag}」的轻小说`
              : classId
                ? `${LIBRARIES.find((item) => item.id === classId)?.label ?? '文库'}轻小说`
                : '全部轻小说'}
          </h2>
          <p className={categoryStyles.note}>
            按文库、状态、首字母和标签筛选；页码直接对应文库8 的列表页。
          </p>
        </div>
        <span className={categoryStyles.loaded}>
          {result.data
            ? `第 ${result.data.page} 页 · 本页 ${result.data.books.length} 本`
            : ''}
        </span>
      </div>

      {result.loading && <NovelGridSkeleton count={16} />}

      {!result.loading && result.error && (
        <ErrorState
          title="轻小说列表暂时打不开"
          message={result.error}
          onRetry={result.reload}
        />
      )}

      {!result.loading && result.data && result.data.books.length === 0 && (
        <EmptyState
          title="这个筛选下暂时没有书"
          description="换一个文库、标签或首字母试试。"
        />
      )}

      {!result.loading && result.data && result.data.books.length > 0 && (
        <>
          <LightNovelBookGrid
            books={[...result.data.books, ...fillerBooks]}
            onMissing={fillMissing}
          />
          <CursorPagination
            page={result.data.page}
            pageSize={20}
            loadedCount={result.data.books.length}
            hasMore={result.data.page < result.data.totalPages}
            onPageChange={onPageChange}
            note="文库8 每页固定 20 本；页码直接对应官方列表页。"
          />
        </>
      )}
    </div>
  );
}

function RankRow({ book, rank }: { book: LightNovelBook; rank: number }) {
  const [failed, setFailed] = useState(false);
  return (
    <Link to={`/lightnovel/${book.aid}`} className={rankStyles.row}>
      <span
        className={clsx(
          rankStyles.position,
          rank <= 3 && rankStyles[`top${rank}`],
        )}
      >
        {rank}
      </span>
      <div className={rankStyles.cover}>
        {book.cover && !failed ? (
          <img
            src={book.cover}
            alt=""
            loading="lazy"
            onError={() => setFailed(true)}
          />
        ) : (
          <span>{book.title.slice(0, 1)}</span>
        )}
      </div>
      <div className={rankStyles.info}>
        <div className={rankStyles.titleRow}>
          <h3>{book.title}</h3>
          {book.anime && <span className={rankStyles.score}>动画化</span>}
        </div>
        <p className={rankStyles.meta}>
          {book.author || '佚名'}
          {book.category ? ` · ${book.category}` : ''}
          {book.status ? ` · ${book.status}` : ''}
        </p>
        {book.intro && <p className={rankStyles.abstract}>{book.intro}</p>}
        <div className={rankStyles.footer}>
          {book.wordCount && (
            <span>{formatLightNovelWordCount(book.wordCount)}</span>
          )}
          {book.updated && <span>更新 {book.updated}</span>}
          {book.tags.slice(0, 4).map((tag) => (
            <span key={tag}>{tag}</span>
          ))}
        </div>
      </div>
      <ChevronRight size={16} className={rankStyles.arrow} />
    </Link>
  );
}

function RankTabs({
  activeSort,
  onSortChange,
}: {
  activeSort: string;
  onSortChange: (value: string) => void;
}) {
  return (
    <div className={rankStyles.rankTabs}>
      {RANKS.map((item) => (
        <button
          key={item.id}
          type="button"
          className={clsx(
            rankStyles.rankTab,
            activeSort === item.id && rankStyles.rankTabActive,
          )}
          onClick={() => onSortChange(item.id)}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}

function RankList({
  sort,
  classId,
  page,
  onClassChange,
  onPageChange,
}: {
  sort: string;
  classId: string;
  page: number;
  onClassChange: (value: string) => void;
  onPageChange: (value: number) => void;
}) {
  const result = usePage(
    (signal) => getLightNovelRank({ sort, classId, page }, signal),
    [sort, classId, page],
  );
  const offset = result.data ? (result.data.page - 1) * 20 : 0;
  return (
    <>
      <div className={rankStyles.categoryRow}>
        <button
          type="button"
          className={clsx(
            rankStyles.categoryChip,
            !classId && rankStyles.categoryChipActive,
          )}
          onClick={() => onClassChange('')}
        >
          全部
        </button>
        {LIBRARIES.map((library) => (
          <button
            key={library.id}
            type="button"
            className={clsx(
              rankStyles.categoryChip,
              classId === library.id && rankStyles.categoryChipActive,
            )}
            onClick={() => onClassChange(library.id)}
          >
            {library.label}
          </button>
        ))}
      </div>

      {result.loading && (
        <div className={rankStyles.list} aria-hidden="true">
          {Array.from({ length: 8 }, (_, index) => (
            <div key={index} className={rankStyles.skeletonRow}>
              <Skeleton style={{ width: 26, height: 26 }} />
              <Skeleton className={rankStyles.skeletonCover} />
              <div className={rankStyles.skeletonInfo}>
                <Skeleton style={{ width: '42%', height: 18 }} />
                <Skeleton style={{ width: '28%', height: 11, marginTop: 8 }} />
                <Skeleton style={{ width: '82%', height: 11, marginTop: 14 }} />
              </div>
            </div>
          ))}
        </div>
      )}

      {!result.loading && result.error && (
        <ErrorState
          title="这一页榜单没打开"
          message={result.error}
          onRetry={result.reload}
        />
      )}

      {!result.loading && result.data && result.data.books.length === 0 && (
        <EmptyState
          title="这个分类暂时没有上榜作品"
          description="换一个文库或榜单试试。"
        />
      )}

      {!result.loading && result.data && result.data.books.length > 0 && (
        <>
          <div className={rankStyles.list}>
            {result.data.books.map((book, index) => (
              <div
                key={book.aid}
                className={motion.item}
                style={staggerStyle(index)}
              >
                <RankRow book={book} rank={offset + index + 1} />
              </div>
            ))}
          </div>
          <CursorPagination
            page={result.data.page}
            pageSize={20}
            loadedCount={result.data.books.length}
            hasMore={result.data.page < result.data.totalPages}
            onPageChange={onPageChange}
            note="文库8 每页固定 20 本；序号按全榜连续排列，页码对应官方排行榜页。"
          />
        </>
      )}
    </>
  );
}

function RankPanel({
  sort,
  classId,
  page,
  year,
  onSortChange,
  onClassChange,
  onPageChange,
  onYearChange,
}: {
  sort: string;
  classId: string;
  page: number;
  year: number;
  onSortChange: (value: string) => void;
  onClassChange: (value: string) => void;
  onPageChange: (value: number) => void;
  onYearChange: (value: number) => void;
}) {
  const activeSort = RANKS.some((item) => item.id === sort) ? sort : 'allvisit';
  return (
    <div className={rankStyles.panel}>
      <RankTabs activeSort={activeSort} onSortChange={onSortChange} />
      {activeSort === 'sugoi' ? (
        <LightNovelAwardsPanel year={year} onYearChange={onYearChange} />
      ) : (
        <RankList
          sort={activeSort}
          classId={classId}
          page={page}
          onClassChange={onClassChange}
          onPageChange={onPageChange}
        />
      )}
    </div>
  );
}

export function LightNovelBrowsePanel() {
  const [params, setParams] = useSearchParams();
  const view = params.get('view') === 'rank' ? 'rank' : 'category';
  const classId = params.get('lnclass') ?? '';
  const initial = params.get('lninitial') ?? '';
  const fullflag = params.get('lnfull') === '1';
  const tag = params.get('lntag') ?? '';
  const page = parsePage(params.get('lnpage'));
  const rawSort = params.get('lnsort') ?? 'allvisit';
  const sort = RANKS.some((item) => item.id === rawSort)
    ? rawSort
    : 'allvisit';
  const rawYear = Number.parseInt(params.get('lnyear') ?? '', 10);
  const awardYear =
    Number.isInteger(rawYear) && rawYear >= 2005 && rawYear <= CURRENT_YEAR
      ? rawYear
      : CURRENT_YEAR;

  const update = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    next.set('type', 'lightnovel');
    for (const [key, value] of Object.entries(changes)) {
      if (value === null || value === '') next.delete(key);
      else next.set(key, value);
    }
    setParams(next);
  };

  const changeView = (next: string) => {
    if (next === view) return;
    update({ view: next });
  };

  const filterSummary = useMemo(() => {
    const parts: string[] = [];
    if (classId) {
      parts.push(
        LIBRARIES.find((item) => item.id === classId)?.label ?? '文库',
      );
    }
    if (fullflag) parts.push('完结');
    if (initial) parts.push(initial);
    if (tag) parts.push(tag);
    return parts.join(' · ');
  }, [classId, fullflag, initial, tag]);

  return (
    <>
      <Tabs
        items={[
          { id: 'category', label: '分类' },
          { id: 'rank', label: '排行榜' },
        ]}
        activeId={view}
        onChange={changeView}
        groupId="lightnovel-browse-view"
      />
      {view === 'category' && filterSummary && (
        <p className={styles.filterSummary}>
          当前筛选：{filterSummary}
          <button
            type="button"
            onClick={() =>
              update({
                lnclass: null,
                lninitial: null,
                lnfull: null,
                lntag: null,
                lnpage: null,
              })
            }
          >
            <RefreshCw size={12} />
            清空
          </button>
        </p>
      )}
      <div className={browseStyles.body}>
        {view === 'category' ? (
          <CategoryPanel
            classId={classId}
            initial={initial}
            fullflag={fullflag}
            tag={tag}
            page={page}
            onClassChange={(value) =>
              update({ lnclass: value, lnpage: null })
            }
            onInitialChange={(value) =>
              update({ lninitial: value, lnpage: null })
            }
            onFullChange={(value) =>
              update({ lnfull: value ? '1' : null, lnpage: null })
            }
            onTagChange={(value) =>
              update({ lntag: value, lnpage: null })
            }
            onPageChange={(value) => update({ lnpage: String(value) })}
          />
        ) : (
          <RankPanel
            sort={sort}
            classId={classId}
            page={page}
            year={awardYear}
            onSortChange={(value) =>
              update({ lnsort: value, lnpage: null })
            }
            onClassChange={(value) =>
              update({ lnclass: value, lnpage: null })
            }
            onPageChange={(value) => update({ lnpage: String(value) })}
            onYearChange={(value) =>
              update({ lnyear: String(value) })
            }
          />
        )}
      </div>
    </>
  );
}
