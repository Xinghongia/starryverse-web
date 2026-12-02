import clsx from 'clsx';
import {
  BookMarked,
  BookOpen,
  ChevronRight,
  Clapperboard,
  Clock,
  Flame,
  Gamepad2,
  Headphones,
  Image as ImageIcon,
  Images,
  Layers,
  Search,
  Tv,
  X,
} from 'lucide-react';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useSiteAuth } from '../../app/providers/site-auth-context';
import { Mascot } from '../../components/brand/Mascot';
import { Sparkle } from '../../components/brand/Sparkle';
import { Stamp } from '../../components/brand/Stamp';
import { EmptyState } from '../../components/feedback/EmptyState';
import { ErrorState } from '../../components/feedback/ErrorState';
import { PageContainer } from '../../components/layout/PageContainer';
import { PosterGrid } from '../../components/media/PosterGrid';
import { PosterGridSkeleton } from '../../components/media/PosterGridSkeleton';
import { Button } from '../../components/ui/Button';
import { Chip } from '../../components/ui/Chip';
import { CursorPagination } from '../../components/ui/CursorPagination';
import {
  MediaTypeSwitcher,
  type MediaTypeOption,
} from '../../components/ui/MediaTypeSwitcher';
import { Pagination } from '../../components/ui/Pagination';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { useKeepScrollOnSwitch } from '../../hooks/useKeepScrollOnSwitch';
import { getHotSearch } from '../../lib/fanqie/api';
import type { FanqieHotSearch } from '../../lib/fanqie/types';
import { NovelBookGrid } from '../novel/NovelBookGrid';
import { NovelGridSkeleton } from '../novel/NovelGridSkeleton';
import { useNovelResults } from '../novel/hooks/useNovelResults';
import {
  NOVEL_SORT_OPTIONS,
  normalizeNovelSort,
  sortAnimeByScore,
  sortNovelItems,
} from '../novel/sort';
import { HOT_KEYWORDS } from './constants';
import {
  addSearchHistory,
  clearSearchHistory,
  readSearchHistory,
} from './history';
import { DramaGrid } from '../drama/DramaGrid';
import { GalleryGate } from '../gallery/GalleryGate';
import { GallerySearchPanel } from '../gallery/GallerySearchPanel';
import { GalgameSearchPanel } from '../galgame/GalgameSearchPanel';
import { LightNovelSearchResults } from '../lightnovel/LightNovelSearchResults';
import { MangaGate } from '../manga/MangaGate';
import { MangaSearchPanel } from '../manga/MangaSearchPanel';
import { MangaSearchPreview } from '../manga/MangaSearchPreview';
import { useAnimeResults } from './hooks/useAnimeResults';
import { useDramaResults } from './hooks/useDramaResults';
import {
  parsePageParam,
  parsePageSize,
} from './pagination';
import styles from './SearchPage.module.css';

const HOT_TILTS = [-2.4, 1.8, -1.2, 2.6, -1.8, 1.2, -2.8, 2];
const HOT_TONES = [styles.tone0, styles.tone1, styles.tone2, styles.tone3];
const NOVEL_HOT_FALLBACK = [
  '斗罗大陆',
  '十日终焉',
  '我在精神病院学斩神',
  '诡秘之主',
  '凡人修仙传',
  '大奉打更人',
];
const ANIME_PAGE_SIZES = [10, 20] as const;
const NOVEL_PAGE_SIZES = [10, 20, 30] as const;
/** 短剧卡片是 6/3 列网格，每页取 6 的倍数才对齐。 */
const DRAMA_PAGE_SIZES = [12, 24, 30] as const;
const AUDIO_HOT_TAGS = ['玄幻', '都市', '重生', '穿越', '悬疑', '言情'];
const DRAMA_HOT_TAGS = ['总裁', '重生', '逆袭', '战神', '甜宠', '穿越'];
const MANGA_HOT_TAGS = ['同人', '韩漫', '单本', '全彩', 'NTR', '百合'];
const LIGHTNOVEL_HOT_TAGS = ['义妹', '败犬', '天使', '药屋', '转生', '刀剑'];
const GALGAME_HOT_TAGS = ['Key', '型月', '柚子社', '悬疑', '泣系', '兰斯'];

type SearchScope =
  | 'all'
  | 'anime'
  | 'novel'
  | 'lightnovel'
  | 'audio'
  | 'drama'
  | 'manga'
  | 'gallery'
  | 'galgame';
type AnimeSort = 'default' | 'score';

