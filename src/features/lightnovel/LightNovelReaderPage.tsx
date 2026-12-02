import clsx from 'clsx';
import {
  ArrowLeft,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  List,
  X,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
} from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useSiteAuth } from '../../app/providers/site-auth-context';
import {
  detailLinkState,
  playbackDetailState,
  usePlaybackOrigin,
} from '../../lib/navigation/detail-back';
import { useAppearance } from '../../hooks/useAppearance';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { useScrollDirection } from '../../hooks/useScrollDirection';
import { useTheme } from '../../hooks/useTheme';
import { useStatsActivity } from '../../lib/stats/useStatsActivity';
import {
  SHELF_EVENT,
  SHELF_STORAGE_KEY,
  addToShelf,
  isOnShelf,
  removeFromShelf,
} from '../../lib/shelf/shelf';
import { BookmarkSheet } from '../novel/components/ReaderSheets';
import {
  ReaderPanel,
  ReaderTopBar,
} from '../novel/components/ReaderChrome';
import {
  DEFAULT_READER_SETTINGS,
  READER_THEME_MAP,
  readReaderSettings,
  saveReaderSettings,
  type ReaderFontFamily,
  type ReaderSettings,
  type ReaderThemeId,
} from '../novel/reader-settings';
import type { ReaderBookmark } from '../novel/reader-bookmarks';
import { getLightNovelBook, getLightNovelChapter, getLightNovelDirectory } from './api';
import {
  addLightNovelBookmark,
  readLightNovelBookmarks,
  removeLightNovelBookmark,
} from './bookmarks';
import { LightNovelDirectorySheet } from './LightNovelDirectorySheet';
import {
  readLightNovelProgress,
  saveLightNovelProgress,
} from './progress';
import type {
  LightNovelChapter,
  LightNovelChapterRef,
  LightNovelDetail,
  LightNovelDirectory,
} from './types';
import readerStyles from '../novel/NovelReaderPage.module.css';
import styles from './LightNovelReader.module.css';

function readerFontStack(family: ReaderFontFamily): string {
  switch (family) {
    case 'serif':
      return 'var(--font-serif)';
    case 'kai':
      return 'var(--font-kai)';
    case 'fangsong':
      return 'var(--font-fangsong)';
    default:
      return 'var(--font-sans)';
  }
}

function themeVars(settings: ReaderSettings): CSSProperties {
  const theme = READER_THEME_MAP[settings.palette];
  return {
    '--rd-bg': theme.bg,
    '--rd-surface': theme.surface,
    '--rd-ink': theme.ink,
    '--rd-soft': theme.soft,
    '--rd-line': theme.line,
    '--rd-accent': theme.accent,
    '--rd-accent-ink': theme.accentInk,
    '--rd-shadow': theme.shadow,
    '--rd-petal': theme.petal,
    '--rd-page-width': `${settings.pageWidth}px`,
    '--rd-font-size': `${settings.fontSize}px`,
    '--rd-line-height': String(settings.lineHeight),
    '--rd-para-gap': `${settings.paragraphSpacing}px`,
    '--rd-letter-spacing': `${settings.letterSpacing}px`,
    '--rd-indent': `${settings.textIndent}em`,
    '--rd-align': settings.textAlign,
    '--rd-font': readerFontStack(settings.fontFamily),
    '--rd-comment-font-size': `${settings.commentFontSize}px`,
    colorScheme: theme.dark ? 'dark' : 'light',
  } as CSSProperties;
}

function scrollFraction(): number {
  const max = document.documentElement.scrollHeight - window.innerHeight;
  if (max <= 0) return 0;
  return Math.min(1, Math.max(0, window.scrollY / max));
}

