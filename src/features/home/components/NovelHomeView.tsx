import clsx from 'clsx';
import {
  ArrowDown,
  ChevronRight,
  Flame,
  Loader2,
  Sparkles,
  Trophy,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { EmptyState } from '../../../components/feedback/EmptyState';
import { ErrorState } from '../../../components/feedback/ErrorState';
import { Skeleton } from '../../../components/ui/Skeleton';
import { getGuessFeed, getHome, getHotSearch } from '../../../lib/fanqie/api';
import type {
  FanqieBookCard,
  FanqieGuessFeed,
  FanqieHome,
  FanqieHomeSection,
  FanqieHotSearch,
  FanqieSearchItem,
} from '../../../lib/fanqie/types';
import { NovelBookGrid } from '../../novel/NovelBookGrid';
import styles from './NovelHomeView.module.css';

const FALLBACK_TAGS = [
  '斗罗大陆',
  '十日终焉',
  '我在精神病院学斩神',
  '诡秘之主',
  '凡人修仙传',
  '大奉打更人',
];

const GUESS_BATCH = 24;

type GuessBook = FanqieBookCard | FanqieSearchItem;

function findGuessSection(home: FanqieHome | null): FanqieHomeSection | null {
  return (
    home?.sections.find((section) => section.name.includes('猜你喜欢')) ?? null
  );
}

function NovelSkeleton() {
  return (
    <div className={styles.skeleton} aria-hidden="true">
      <Skeleton style={{ width: '26%', height: 22 }} />
      <div className={styles.skeletonGrid}>
        {Array.from({ length: 6 }, (_, index) => (
          <div key={index} className={styles.skeletonCard}>
            <Skeleton className={styles.skeletonCover} />
            <Skeleton style={{ width: '78%', height: 13, marginTop: 9 }} />
            <Skeleton style={{ width: '44%', height: 10, marginTop: 6 }} />
          </div>
        ))}
      </div>
    </div>
  );
}

export function NovelHomeView() {
  const [hot, setHot] = useState<FanqieHotSearch | null>(null);
  const [homeTab, setHomeTab] = useState(2);
  const [home, setHome] = useState<FanqieHome | null>(null);
  const [homeStatus, setHomeStatus] = useState<
    'idle' | 'loading' | 'success' | 'error'
  >('idle');
  const [homeError, setHomeError] = useState('');
  const [homeReload, setHomeReload] = useState(0);
  const [guessBooks, setGuessBooks] = useState<GuessBook[]>([]);
  const [guessLoading, setGuessLoading] = useState(false);
  const [guessDone, setGuessDone] = useState(false);
  const [guessError, setGuessError] = useState('');
  const guessRef = useRef({
    offset: 0,
    queue: [] as GuessBook[],
    seen: new Set<string>(),
    done: false,
    loading: false,
    session: 0,
  });
  const sentinelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    getHotSearch(controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setHot(result);
      })
      .catch(() => {
        // 热搜失败时用固定书名兜底。
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    // oxlint-disable-next-line react/set-state-in-effect
    setHomeStatus('loading');
    setHomeError('');
    getHome(homeTab, {}, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setHome(result);
        setHomeStatus('success');
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setHomeError(reason instanceof Error ? reason.message : '推荐书单加载失败');
        setHomeStatus('error');
      });
    return () => controller.abort();
  }, [homeTab, homeReload]);

  const loadGuess = useCallback(async (target = GUESS_BATCH) => {
    const state = guessRef.current;
    if (state.loading || state.done) return;
    state.loading = true;
    setGuessLoading(true);
    setGuessError('');
    const session = state.session;
    const batch: GuessBook[] = [];

    try {
      let attempts = 0;
      while (batch.length < target && !state.done && attempts < 3) {
        while (state.queue.length && batch.length < target) {
          const next = state.queue.shift();
          if (next) batch.push(next);
        }
        if (batch.length >= target || state.done) break;

        const result: FanqieGuessFeed = await getGuessFeed(state.offset, 2);
        if (guessRef.current !== state || state.session !== session) return;
        attempts += 1;
        state.offset = result.nextOffset;
        state.done = !result.hasMore;

        for (const book of result.books) {
          if (state.seen.has(book.id)) continue;
          state.seen.add(book.id);
          if (batch.length < target) batch.push(book);
          else state.queue.push(book);
        }
        if (!result.books.length) {
          state.done = true;
          break;
        }
      }

      if (batch.length) {
        setGuessBooks((previous) => [...previous, ...batch]);
      }
      if (state.done && state.queue.length === 0) setGuessDone(true);
    } catch (reason) {
      if (guessRef.current !== state || state.session !== session) return;
      setGuessError(
        reason instanceof Error ? reason.message : '官方推荐流加载失败',
      );
    } finally {
      state.loading = false;
      if (guessRef.current === state) setGuessLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!home) return;
    const section = findGuessSection(home);
    const allBooks = home.sections.flatMap((entry) => entry.books);
    guessRef.current = {
      // 首页已经展示 12 本猜你喜欢，官方流从第二页开始，避免开头重复。
      offset: section?.books.length ? section.books.length : 0,
      queue: [],
      seen: new Set(allBooks.map((book) => book.id)),
      done: false,
      loading: false,
      session: guessRef.current.session + 1,
    };
    // oxlint-disable-next-line react/set-state-in-effect
    setGuessBooks(section?.books ?? []);
    setGuessDone(false);
    setGuessError('');
    setGuessLoading(false);
    // 男生/女生首页没有官方猜你喜欢区块，直接用官方推荐流补第一屏。
    if (!section || section.books.length === 0) {
      void loadGuess(GUESS_BATCH);
    }
  }, [home, homeTab, loadGuess]);

  const guessSection = findGuessSection(home);
  const handleGuessMissing = useCallback(
    (missing: number) => {
      void loadGuess(missing);
    },
    [loadGuess],
  );

  useEffect(() => {
    if (!home || guessDone) return;
    const node = sentinelRef.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          void loadGuess(GUESS_BATCH);
        }
      },
      { rootMargin: '420px 0px' },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [home, guessDone, loadGuess]);

  const hotTags = hot?.tags.length
    ? hot.tags.slice(0, 12).map((tag) => tag.title)
    : FALLBACK_TAGS;
  const otherSections =
    home?.sections.filter((section) => !section.name.includes('猜你喜欢')) ?? [];

  return (
    <div className={styles.panel}>
      <section className={styles.hotSection}>
        <div className={styles.hotHead}>
          <span className={styles.hotLabel}>
            <Flame size={16} />
            {hot?.title || '番茄热搜榜'}
          </span>
          <span className={styles.hotNote}>挑一个直接搜小说</span>
        </div>
        <div className={styles.hotCloud}>
          {hotTags.map((tag, index) => (
            <Link
              key={tag}
              to={`/search?q=${encodeURIComponent(tag)}&scope=novel`}
              className={clsx(styles.hotTag, styles[`tone${index % 4}`])}
            >
              {tag}
            </Link>
          ))}
        </div>
      </section>

      <Link to="/browse?type=novel&view=rank" className={styles.rankBanner}>
        <span className={styles.rankIcon}>
          <Trophy size={22} />
        </span>
        <span className={styles.rankText}>
          <strong>番茄榜单</strong>
          <span>推荐榜、完本榜、口碑榜、高分榜、人气榜</span>
        </span>
        <ChevronRight size={18} />
      </Link>

      <section className={styles.section}>
        <header className={styles.sectionHead}>
          <div>
            <span className={styles.kicker}>FOR YOU</span>
            <h2>番茄书城</h2>
          </div>
          {home && home.tabs.length > 1 && (
            <div
              className={styles.tabRow}
              data-loading={homeStatus === 'loading'}
            >
              {home.tabs.map((tab) => (
                <button
                  key={tab.type}
                  type="button"
                  className={clsx(
                    styles.tab,
                    homeTab === tab.type && styles.tabActive,
                  )}
                  onClick={() => {
                    if (homeTab === tab.type) return;
                    setHomeTab(tab.type);
                  }}
                >
                  {tab.title}
                </button>
              ))}
            </div>
          )}
        </header>

        <div
          className={styles.bookArea}
          data-loading={homeStatus === 'loading' && Boolean(home)}
        >
          {homeStatus === 'loading' && !home && <NovelSkeleton />}

          {homeStatus === 'error' && (
            <ErrorState
              title="推荐书单暂时打不开"
              message={homeError}
              onRetry={() => setHomeReload((value) => value + 1)}
            />
          )}

          {homeStatus === 'success' && home && home.sections.length === 0 && (
            <EmptyState
              title="这一栏暂时没有书"
              description="换一个频道，或者直接搜书名。"
            />
          )}

          {otherSections.map((section) => (
            <div
              key={section.id || section.name}
              className={styles.bookSection}
            >
              <div className={styles.bookSectionHead}>
                <div>
                  <h3>{section.name}</h3>
                  {section.alias && <span>{section.alias}</span>}
                </div>
                {section.name.includes('榜') && (
                  <Link
                    to="/browse?type=novel&view=rank"
                    className={styles.moreLink}
                  >
                    完整榜单
                    <ChevronRight size={14} />
                  </Link>
                )}
              </div>
              <NovelBookGrid
                books={section.books}
                fill={false}
                fitRows={section.name.includes('榜')}
              />
            </div>
          ))}

          {home && (
            <div className={clsx(styles.bookSection, styles.guessSection)}>
              <div className={styles.bookSectionHead}>
                <div>
                  <h3>{guessSection?.name || '猜你喜欢'}</h3>
                  <span>{guessSection?.alias || '官方推荐流'}</span>
                </div>
                <span className={styles.guessHint}>一次多翻几本</span>
              </div>

              {guessBooks.length === 0 && guessLoading && (
                <div className={styles.guessEmpty}>
                  <Loader2 className={styles.spin} size={18} />
                  正在为你找书…
                </div>
              )}

              {guessBooks.length > 0 && (
                <NovelBookGrid
                  books={guessBooks}
                  onMissing={handleGuessMissing}
                />
              )}

              <div
                ref={sentinelRef}
                className={styles.guessMore}
                aria-live="polite"
              >
                {guessLoading && (
                  <>
                    <Loader2 className={styles.spin} size={15} />
                    正在翻下一页…
                  </>
                )}
                {!guessLoading && guessError && (
                  <button
                    type="button"
                    className={styles.guessRetry}
                    onClick={() => void loadGuess(GUESS_BATCH)}
                  >
                    没加载出来，点我再试一次
                  </button>
                )}
                {!guessLoading && !guessError && guessDone && (
                  <span>今天先翻到这里，去书库看看别的吧。</span>
                )}
                {!guessLoading && !guessError && !guessDone && (
                  <div className={styles.guessActions}>
                    <button
                      type="button"
                      className={styles.guessButton}
                      onClick={() => void loadGuess(GUESS_BATCH)}
                    >
                      <Sparkles size={14} />
                      再翻一页
                      <ArrowDown size={14} />
                    </button>
                    <span className={styles.guessIdle}>也可以继续下滑</span>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </section>

      <p className={styles.sourceNote}>
        内容来自番茄小说公开接口，仅供个人阅读；请勿批量抓取或再分发。
      </p>
    </div>
  );
}