function normalizeScope(value: string | null): SearchScope {
  return value === 'anime' ||
    value === 'novel' ||
    value === 'lightnovel' ||
    value === 'audio' ||
    value === 'drama' ||
    value === 'manga' ||
    value === 'gallery' ||
    value === 'galgame'
    ? value
    : 'all';
}

function normalizeAnimeSort(value: string | null): AnimeSort {
  return value === 'score' ? 'score' : 'default';
}

export function SearchPage() {
  const [params, setParams] = useSearchParams();
  const { manga, gallery } = useSiteAuth();
  const urlQuery = params.get('q')?.trim() ?? '';
  const scope = normalizeScope(params.get('scope'));
  const rememberScroll = useKeepScrollOnSwitch(scope);
  const animePage = parsePageParam(params.get('apage'), 1);
  const animeSize = parsePageSize(params.get('asize'), ANIME_PAGE_SIZES, 20);
  const animeSort = normalizeAnimeSort(params.get('asort'));
  const novelPage = parsePageParam(params.get('npage'), 1);
  const novelSize = parsePageSize(params.get('nsize'), NOVEL_PAGE_SIZES, 20);
  const novelSort = normalizeNovelSort(params.get('nsort'));
  const audioPage = parsePageParam(params.get('audpage'), 1);
  const audioSize = parsePageSize(params.get('audsize'), NOVEL_PAGE_SIZES, 20);
  const audioSort = normalizeNovelSort(params.get('audsort'));
  const dramaPage = parsePageParam(params.get('dpage'), 1);
  const dramaSize = parsePageSize(params.get('dsize'), DRAMA_PAGE_SIZES, 30);

  const [input, setInput] = useState(urlQuery);
  const [history, setHistory] = useState<string[]>(() => readSearchHistory());
  const [novelHot, setNovelHot] = useState<FanqieHotSearch | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const resultsRef = useRef<HTMLDivElement>(null);

  const animeEnabled =
    Boolean(urlQuery) && (scope === 'all' || scope === 'anime');
  const novelEnabled =
    Boolean(urlQuery) && (scope === 'all' || scope === 'novel');
  const audioEnabled =
    Boolean(urlQuery) && (scope === 'all' || scope === 'audio');
  const anime = useAnimeResults(urlQuery, animePage, animeSize, animeEnabled);
  const novel = useNovelResults(urlQuery, novelPage, novelSize, novelEnabled);
  const audio = useNovelResults(
    urlQuery,
    audioPage,
    audioSize,
    audioEnabled,
    2,
  );
  const dramaEnabled =
    Boolean(urlQuery) && (scope === 'all' || scope === 'drama');
  const drama = useDramaResults(
    urlQuery,
    dramaPage,
    dramaSize,
    dramaEnabled,
  );

  const animeItems = useMemo(
    () => (animeSort === 'score' ? sortAnimeByScore(anime.items) : anime.items),
    [anime.items, animeSort],
  );
  const novelItems = useMemo(
    () => sortNovelItems(novel.items, novelSort),
    [novel.items, novelSort],
  );
  const audioItems = useMemo(
    () => sortNovelItems(audio.items, audioSort),
    [audio.items, audioSort],
  );

  useDocumentTitle(urlQuery ? `搜索 ${urlQuery}` : '搜索');

  useEffect(() => {
    // URL 前进/后退时把输入框同步到查询词。
    // oxlint-disable-next-line react/set-state-in-effect
    setInput(urlQuery);
  }, [urlQuery]);

  useEffect(() => {
    const controller = new AbortController();
    getHotSearch(controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setNovelHot(result);
      })
      .catch(() => {
        // 热搜失败时用固定书名兜底。
      });
    return () => controller.abort();
  }, []);

  const update = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(changes)) {
      if (value === null || value === '') next.delete(key);
      else next.set(key, value);
    }
    setParams(next);
  };

  const submit = (term: string) => {
    const value = term.trim();
    if (!value) {
      inputRef.current?.focus();
      return;
    }
    setInput(value);
    setHistory(addSearchHistory(value));
    if (value === urlQuery) {
      anime.reload();
      novel.reload();
      audio.reload();
      drama.reload();
    } else {
      update({
        q: value,
        apage: '1',
        npage: '1',
        lnpage: '1',
        audpage: '1',
        dpage: '1',
        mpage: '1',
        gspage: '1',
      });
    }
  };

  const clear = () => {
    setInput('');
    update({
      q: null,
      apage: null,
      npage: null,
      lnpage: null,
      audpage: null,
      dpage: null,
      mpage: null,
      gspage: null,
    });
    inputRef.current?.focus();
  };

  const clearHistory = () => {
    clearSearchHistory();
    setHistory([]);
  };

  const changeScope = (next: string) => {
    if (next === scope) return;
    rememberScroll();
    update({ scope: next === 'all' ? null : next });
  };

  const scrollToResults = () => {
    resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const scopeItems: MediaTypeOption[] = [
    { id: 'all', label: '全部', sublabel: 'ALL', icon: Layers },
    {
      id: 'anime',
      label: '动漫',
      sublabel: 'ANIME',
      icon: Tv,
      count: urlQuery && anime.status === 'success' ? anime.total : undefined,
    },
    {
      id: 'novel',
      label: '小说',
      sublabel: 'NOVEL',
      icon: BookOpen,
      count:
        urlQuery && novel.status === 'success' ? novel.items.length : undefined,
    },
    {
      id: 'lightnovel',
      label: '轻小说',
      sublabel: 'LIGHT NOVEL',
      icon: BookMarked,
    },
    {
      id: 'audio',
      label: '听书',
      sublabel: 'AUDIO',
      icon: Headphones,
      count:
        urlQuery && audio.status === 'success' ? audio.items.length : undefined,
    },
    {
      id: 'drama',
      label: '短剧',
      sublabel: 'SHORT PLAY',
      icon: Clapperboard,
      count:
        urlQuery && drama.status === 'success'
          ? drama.items.length
          : undefined,
    },
    ...(manga.enabled
      ? [
          {
            id: 'manga',
            label: '漫画',
            sublabel: 'MANGA',
            icon: ImageIcon,
          },
        ]
      : []),
    ...(gallery.enabled
      ? [
          {
            id: 'gallery',
            label: '美图',
            sublabel: 'GALLERY',
            icon: Images,
          },
        ]
      : []),
    {
      id: 'galgame',
      label: 'Galgame',
      sublabel: 'GALGAME',
      icon: Gamepad2,
    },
  ];

  const novelHotTags = novelHot?.tags.length
    ? novelHot.tags.slice(0, 10).map((tag) => tag.title)
    : NOVEL_HOT_FALLBACK;

  const placeholder =
    scope === 'novel'
      ? '输入书名、作者或关键词'
      : scope === 'lightnovel'
        ? '输入轻小说书名或作者'
        : scope === 'audio'
          ? '输入书名、主播或关键词'
          : scope === 'anime'
            ? '输入番剧名、角色或关键字'
            : scope === 'drama'
              ? '输入短剧名、演员或关键词'
              : scope === 'manga'
                ? '输入漫画名、作者或 JM 号'
                : scope === 'gallery'
                  ? '输入角色、cosplayer 或关键词'
                  : scope === 'galgame'
                    ? '输入作品名、会社或标签'
                    : '搜番剧、小说、轻小说、听书、短剧、Galgame 或关键词';

  return (
    <PageContainer className={styles.page}>
      <header className={styles.masthead}>
        <div>
          <span className={styles.kicker}>SEARCH / 找片找书</span>
          <h1 className={styles.heading}>想看点啥？</h1>
          <p className={styles.subheading}>
            番剧、小说、轻小说、听书、短剧、Galgame
            {manga.enabled ? '、漫画' : ''}
            {gallery.enabled ? '、美图' : ''}一起搜，也可以只搜其中一种。
          </p>
        </div>
        <div className={styles.mascotWrap} aria-hidden="true">
          <Mascot size={92} />
          <span className={styles.magnifier}>
            <Search size={18} />
          </span>
          <Sparkle size={12} className={styles.sparkle} />
        </div>
      </header>

      <form
        className={styles.form}
        role="search"
        onSubmit={(event) => {
          event.preventDefault();
          submit(input);
        }}
      >
        <Search size={20} className={styles.formIcon} aria-hidden="true" />
        <input
          ref={inputRef}
          value={input}
          onChange={(event) => setInput(event.target.value)}
          placeholder={placeholder}
          aria-label="搜索关键字"
          autoComplete="off"
        />
        {input && (
          <button
            type="button"
            className={styles.clearInput}
            aria-label="清空输入"
            onClick={() => {
              setInput('');
              inputRef.current?.focus();
            }}
          >
            <X size={16} />
          </button>
        )}
        <Button type="submit" variant="primary" size="md">
          搜索
        </Button>
      </form>

      <MediaTypeSwitcher
        items={scopeItems}
        value={scope}
        onChange={changeScope}
        ariaLabel="搜索范围"
        size="md"
      />

      {!urlQuery && (
        <div className={styles.suggestions}>
          {(scope === 'all' || scope === 'anime') && (
            <section className={styles.suggestBlock}>
              <div className={styles.suggestHead}>
                <span className={styles.suggestLabel}>
                  <Flame size={16} />
                  动漫热门
                </span>
                <span className={styles.suggestNote}>挑一个直接搜</span>
              </div>
              <div className={styles.hotCloud}>
                {HOT_KEYWORDS.map((term, index) => (
                  <button
                    key={term}
                    type="button"
                    className={clsx(
                      styles.hotTag,
                      HOT_TONES[index % HOT_TONES.length],
                    )}
                    style={
                      {
                        '--tilt': `${HOT_TILTS[index % HOT_TILTS.length]}deg`,
                      } as CSSProperties
                    }
                    onClick={() => submit(term)}
                  >
                    {index === 0 && <Flame size={13} aria-hidden="true" />}
                    {term}
                  </button>
                ))}
              </div>
            </section>
          )}

          {(scope === 'all' || scope === 'novel') && (
            <section className={styles.suggestBlock}>
              <div className={styles.suggestHead}>
                <span className={styles.suggestLabel}>
                  <BookOpen size={16} />
                  {novelHot?.title || '番茄热搜'}
                </span>
                <span className={styles.suggestNote}>点一个直接搜小说</span>
              </div>
              <div className={styles.hotCloud}>
                {novelHotTags.map((term, index) => (
                  <button
                    key={term}
                    type="button"
                    className={clsx(
                      styles.hotTag,
                      styles.novelTone,
                      HOT_TONES[index % HOT_TONES.length],
                    )}
                    style={
                      {
                        '--tilt': `${HOT_TILTS[index % HOT_TILTS.length]}deg`,
                      } as CSSProperties
                    }
                    onClick={() => submit(term)}
                  >
                    {term}
                  </button>
                ))}
              </div>
            </section>
          )}

          {(scope === 'all' || scope === 'audio') && (
            <section className={styles.suggestBlock}>
              <div className={styles.suggestHead}>
                <span className={styles.suggestLabel}>
                  <Headphones size={16} />
                  听书热门
                </span>
                <span className={styles.suggestNote}>点一个直接搜听书</span>
              </div>
              <div className={styles.hotCloud}>
                {AUDIO_HOT_TAGS.map((term, index) => (
                  <button
                    key={term}
                    type="button"
                    className={clsx(
                      styles.hotTag,
                      styles.novelTone,
                      HOT_TONES[index % HOT_TONES.length],
                    )}
                    style={
                      {
                        '--tilt': `${HOT_TILTS[index % HOT_TILTS.length]}deg`,
                      } as CSSProperties
                    }
                    onClick={() => submit(term)}
                  >
                    {term}
                  </button>
                ))}
              </div>
            </section>
          )}

          {(scope === 'all' || scope === 'drama') && (
            <section className={styles.suggestBlock}>
              <div className={styles.suggestHead}>
                <span className={styles.suggestLabel}>
                  <Clapperboard size={16} />
                  短剧热门
                </span>
                <span className={styles.suggestNote}>点一个直接搜短剧</span>
              </div>
              <div className={styles.hotCloud}>
                {DRAMA_HOT_TAGS.map((term, index) => (
                  <button
                    key={term}
                    type="button"
                    className={clsx(
                      styles.hotTag,
                      styles.novelTone,
                      HOT_TONES[index % HOT_TONES.length],
                    )}
                    style={
                      {
                        '--tilt': `${HOT_TILTS[index % HOT_TILTS.length]}deg`,
                      } as CSSProperties
                    }
                    onClick={() => submit(term)}
                  >
                    {term}
                  </button>
                ))}
              </div>
            </section>
          )}

          {(scope === 'all' || scope === 'galgame') && (
            <section className={styles.suggestBlock}>
              <div className={styles.suggestHead}>
                <span className={styles.suggestLabel}>
                  <Gamepad2 size={16} />
                  Galgame 热门
                </span>
                <span className={styles.suggestNote}>点一个直接搜作品</span>
              </div>
              <div className={styles.hotCloud}>
                {GALGAME_HOT_TAGS.map((term, index) => (
                  <button
                    key={term}
                    type="button"
                    className={clsx(
                      styles.hotTag,
                      HOT_TONES[index % HOT_TONES.length],
                    )}
                    style={
                      {
                        '--tilt': `${HOT_TILTS[index % HOT_TILTS.length]}deg`,
                      } as CSSProperties
                    }
                    onClick={() => submit(term)}
                  >
                    {term}
                  </button>
                ))}
              </div>
              <Link to="/galgame" className={styles.onlyLink}>
                去 Galgame 资料库
                <ChevronRight size={14} />
              </Link>
            </section>
          )}

          {scope === 'lightnovel' && (
            <section className={styles.suggestBlock}>
              <div className={styles.suggestHead}>
                <span className={styles.suggestLabel}>
                  <BookMarked size={16} />
                  轻小说热门
                </span>
                <span className={styles.suggestNote}>点一个直接搜轻小说</span>
              </div>
              <div className={styles.hotCloud}>
                {LIGHTNOVEL_HOT_TAGS.map((term, index) => (
                  <button
                    key={term}
                    type="button"
                    className={clsx(
                      styles.hotTag,
                      styles.novelTone,
                      HOT_TONES[index % HOT_TONES.length],
                    )}
                    style={
                      {
                        '--tilt': `${HOT_TILTS[index % HOT_TILTS.length]}deg`,
                      } as CSSProperties
                    }
                    onClick={() => submit(term)}
                  >
                    {term}
                  </button>
                ))}
              </div>
              <Link
                to="/browse?type=lightnovel"
                className={styles.onlyLink}
              >
                去轻小说库按分类找
                <ChevronRight size={14} />
              </Link>
            </section>
          )}

          {scope === 'manga' && (
            <section className={styles.suggestBlock}>
              <div className={styles.suggestHead}>
                <span className={styles.suggestLabel}>
                  <ImageIcon size={16} />
                  漫画热门
                </span>
                <span className={styles.suggestNote}>点一个直接搜漫画</span>
              </div>
              <div className={styles.hotCloud}>
                {MANGA_HOT_TAGS.map((term, index) => (
                  <button
                    key={term}
                    type="button"
                    className={clsx(
                      styles.hotTag,
                      styles.novelTone,
                      HOT_TONES[index % HOT_TONES.length],
                    )}
                    style={
                      {
                        '--tilt': `${HOT_TILTS[index % HOT_TILTS.length]}deg`,
                      } as CSSProperties
                    }
                    onClick={() => submit(term)}
                  >
                    {term}
                  </button>
                ))}
              </div>
              <Link to="/browse?type=manga" className={styles.onlyLink}>
                去漫画库按分类找
                <ChevronRight size={14} />
              </Link>
            </section>
          )}

          {history.length > 0 && (
            <section className={styles.suggestBlock}>
              <div className={styles.suggestHead}>
                <span className={styles.suggestLabel}>
                  <Clock size={16} />
                  最近搜索
                </span>
                <button
                  type="button"
                  className={styles.clearHistory}
                  onClick={clearHistory}
                >
                  清空
                </button>
              </div>
              <div className={styles.historyRow}>
                {history.map((term) => (
                  <button
                    key={term}
                    type="button"
                    className={styles.historyTag}
                    onClick={() => submit(term)}
                  >
                    <Clock size={12} aria-hidden="true" />
                    {term}
                  </button>
                ))}
              </div>
            </section>
          )}

          <div className={styles.tip}>
            <Stamp tone="sakura" rotate={-2}>
              TIP
            </Stamp>
            <p>支持番剧名、小说名、轻小说名、作者和关键字；找不到时换一个更短的关键词试试。</p>
          </div>
        </div>
      )}

      {urlQuery && (
        <div className={styles.resultsWrap} ref={resultsRef}>
          {scope === 'all' && (
            <div className={styles.mixedResults}>
              <section className={styles.resultSection}>
                <header className={styles.resultHead}>
                  <div>
                    <span className={styles.kicker}>ANIME</span>
                    <h2>动漫结果</h2>
                    <span className={styles.count}>
                      {anime.status === 'success'
                        ? `共 ${anime.total} 部`
                        : '正在搜索…'}
                    </span>
                  </div>
                  <button
                    type="button"
                    className={styles.onlyLink}
                    onClick={() => changeScope('anime')}
                  >
                    只看动漫
                    <ChevronRight size={14} />
                  </button>
                </header>
                {anime.status === 'loading' && (
                  <PosterGridSkeleton count={12} />
                )}
                {anime.status === 'error' && (
                  <ErrorState
                    message={anime.error?.message}
                    onRetry={anime.reload}
                  />
                )}
                {anime.status === 'success' && animeItems.length === 0 && (
                  <p className={styles.emptyLine}>没有找到动漫结果。</p>
                )}
                {anime.status === 'success' && animeItems.length > 0 && (
                  <>
                    <PosterGrid videos={animeItems} limit={animeItems.length} />
                    <Pagination
                      page={animePage}
                      pageSize={animeSize}
                      total={anime.total}
                      pageSizeOptions={ANIME_PAGE_SIZES}
                      unit="部"
                      onPageChange={(next) => {
                        update({ apage: String(next) });
                        scrollToResults();
                      }}
                      onPageSizeChange={(size) => {
                        update({ asize: String(size), apage: '1' });
                        scrollToResults();
                      }}
                    />
                  </>
                )}
              </section>

              <section className={styles.resultSection}>
                <header className={styles.resultHead}>
                  <div>
                    <span className={styles.kicker}>NOVEL</span>
                    <h2>小说结果</h2>
                    <span className={styles.count}>
                      {novel.status === 'success'
                        ? `本页 ${novel.items.length} 本`
                        : '正在搜索…'}
                    </span>
                  </div>
                  <button
                    type="button"
                    className={styles.onlyLink}
                    onClick={() => changeScope('novel')}
                  >
                    只看小说
                    <ChevronRight size={14} />
                  </button>
                </header>
                {novel.status === 'loading' && (
                  <NovelGridSkeleton count={8} />
                )}
                {novel.status === 'error' && (
                  <ErrorState
                    message={novel.error?.message}
                    onRetry={novel.reload}
                  />
                )}
                {novel.status === 'success' && novelItems.length === 0 && (
                  <p className={styles.emptyLine}>没有找到小说结果。</p>
                )}
                {novel.status === 'success' && novelItems.length > 0 && (
                  <>
                    <NovelBookGrid books={novelItems} fill={false} />
                    <CursorPagination
                      page={novelPage}
                      pageSize={novelSize}
                      loadedCount={novelItems.length}
                      hasMore={novel.hasMore}
                      pageSizeOptions={NOVEL_PAGE_SIZES}
                      onPageChange={(next) => {
                        update({ npage: String(next) });
                        scrollToResults();
                      }}
                      onPageSizeChange={(size) => {
                        update({ nsize: String(size), npage: '1' });
                        scrollToResults();
                      }}
                    />
                  </>
                )}
              </section>

              <LightNovelSearchResults query={urlQuery} preview />

              <section className={styles.resultSection}>
                <header className={styles.resultHead}>
                  <div>
                    <span className={styles.kicker}>AUDIO</span>
                    <h2>听书结果</h2>
                    <span className={styles.count}>
                      {audio.status === 'success'
                        ? `本页 ${audio.items.length} 本`
                        : '正在搜索…'}
                    </span>
                  </div>
                  <button
                    type="button"
                    className={styles.onlyLink}
                    onClick={() => changeScope('audio')}
                  >
                    只看听书
                    <ChevronRight size={14} />
                  </button>
                </header>
                {audio.status === 'loading' && (
                  <NovelGridSkeleton count={8} />
                )}
                {audio.status === 'error' && (
                  <ErrorState
                    message={audio.error?.message}
                    onRetry={audio.reload}
                  />
                )}
                {audio.status === 'success' && audioItems.length === 0 && (
                  <p className={styles.emptyLine}>没有找到听书结果。</p>
                )}
                {audio.status === 'success' && audioItems.length > 0 && (
                  <>
                    <NovelBookGrid books={audioItems} fill={false} />
                    <CursorPagination
                      page={audioPage}
                      pageSize={audioSize}
                      loadedCount={audioItems.length}
                      hasMore={audio.hasMore}
                      pageSizeOptions={NOVEL_PAGE_SIZES}
                      onPageChange={(next) => {
                        update({ audpage: String(next) });
                        scrollToResults();
                      }}
                      onPageSizeChange={(size) => {
                        update({ audsize: String(size), audpage: '1' });
                        scrollToResults();
                      }}
                    />
                  </>
                )}
              </section>

              <section className={styles.resultSection}>
                <header className={styles.resultHead}>
                  <div>
                    <span className={styles.kicker}>SHORT PLAY</span>
                    <h2>短剧结果</h2>
                    <span className={styles.count}>
                      {drama.status === 'success'
                        ? `本页 ${drama.items.length} 部`
                        : '正在搜索…'}
                    </span>
                  </div>
                  <button
                    type="button"
                    className={styles.onlyLink}
                    onClick={() => changeScope('drama')}
                  >
                    只看短剧
                    <ChevronRight size={14} />
                  </button>
                </header>
                {drama.status === 'loading' && (
                  <PosterGridSkeleton count={6} />
                )}
                {drama.status === 'error' && (
                  <ErrorState
                    message={drama.error?.message}
                    onRetry={drama.reload}
                  />
                )}
                {drama.status === 'success' && drama.items.length === 0 && (
                  <p className={styles.emptyLine}>没有找到短剧结果。</p>
                )}
                {drama.status === 'success' && drama.items.length > 0 && (
                  <DramaGrid items={drama.items.slice(0, 6)} />
                )}
              </section>

              {manga.enabled && <MangaSearchPreview query={urlQuery} />}

              <GalgameSearchPanel query={urlQuery} preview />
            </div>
          )}

          {scope === 'anime' && (
            <section className={styles.resultSection}>
              <header className={styles.resultHead}>
                <div>
                  <span className={styles.kicker}>ANIME</span>
                  <h2>「{urlQuery}」的动漫结果</h2>
                  <span className={styles.count}>
                    {anime.status === 'success'
                      ? `共 ${anime.total} 部`
                      : '正在搜索…'}
                  </span>
                </div>
                <div className={styles.sortRow}>
                  <span className={styles.sortLabel}>排序（当前页）</span>
                  <div className={styles.sortChips}>
                    {[
                      { id: 'default' as const, label: '默认' },
                      { id: 'score' as const, label: '评分高' },
                    ].map((option) => (
                      <Chip
                        key={option.id}
                        active={animeSort === option.id}
                        onClick={() =>
                          update({
                            asort: option.id === 'default' ? null : option.id,
                          })
                        }
                      >
                        {option.label}
                      </Chip>
                    ))}
                  </div>
                </div>
              </header>

              {anime.status === 'loading' && (
                <PosterGridSkeleton count={animeSize} />
              )}
              {anime.status === 'error' && (
                <ErrorState
                  message={anime.error?.message}
                  onRetry={anime.reload}
                />
              )}
              {anime.status === 'success' && animeItems.length === 0 && (
                <EmptyState
                  title={`没有找到「${urlQuery}」相关的动漫`}
                  description="换个更短的关键词，或者试试只搜小说。"
                  action={
                    <Button variant="secondary" onClick={clear}>
                      清空搜索
                    </Button>
                  }
                />
              )}
              {anime.status === 'success' && animeItems.length > 0 && (
                <>
                  <PosterGrid videos={animeItems} limit={animeItems.length} />
                  <Pagination
                    page={animePage}
                    pageSize={animeSize}
                    total={anime.total}
                    pageSizeOptions={ANIME_PAGE_SIZES}
                    unit="部"
                    onPageChange={(next) => {
                      update({ apage: String(next) });
                      scrollToResults();
                    }}
                    onPageSizeChange={(size) => {
                      update({ asize: String(size), apage: '1' });
                      scrollToResults();
                    }}
                  />
                </>
              )}
            </section>
          )}

          {scope === 'novel' && (
            <section className={styles.resultSection}>
              <header className={styles.resultHead}>
                <div>
                  <span className={styles.kicker}>NOVEL</span>
                  <h2>「{urlQuery}」的小说结果</h2>
                  <span className={styles.count}>
                    {novel.status === 'success'
                      ? `本页 ${novel.items.length} 本 · 番茄不提供总数`
                      : '正在搜索…'}
                  </span>
                </div>
                <div className={styles.sortRow}>
                  <span className={styles.sortLabel}>排序（当前页）</span>
                  <div className={styles.sortChips}>
                    {NOVEL_SORT_OPTIONS.map((option) => (
                      <Chip
                        key={option.id}
                        active={novelSort === option.id}
                        onClick={() =>
                          update({
                            nsort: option.id === 'default' ? null : option.id,
                          })
                        }
                      >
                        {option.label}
                      </Chip>
                    ))}
                  </div>
                </div>
              </header>

              {novel.status === 'loading' && (
                <NovelGridSkeleton count={Math.min(novelSize, 8)} />
              )}
              {novel.status === 'error' && (
                <ErrorState
                  message={novel.error?.message}
                  onRetry={novel.reload}
                />
              )}
              {novel.status === 'success' && novelItems.length === 0 && (
                <EmptyState
                  title={`没有找到「${urlQuery}」相关的小说`}
                  description="换个更短的书名或作者名试试。"
                  action={
                    <Button variant="secondary" onClick={clear}>
                      清空搜索
                    </Button>
                  }
                />
              )}
              {novel.status === 'success' && novelItems.length > 0 && (
                <>
                  <NovelBookGrid books={novelItems} fill={false} />
                  <CursorPagination
                    page={novelPage}
                    pageSize={novelSize}
                    loadedCount={novelItems.length}
                    hasMore={novel.hasMore}
                    pageSizeOptions={NOVEL_PAGE_SIZES}
                    onPageChange={(next) => {
                      update({ npage: String(next) });
                      scrollToResults();
                    }}
                    onPageSizeChange={(size) => {
                      update({ nsize: String(size), npage: '1' });
                      scrollToResults();
                    }}
                  />
                </>
              )}
            </section>
          )}

          {scope === 'lightnovel' && (
            <LightNovelSearchResults query={urlQuery} />
          )}

          {scope === 'audio' && (
            <section className={styles.resultSection}>
              <header className={styles.resultHead}>
                <div>
                  <span className={styles.kicker}>AUDIO</span>
                  <h2>「{urlQuery}」的听书结果</h2>
                  <span className={styles.count}>
                    {audio.status === 'success'
                      ? `本页 ${audio.items.length} 本 · 番茄不提供总数`
                      : '正在搜索…'}
                  </span>
                </div>
                <div className={styles.sortRow}>
                  <span className={styles.sortLabel}>排序（当前页）</span>
                  <div className={styles.sortChips}>
                    {NOVEL_SORT_OPTIONS.filter(
                      (option) => option.id !== 'word',
                    ).map((option) => (
                      <Chip
                        key={option.id}
                        active={audioSort === option.id}
                        onClick={() =>
                          update({
                            audsort:
                              option.id === 'default' ? null : option.id,
                          })
                        }
                      >
                        {option.label}
                      </Chip>
                    ))}
                  </div>
                </div>
              </header>

              {audio.status === 'loading' && (
                <NovelGridSkeleton count={Math.min(audioSize, 8)} />
              )}
              {audio.status === 'error' && (
                <ErrorState
                  message={audio.error?.message}
                  onRetry={audio.reload}
                />
              )}
              {audio.status === 'success' && audioItems.length === 0 && (
                <EmptyState
                  title={`没有找到「${urlQuery}」相关的听书`}
                  description="换个更短的书名或主播名试试。"
                  action={
                    <Button variant="secondary" onClick={clear}>
                      清空搜索
                    </Button>
                  }
                />
              )}
              {audio.status === 'success' && audioItems.length > 0 && (
                <>
                  <NovelBookGrid books={audioItems} fill={false} />
                  <CursorPagination
                    page={audioPage}
                    pageSize={audioSize}
                    loadedCount={audioItems.length}
                    hasMore={audio.hasMore}
                    pageSizeOptions={NOVEL_PAGE_SIZES}
                    onPageChange={(next) => {
                      update({ audpage: String(next) });
                      scrollToResults();
                    }}
                    onPageSizeChange={(size) => {
                      update({ audsize: String(size), audpage: '1' });
                      scrollToResults();
                    }}
                  />
                </>
              )}
            </section>
          )}

          {scope === 'drama' && (
            <section className={styles.resultSection}>
              <header className={styles.resultHead}>
                <div>
                  <span className={styles.kicker}>SHORT PLAY</span>
                  <h2>「{urlQuery}」的短剧结果</h2>
                  <span className={styles.count}>
                    {drama.status === 'success'
                      ? `本页 ${drama.items.length} 部 · 番茄不提供总数`
                      : '正在搜索…'}
                  </span>
                </div>
                <Link
                  to="/drama/feed"
                  className={styles.onlyLink}
                >
                  竖屏刷剧
                  <ChevronRight size={14} />
                </Link>
              </header>

              {drama.status === 'loading' && (
                <PosterGridSkeleton count={dramaSize} />
              )}
              {drama.status === 'error' && (
                <ErrorState
                  message={drama.error?.message}
                  onRetry={drama.reload}
                />
              )}
              {drama.status === 'success' && drama.items.length === 0 && (
                <EmptyState
                  title={`没有找到「${urlQuery}」相关的短剧`}
                  description="换个更短的剧名或演员名试试。"
                  action={
                    <Button variant="secondary" onClick={clear}>
                      清空搜索
                    </Button>
                  }
                />
              )}
              {drama.status === 'success' && drama.items.length > 0 && (
                <>
                  <DramaGrid items={drama.items} />
                  <CursorPagination
                    page={dramaPage}
                    pageSize={dramaSize}
                    loadedCount={drama.items.length}
                    hasMore={drama.hasMore}
                    pageSizeOptions={DRAMA_PAGE_SIZES}
                    unit="部"
                    note="番茄不提供总数，页码按每页条数估算。"
                    onPageChange={(next) => {
                      update({ dpage: String(next) });
                      scrollToResults();
                    }}
                    onPageSizeChange={(size) => {
                      update({ dsize: String(size), dpage: '1' });
                      scrollToResults();
                    }}
                  />
                </>
              )}
            </section>
          )}

          {scope === 'manga' &&
            (manga.enabled ? (
              <MangaSearchPanel query={urlQuery} />
            ) : (
              <MangaGate />
            ))}

          {scope === 'gallery' &&
            (gallery.enabled ? (
              <GallerySearchPanel query={urlQuery} />
            ) : (
              <GalleryGate />
            ))}

          {scope === 'galgame' && <GalgameSearchPanel query={urlQuery} />}
        </div>
      )}
    </PageContainer>
  );
}