export function LightNovelReaderPage() {
  const { aid = '', cid = '' } = useParams();
  const id = Number(aid);
  const chapterId = Number(cid);
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useSiteAuth();
  const detailOrigin = usePlaybackOrigin();
  const { theme: siteTheme } = useTheme();
  const { settings: appearanceSettings } = useAppearance();
  const direction = useScrollDirection();
  const [book, setBook] = useState<LightNovelDetail | null>(null);
  const [directory, setDirectory] = useState<LightNovelDirectory | null>(null);

  useStatsActivity({
    target:
      book && Number.isInteger(id) && id > 0
        ? {
            module: 'lightnovel',
            workId: String(id),
            title: book.title || '轻小说',
            cover: book.cover,
          }
        : null,
    active: true,
    mode: 'reading',
  });
  const [chapter, setChapter] = useState<LightNovelChapter | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [settings, setSettings] = useState<ReaderSettings>(readReaderSettings);
  const [chromeOpen, setChromeOpen] = useState(false);
  const [panelView, setPanelView] = useState<'main' | 'settings'>('main');
  const [sheet, setSheet] = useState<'directory' | 'bookmarks' | null>(null);
  const [chapterFraction, setChapterFraction] = useState(0);
  const [bookmarks, setBookmarks] = useState<ReaderBookmark[]>(() =>
    Number.isInteger(id) && id > 0 ? readLightNovelBookmarks(id) : [],
  );
  const [onShelf, setOnShelf] = useState(() =>
    Number.isInteger(id) && id > 0
      ? isOnShelf('lightnovel', String(id))
      : false,
  );
  const [lightbox, setLightbox] = useState<string | null>(null);
  const [fullscreen, setFullscreen] = useState(() =>
    Boolean(document.fullscreenElement),
  );
  const [fullscreenSupported] = useState(
    () => typeof document.documentElement.requestFullscreen === 'function',
  );
  const [chromeTop, setChromeTop] = useState(8);
  const hideTimer = useRef<number | null>(null);
  const saveTimer = useRef<number | null>(null);
  const fractionRef = useRef(0);
  const chapterRef = useRef<LightNovelChapter | null>(null);
  const restoredKey = useRef('');
  const lastLightTheme = useRef<ReaderThemeId>('paper');
  const lastSiteTheme = useRef(siteTheme);
  const theme = READER_THEME_MAP[settings.palette];
  const siteBackgroundOn = appearanceSettings.background.enabled;

  useDocumentTitle(
    chapter?.title
      ? `${chapter.title} - ${book?.title || '轻小说'}`
      : '轻小说阅读',
  );

  useEffect(() => {
    if (!Number.isInteger(id) || id <= 0) return;
    const controller = new AbortController();
    getLightNovelBook(id, controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) setBook(value);
      })
      .catch(() => undefined);
    getLightNovelDirectory(id, controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) setDirectory(value);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [id]);

  useEffect(() => {
    if (!Number.isInteger(id) || id <= 0 || !Number.isInteger(chapterId) || chapterId <= 0) {
      return;
    }
    const controller = new AbortController();
    // oxlint-disable-next-line react/set-state-in-effect
    setLoading(true);
    setError('');
    setChapter(null);
    getLightNovelChapter(id, chapterId, controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) setChapter(value);
      })
      .catch((reason: unknown) => {
        if (!controller.signal.aborted) {
          setError(
            reason instanceof Error ? reason.message : '正文加载失败',
          );
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [id, chapterId]);

  useEffect(() => {
    chapterRef.current = chapter;
  }, [chapter]);

  useEffect(() => {
    // 站点深浅色是上位设置：变化时把阅读配色拉回对应的浅色/夜间。
    if (lastSiteTheme.current === siteTheme) return;
    lastSiteTheme.current = siteTheme;
    const nextPalette: ReaderThemeId = siteTheme === 'dark' ? 'dark' : 'paper';
    // oxlint-disable-next-line react/set-state-in-effect
    setSettings((current) => {
      if (current.palette === nextPalette) return current;
      return saveReaderSettings({ ...current, palette: nextPalette });
    });
  }, [siteTheme]);

  useEffect(() => {
    const previous = document.body.style.backgroundColor;
    if (!siteBackgroundOn) {
      document.body.style.backgroundColor = theme.bg;
    }
    return () => {
      document.body.style.backgroundColor = previous;
    };
  }, [theme.bg, siteBackgroundOn]);

  useLayoutEffect(() => {
    if (!chromeOpen) return;
    const update = () => {
      const header = document.querySelector<HTMLElement>('[data-site-header]');
      const mode = appearanceSettings.layout.header;
      const hidden = mode === 'auto' && direction === 'down';
      const height = header?.offsetHeight ?? 0;
      // auto 模式展开时 header 还在滑入，rect 不能用来算位置；用 offsetHeight。
      const top = hidden
        ? 8
        : mode === 'static'
          ? Math.max(
              8,
              (header?.getBoundingClientRect().bottom ?? 0) + 8,
            )
          : Math.max(8, height + 8);
      // oxlint-disable-next-line react/set-state-in-effect
      setChromeTop(top);
    };
    update();
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, [chromeOpen, direction, appearanceSettings.layout.header]);

  const persist = useCallback(
    (fraction: number) => {
      const current = chapterRef.current;
      if (!current || !Number.isInteger(id) || id <= 0) return;
      saveLightNovelProgress(id, {
        chapterId: current.cid,
        chapterTitle: current.title,
        index: current.index,
        fraction,
        bookTitle: book?.title ?? '',
        cover: book?.cover ?? '',
        author: book?.author ?? '',
        updatedAt: Date.now(),
      });
    },
    [book?.author, book?.cover, book?.title, id],
  );

  useEffect(() => {
    if (!chapter || chapter.cid !== chapterId) return;
    const key = `${location.key}:${id}:${chapterId}`;
    if (restoredKey.current === key) return;
    restoredKey.current = key;
    const state = location.state as { fraction?: number } | null;
    const saved = readLightNovelProgress(id);
    const target =
      typeof state?.fraction === 'number'
        ? state.fraction
        : saved?.chapterId === chapter.cid
          ? saved.fraction
          : 0;
    setChapterFraction(target);
    fractionRef.current = target;
    const frame = requestAnimationFrame(() => {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      window.scrollTo(0, Math.max(0, target * max));
      persist(target);
    });
    return () => cancelAnimationFrame(frame);
  }, [chapter, chapterId, id, location.key, location.state, persist]);

  useEffect(() => {
    if (!chapter) return;
    const onScroll = () => {
      const fraction = scrollFraction();
      setChapterFraction(fraction);
      fractionRef.current = fraction;
      if (saveTimer.current) window.clearTimeout(saveTimer.current);
      saveTimer.current = window.setTimeout(() => persist(fraction), 800);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (saveTimer.current) window.clearTimeout(saveTimer.current);
      persist(fractionRef.current);
    };
  }, [chapter, persist]);

  useEffect(() => {
    if (!Number.isInteger(id) || id <= 0) return;
    const sync = () => setOnShelf(isOnShelf('lightnovel', String(id)));
    const onStorage = (event: StorageEvent) => {
      if (event.key === SHELF_STORAGE_KEY || event.key === null) sync();
    };
    sync();
    window.addEventListener(SHELF_EVENT, sync);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(SHELF_EVENT, sync);
      window.removeEventListener('storage', onStorage);
    };
  }, [id]);

  const scheduleHide = useCallback(() => {
    if (hideTimer.current) window.clearTimeout(hideTimer.current);
    if (!chromeOpen || settings.autoHideSeconds <= 0) return;
    hideTimer.current = window.setTimeout(
      () => setChromeOpen(false),
      settings.autoHideSeconds * 1000,
    );
  }, [chromeOpen, settings.autoHideSeconds]);

  useEffect(() => {
    scheduleHide();
    return () => {
      if (hideTimer.current) window.clearTimeout(hideTimer.current);
    };
  }, [scheduleHide]);

  const prev = chapter?.prev ?? null;
  const next = chapter?.next ?? null;
  const openChapter = useCallback(
    (target: LightNovelChapterRef) => {
      setSheet(null);
      setChromeOpen(false);
      navigate(`/lightnovel/${id}/read/${target.id}`, {
        state: { ...detailLinkState(detailOrigin), fraction: 0 },
      });
    },
    [detailOrigin, id, navigate],
  );

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setChromeOpen(false);
        setSheet(null);
        setLightbox(null);
        return;
      }
      if (event.key === 'ArrowLeft' && prev) {
        openChapter(prev);
      } else if (event.key === 'ArrowRight' && next) {
        openChapter(next);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [next, openChapter, prev]);

  const handleReaderClick = (event: MouseEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    if (target.closest('a,button,input,figure,[data-reader-ui]')) return;
    setChromeOpen((value) => !value);
  };

  const seekTo = (fraction: number) => {
    const max = document.documentElement.scrollHeight - window.innerHeight;
    window.scrollTo({ top: Math.max(0, fraction * max), behavior: 'smooth' });
    setChapterFraction(fraction);
    fractionRef.current = fraction;
    persist(fraction);
  };

  const updateSettings = (patch: Partial<ReaderSettings>) => {
    setSettings((current) => {
      const next = { ...current, ...patch };
      saveReaderSettings(next);
      return next;
    });
  };

  const resetSettings = () => {
    setSettings(DEFAULT_READER_SETTINGS);
    saveReaderSettings(DEFAULT_READER_SETTINGS);
  };

  const toggleTheme = () => {
    setSettings((current) => {
      let nextTheme: ReaderThemeId;
      if (current.palette === 'dark' || current.palette === 'black') {
        nextTheme = lastLightTheme.current;
      } else {
        lastLightTheme.current = current.palette;
        nextTheme = 'dark';
      }
      return saveReaderSettings({ ...current, palette: nextTheme });
    });
  };

  const toggleFullscreen = () => {
    if (!fullscreenSupported) return;
    if (document.fullscreenElement) {
      void document.exitFullscreen();
      setFullscreen(false);
      return;
    }
    void document.documentElement.requestFullscreen().then(
      () => setFullscreen(true),
      () => setFullscreen(false),
    );
  };

  const handleShelf = () => {
    if (!book || !Number.isInteger(id)) return;
    if (onShelf) {
      removeFromShelf('lightnovel', String(id));
      return;
    }
    if (!user) {
      navigate(`/login?redirect=${encodeURIComponent(`/lightnovel/${id}`)}`);
      return;
    }
    addToShelf({
      mediaType: 'lightnovel',
      id: String(id),
      title: book.title,
      author: book.author,
      cover: book.cover,
      category: book.category,
    });
  };

  const addCurrentBookmark = () => {
    if (!chapter) return;
    const excerpt =
      chapter.blocks.find((block) => block.type === 'text')?.text.slice(0, 80) ??
      '';
    const bookmark: ReaderBookmark = {
      id: `${chapter.cid}:${Date.now()}`,
      chapterId: String(chapter.cid),
      chapterTitle: chapter.title,
      fraction: fractionRef.current,
      excerpt,
      createdAt: Date.now(),
    };
    setBookmarks(addLightNovelBookmark(id, bookmark));
    setSheet('bookmarks');
  };

  const selectBookmark = (bookmark: ReaderBookmark) => {
    const targetId = Number(bookmark.chapterId);
    if (!Number.isInteger(targetId)) return;
    setSheet(null);
    setChromeOpen(false);
    if (targetId === chapterId) {
      seekTo(bookmark.fraction);
      return;
    }
    navigate(`/lightnovel/${id}/read/${targetId}`, {
      state: { ...detailLinkState(detailOrigin), fraction: bookmark.fraction },
    });
  };

  const removeBookmark = (bookmarkId: string) => {
    setBookmarks(removeLightNovelBookmark(id, bookmarkId));
  };

  const bookmarked = bookmarks.some(
    (bookmark) => bookmark.chapterId === String(chapterId),
  );
  const chapterTitle = chapter?.title || '正在加载…';

  if (!Number.isInteger(id) || !Number.isInteger(chapterId)) {
    return (
      <div className={readerStyles.reader}>
        <div className={readerStyles.errorCard}>
          <h1>链接不完整</h1>
          <p>缺少作品或章节编号。</p>
          <Link to="/browse?type=lightnovel" className={readerStyles.errorLink}>
            返回轻小说频道
          </Link>
        </div>
      </div>
    );
  }

  if (error && !chapter) {
    return (
      <div className={readerStyles.reader} style={themeVars(settings)}>
        <div className={readerStyles.errorCard}>
          <span className={readerStyles.kicker}>READER</span>
          <h1>这一章没打开</h1>
          <p>{error}</p>
          <div className={readerStyles.errorActions}>
            <button
              type="button"
              className={readerStyles.errorButton}
              onClick={() => window.location.reload()}
            >
              重试
            </button>
            <Link
              to={`/lightnovel/${id}`}
              state={playbackDetailState(detailOrigin)}
              className={readerStyles.errorLink}
            >
              返回目录
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className={readerStyles.reader}
      style={themeVars(settings)}
      data-site-bg={siteBackgroundOn}
      data-decor={settings.decor}
      onClick={handleReaderClick}
    >
      <article className={readerStyles.paper}>
        {loading && !chapter && <ReaderLoading />}

        {chapter && (
          <>
            {settings.showChapterTitle ? (
              <header className={readerStyles.chapterHead}>
                <span className={readerStyles.kicker}>LIGHT NOVEL</span>
                <h1>{chapter.title || chapterTitle}</h1>
                <div className={readerStyles.chapterMeta}>
                  {chapter.volume ? `${chapter.volume} · ` : ''}
                  第 {chapter.index + 1} / {chapter.total} 章
                  <span className={readerStyles.sourceTag}>文库8</span>
                </div>
              </header>
            ) : (
              <div className={readerStyles.chapterMetaCompact}>
                第 {chapter.index + 1} / {chapter.total} 章
              </div>
            )}

            <div className={readerStyles.body}>
              {chapter.blocks.map((block, index) =>
                block.type === 'text' ? (
                  <p key={`text-${index}`}>{block.text}</p>
                ) : (
                  <figure
                    key={`image-${index}`}
                    className={styles.imageBlock}
                    onClick={(event) => {
                      event.stopPropagation();
                      setLightbox(block.src);
                    }}
                  >
                    <img
                      src={block.src}
                      alt={block.alt || '插图'}
                      loading="lazy"
                    />
                  </figure>
                ),
              )}
            </div>

            <footer className={readerStyles.chapterNav}>
              {prev ? (
                <Link
                  to={`/lightnovel/${id}/read/${prev.id}`}
                  state={{ ...detailLinkState(detailOrigin), fraction: 0 }}
                  className={readerStyles.navButton}
                >
                  <ArrowLeft size={14} />
                  上一章
                </Link>
              ) : (
                <span className={clsx(readerStyles.navButton, readerStyles.disabled)}>
                  <ArrowLeft size={14} />
                  上一章
                </span>
              )}
              <Link
                to={`/lightnovel/${id}`}
                state={playbackDetailState(detailOrigin)}
                className={readerStyles.navMiddle}
              >
                <List size={14} />
                返回目录
              </Link>
              {next ? (
                <Link
                  to={`/lightnovel/${id}/read/${next.id}`}
                  state={{ ...detailLinkState(detailOrigin), fraction: 0 }}
                  className={readerStyles.navButton}
                >
                  下一章
                  <ArrowRight size={14} />
                </Link>
              ) : (
                <span className={clsx(readerStyles.navButton, readerStyles.disabled)}>
                  下一章
                  <ArrowRight size={14} />
                </span>
              )}
            </footer>
          </>
        )}
      </article>

      <p className={readerStyles.hint}>
        轻点页面任意位置唤出菜单 · 键盘 ← → 翻章 · 插图点击放大
      </p>

      <button
        type="button"
        className={clsx(readerStyles.sideButton, readerStyles.sidePrev)}
        data-side-buttons={settings.sideButtons}
        onClick={() => prev && openChapter(prev)}
        disabled={!prev}
        aria-label="上一章"
        title="上一章"
      >
        <ChevronLeft size={20} />
        <span className={readerStyles.sideLabel}>上一章</span>
      </button>
      <button
        type="button"
        className={clsx(readerStyles.sideButton, readerStyles.sideNext)}
        data-side-buttons={settings.sideButtons}
        onClick={() => next && openChapter(next)}
        disabled={!next}
        aria-label="下一章"
        title="下一章"
      >
        <ChevronRight size={20} />
        <span className={readerStyles.sideLabel}>下一章</span>
      </button>

      {chromeOpen && (
        <>
          <ReaderTopBar
            topOffset={chromeTop}
            bookTitle={book?.title || '轻小说'}
            chapterTitle={chapterTitle}
            onBack={() =>
              navigate(`/lightnovel/${id}`, {
                state: playbackDetailState(detailOrigin),
              })
            }
            onOpenDirectory={() => setSheet('directory')}
            onOpenSettings={() => {
              setPanelView('settings');
              setChromeOpen(true);
            }}
            onClose={() => {
              setChromeOpen(false);
              setPanelView('main');
            }}
          />
          <ReaderPanel
            settings={settings}
            theme={theme}
            view={panelView}
            chapterIndex={chapter?.index ?? 0}
            chapterCount={chapter?.total ?? 0}
            chapterFraction={chapterFraction}
            bookmarked={bookmarked}
            onShelf={onShelf}
            shelfDisabled={!book}
            fullscreen={fullscreen}
            fullscreenSupported={fullscreenSupported}
            hasPrev={Boolean(prev)}
            hasNext={Boolean(next)}
            onPrev={() => prev && openChapter(prev)}
            onNext={() => next && openChapter(next)}
            onSeek={seekTo}
            onToggleShelf={handleShelf}
            onOpenBookmarks={() => setSheet('bookmarks')}
            onOpenDirectory={() => setSheet('directory')}
            onOpenSettings={() => setPanelView('settings')}
            onCloseSettings={() => setPanelView('main')}
            onClose={() => {
              setChromeOpen(false);
              setPanelView('main');
            }}
            onToggleTheme={toggleTheme}
            onToggleFullscreen={toggleFullscreen}
            onUpdateSettings={updateSettings}
            onResetSettings={resetSettings}
            onInteract={scheduleHide}
            showCommentsSettings={false}
          />
        </>
      )}

      {sheet === 'directory' && (
        <LightNovelDirectorySheet
          volumes={directory?.volumes ?? []}
          chapters={directory?.chapters ?? []}
          currentId={chapterId}
          loading={!directory}
          onSelect={openChapter}
          onClose={() => setSheet(null)}
        />
      )}

      {sheet === 'bookmarks' && (
        <BookmarkSheet
          bookmarks={bookmarks}
          canAdd={Boolean(chapter)}
          onAdd={addCurrentBookmark}
          onSelect={selectBookmark}
          onRemove={removeBookmark}
          onClose={() => setSheet(null)}
        />
      )}

      {lightbox && (
        <div
          className={styles.lightbox}
          onClick={() => setLightbox(null)}
          data-reader-ui
          role="dialog"
          aria-modal="true"
          aria-label="插图预览"
        >
          <button
            type="button"
            className={styles.lightboxClose}
            onClick={() => setLightbox(null)}
            aria-label="关闭插图"
          >
            <X size={20} />
          </button>
          <img
            src={lightbox}
            alt="插图"
            onClick={(event) => event.stopPropagation()}
          />
        </div>
      )}
    </div>
  );
}

/** 文库8 有时响应偏慢，用一本会呼吸的小书告诉用户内容还在路上。 */
function ReaderLoading() {
  return (
    <div className={styles.loadingStage} role="status" aria-live="polite">
      <div className={styles.loadingBook} aria-hidden="true">
        <span className={styles.sparkleA}>✦</span>
        <span className={styles.sparkleB}>✦</span>
        <span className={styles.sparkleC}>✦</span>
        <span className={styles.bookFace}>
          <span className={styles.eye} />
          <span className={styles.eye} />
          <span className={styles.smile} />
        </span>
        <span className={styles.pageEdge} />
      </div>
      <p className={styles.loadingText}>
        正在翻开书页
        <span className={styles.loadingDots}>
          <i />
          <i />
          <i />
        </span>
      </p>
      <span className={styles.loadingHint}>
        文库8 有时候会慢一点，马上就好
      </span>
    </div>
  );
}
