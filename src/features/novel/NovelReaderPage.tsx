import clsx from 'clsx';
import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Headphones,
  List,
  MessageCircle,
  Search,
  X,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useSiteAuth } from '../../app/providers/site-auth-context';
import { ListenAlongController } from '../audio/ListenAlongController';
import type { ListenRange } from '../audio/listen-along';
import { useAppearance } from '../../hooks/useAppearance';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { useScrollDirection } from '../../hooks/useScrollDirection';
import { useTheme } from '../../hooks/useTheme';
import { formatPlayCount } from '../../lib/format/number';
import { useStatsActivity } from '../../lib/stats/useStatsActivity';
import {
  playbackDetailState,
  usePlaybackOrigin,
} from '../../lib/navigation/detail-back';
import { getChapter, getChapterIdeas } from '../../lib/fanqie/api';
import type {
  FanqieChapter,
  FanqieChapterContent,
  FanqieChapterIdeas,
  FanqieDirectory,
} from '../../lib/fanqie/types';
import {
  SHELF_EVENT,
  SHELF_STORAGE_KEY,
  addToShelf,
  isOnShelf,
  removeFromShelf,
} from '../../lib/shelf/shelf';
import {
  ReaderPanel,
  ReaderTopBar,
} from './components/ReaderChrome';
import {
  BookmarkSheet,
  DirectorySheet,
  ParagraphCommentsSheet,
} from './components/ReaderSheets';
import { loadDirectoryCached } from './directory-cache';
import { saveProgress } from './progress';
import {
  addBookmark,
  readBookmarks,
  removeBookmark,
  type ReaderBookmark,
} from './reader-bookmarks';
import {
  DEFAULT_READER_SETTINGS,
  READER_THEME_MAP,
  readReaderSettings,
  saveReaderSettings,
  type ReaderFontFamily,
  type ReaderSettings,
  type ReaderThemeId,
} from './reader-settings';
import styles from './NovelReaderPage.module.css';

interface Paragraph {
  text: string;
  start: number;
  /** 上游 `p[idx]`，段评接口按它定位。 */
  index: number;
}

function splitParagraphs(text: string): Paragraph[] {
  const output: Paragraph[] = [];
  const pattern = /[^\n]+/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text)) !== null) {
    const raw = match[0];
    const trimmed = raw.trim();
    if (!trimmed) continue;
    output.push({
      text: trimmed,
      start: match.index + raw.indexOf(trimmed),
      index: output.length,
    });
  }
  return output;
}

function buildParagraphs(content: FanqieChapterContent): Paragraph[] {
  if (!content.paragraphs?.length) return splitParagraphs(content.text);
  let cursor = 0;
  return content.paragraphs.map((paragraph) => {
    const found = content.text.indexOf(paragraph.text, cursor);
    const start = found >= 0 ? found : cursor;
    cursor = start + paragraph.text.length;
    return { text: paragraph.text, start, index: paragraph.index };
  });
}

function makeExcerpt(text: string, fraction: number): string {
  if (!text) return '';
  const index = Math.floor(text.length * fraction);
  return text
    .slice(Math.max(0, index - 20), index + 48)
    .replace(/\s+/g, ' ')
    .trim();
}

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

export function NovelReaderPage() {
  const { id = '', chapterId = '' } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const detailOrigin = usePlaybackOrigin();
  const { user: siteUser } = useSiteAuth();
  const { theme: siteTheme } = useTheme();
  const { settings: appearanceSettings } = useAppearance();
  const direction = useScrollDirection();
  const [content, setContent] = useState<FanqieChapterContent | null>(null);
  const [directory, setDirectory] = useState<FanqieDirectory | null>(null);
  const [directoryError, setDirectoryError] = useState('');

  useStatsActivity({
    target: directory
      ? {
          module: 'novel',
          workId: id,
          title: directory.title || '小说',
          cover: directory.cover,
        }
      : null,
    active: true,
    mode: 'reading',
  });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [settings, setSettings] = useState<ReaderSettings>(readReaderSettings);
  const [chromeOpen, setChromeOpen] = useState(false);
  const [panelView, setPanelView] = useState<'main' | 'settings'>('main');
  const [sheet, setSheet] = useState<'directory' | 'bookmarks' | null>(null);
  const [ideas, setIdeas] = useState<FanqieChapterIdeas | null>(null);
  const [paraSheet, setParaSheet] = useState<{
    index: number;
    count: number;
    excerpt: string;
  } | null>(null);
  const [chapterFraction, setChapterFraction] = useState(0);
  const [bookmarks, setBookmarks] = useState<ReaderBookmark[]>(() =>
    readBookmarks(id),
  );
  const [onShelf, setOnShelf] = useState(() => isOnShelf('novel', id));
  const [toast, setToast] = useState('');
  const [findOpen, setFindOpen] = useState(false);
  const [findQuery, setFindQuery] = useState('');
  const [findIndex, setFindIndex] = useState(0);
  const [fullscreen, setFullscreen] = useState(() =>
    Boolean(document.fullscreenElement),
  );
  const [fullscreenSupported] = useState(
    () => typeof document.documentElement.requestFullscreen === 'function',
  );
  const [chromeTop, setChromeTop] = useState(8);
  const listenParams = useMemo(
    () => new URLSearchParams(location.search),
    [location.search],
  );
  const listenMode = listenParams.get('listen') === '1';
  const listenAudioBook = listenParams.get('audio') ?? '';
  const listenAudioItem = listenParams.get('aitem') ?? '';
  const listenTone = listenParams.get('atone') ?? '';
  const [listenRange, setListenRange] = useState<ListenRange | null>(null);

  const findInputRef = useRef<HTMLInputElement>(null);
  const hideTimer = useRef<number | null>(null);
  const toastTimer = useRef<number | null>(null);
  const pendingFraction = useRef<number | null>(null);
  const lastLightTheme = useRef<ReaderThemeId>('paper');
  const lastSiteTheme = useRef(siteTheme);

  const theme = READER_THEME_MAP[settings.palette];
  const siteBackgroundOn = appearanceSettings.background.enabled;

  useDocumentTitle(
    content?.title
      ? `${content.title} · ${directory?.title || '小说'}`
      : '阅读',
  );

  // 换章时需要先清空上一章正文，这是外部数据同步。
  useEffect(() => {
    if (!id || !chapterId) return;
    const controller = new AbortController();
    // oxlint-disable-next-line react/set-state-in-effect
    setLoading(true);
    setError('');
    setContent(null);
    setIdeas(null);
    getChapter(id, chapterId, controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) setContent(value);
      })
      .catch((reason: unknown) => {
        if (!controller.signal.aborted) {
          setError(reason instanceof Error ? reason.message : '章节加载失败');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [id, chapterId]);

  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    // oxlint-disable-next-line react/set-state-in-effect
    setDirectoryError('');
    loadDirectoryCached(id, controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) setDirectory(value);
      })
      .catch((reason: unknown) => {
        if (!controller.signal.aborted) {
          setDirectoryError(
            reason instanceof Error ? reason.message : '目录加载失败',
          );
        }
      });
    return () => controller.abort();
  }, [id]);

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect
    setBookmarks(readBookmarks(id));
  }, [id]);

  useEffect(() => {
    if (!id) return;
    const sync = () => setOnShelf(isOnShelf('novel', id));
    const onStorage = (event: StorageEvent) => {
      if (event.key === SHELF_STORAGE_KEY || event.key === null) sync();
    };
    // oxlint-disable-next-line react/set-state-in-effect
    sync();
    window.addEventListener(SHELF_EVENT, sync);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(SHELF_EVENT, sync);
      window.removeEventListener('storage', onStorage);
    };
  }, [id]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [chapterId]);

  const chapterIndex = useMemo(() => {
    if (!directory) return -1;
    return directory.chapters.findIndex((chapter) => chapter.id === chapterId);
  }, [directory, chapterId]);
  const prevChapter =
    directory && chapterIndex > 0
      ? directory.chapters[chapterIndex - 1]
      : null;
  const nextChapter =
    directory && chapterIndex >= 0 && chapterIndex < directory.chapters.length - 1
      ? directory.chapters[chapterIndex + 1]
      : null;
  const chapterVersion = useMemo(
    () =>
      directory?.chapters.find((chapter) => chapter.id === chapterId)?.version ??
      '',
    [directory, chapterId],
  );

  // 段评是装饰：失败就不显示气泡，不影响正文。
  // 等目录回来再请求，避免先拿空版本请求一次、目录到了又请求一次。
  const directoryReady = Boolean(directory) || Boolean(directoryError);
  useEffect(() => {
    if (
      !id ||
      !chapterId ||
      !settings.paragraphComments ||
      !directoryReady
    ) {
      // oxlint-disable-next-line react/set-state-in-effect
      setIdeas(null);
      return;
    }
    const controller = new AbortController();
    // oxlint-disable-next-line react/set-state-in-effect
    setIdeas(null);
    getChapterIdeas(id, chapterId, chapterVersion, controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) setIdeas(value);
      })
      .catch(() => {
        if (!controller.signal.aborted) setIdeas(null);
      });
    return () => controller.abort();
  }, [
    id,
    chapterId,
    chapterVersion,
    settings.paragraphComments,
    directoryReady,
  ]);

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect
    setParaSheet(null);
  }, [chapterId]);

  useEffect(() => {
    if (!id || !content) return;
    const index = chapterIndex >= 0 ? chapterIndex : 0;
    saveProgress(id, {
      chapterId,
      chapterTitle:
        content.title || (chapterIndex >= 0 ? `第 ${index + 1} 章` : '正文'),
      index,
      bookTitle: directory?.title ?? '',
      cover: directory?.cover ?? '',
      updatedAt: Date.now(),
    });
  }, [id, chapterId, content, chapterIndex, directory]);

  // 滚动时更新本章进度，供底栏进度条和全书百分比使用。
  useEffect(() => {
    let frame = 0;
    const update = () => {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      const value = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
      setChapterFraction(value);
    };
    const onScroll = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        update();
      });
    };
    // oxlint-disable-next-line react/set-state-in-effect
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, [chapterId, content, settings]);

  useEffect(() => {
    if (lastSiteTheme.current === siteTheme) return;
    lastSiteTheme.current = siteTheme;
    const nextPalette: ReaderThemeId = siteTheme === 'dark' ? 'dark' : 'paper';
    // 站点深浅色是上位设置：变化时把阅读配色拉回对应的浅色/夜间。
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
    if (!chromeOpen && !findOpen) return;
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
  }, [chromeOpen, findOpen, direction, appearanceSettings.layout.header]);

  useEffect(() => {
    const onChange = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.isContentEditable;
      if (event.key === 'Escape') {
        if (findOpen) {
          setFindOpen(false);
          return;
        }
        if (paraSheet) {
          setParaSheet(null);
          return;
        }
        if (sheet) {
          setSheet(null);
          return;
        }
        if (panelView === 'settings') {
          setPanelView('main');
          return;
        }
        if (chromeOpen) {
          setChromeOpen(false);
          setPanelView('main');
        }
        return;
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f') {
        event.preventDefault();
        setChromeOpen(false);
        setFindOpen(true);
        return;
      }
      if (typing) return;
      if (event.key === 'ArrowLeft' && prevChapter) {
        navigate(`/novel/${id}/read/${prevChapter.id}`);
      } else if (event.key === 'ArrowRight' && nextChapter) {
        navigate(`/novel/${id}/read/${nextChapter.id}`);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    id,
    navigate,
    nextChapter,
    prevChapter,
    findOpen,
    sheet,
    paraSheet,
    panelView,
    chromeOpen,
  ]);

  useEffect(() => {
    if (!findOpen) return;
    findInputRef.current?.focus();
  }, [findOpen]);

  useEffect(() => {
    const state = location.state as { fraction?: number } | null;
    if (!state || typeof state.fraction !== 'number') return;
    pendingFraction.current = state.fraction;
    navigate(location.pathname, { replace: true, state: null });
  }, [location.state, location.pathname, navigate]);

  useEffect(() => {
    if (!content || pendingFraction.current == null) return;
    const fraction = pendingFraction.current;
    pendingFraction.current = null;
    const frame = requestAnimationFrame(() => {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      window.scrollTo({
        top: Math.max(0, max * fraction),
        behavior: 'instant',
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [content]);

  const clearHideTimer = useCallback(() => {
    if (hideTimer.current) {
      window.clearTimeout(hideTimer.current);
      hideTimer.current = null;
    }
  }, []);

  const scheduleHide = useCallback(() => {
    clearHideTimer();
    if (!chromeOpen || panelView !== 'main' || sheet || findOpen) return;
    if (!settings.autoHideSeconds) return;
    hideTimer.current = window.setTimeout(() => {
      setChromeOpen(false);
      setPanelView('main');
    }, settings.autoHideSeconds * 1000);
  }, [
    chromeOpen,
    panelView,
    sheet,
    findOpen,
    settings.autoHideSeconds,
    clearHideTimer,
  ]);

  useEffect(() => {
    if (!chromeOpen || panelView !== 'main' || sheet || findOpen) {
      clearHideTimer();
      return;
    }
    scheduleHide();
    return clearHideTimer;
  }, [chromeOpen, panelView, sheet, findOpen, scheduleHide, clearHideTimer]);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(''), 2200);
  }, []);

  useEffect(
    () => () => {
      if (toastTimer.current) window.clearTimeout(toastTimer.current);
    },
    [],
  );

  const updateSettings = useCallback((patch: Partial<ReaderSettings>) => {
    setSettings((current) => saveReaderSettings({ ...current, ...patch }));
  }, []);

  const resetSettings = useCallback(() => {
    setSettings(saveReaderSettings({ ...DEFAULT_READER_SETTINGS }));
    showToast('已恢复默认阅读设置');
  }, [showToast]);

  const toggleTheme = useCallback(() => {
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
  }, []);

  const seekTo = useCallback((fraction: number) => {
    const clamped = Math.min(1, Math.max(0, fraction));
    const max = document.documentElement.scrollHeight - window.innerHeight;
    window.scrollTo({ top: Math.max(0, max * clamped), behavior: 'instant' });
    setChapterFraction(clamped);
  }, []);

  const openChapter = useCallback(
    (chapter: FanqieChapter) => {
      setSheet(null);
      setChromeOpen(false);
      setPanelView('main');
      if (chapter.id === chapterId) {
        window.scrollTo({ top: 0, behavior: 'instant' });
        return;
      }
      navigate(`/novel/${id}/read/${chapter.id}`);
    },
    [chapterId, id, navigate],
  );

  const openBookmarks = useCallback(() => {
    setBookmarks(readBookmarks(id));
    setSheet('bookmarks');
  }, [id]);

  const toggleShelf = useCallback(() => {
    if (!directory) return;
    if (onShelf) {
      removeFromShelf('novel', id);
      showToast('已移出书架');
      return;
    }
    if (!siteUser) {
      showToast('登录后才能加入书架');
      navigate(`/login?redirect=${encodeURIComponent(location.pathname)}`);
      return;
    }
    addToShelf({
      mediaType: 'novel',
      id,
      title: directory.title,
      author: directory.author,
      cover: directory.cover,
      category: '',
    });
    showToast('已加入书架');
  }, [directory, id, onShelf, showToast, siteUser, navigate, location.pathname]);

  const addCurrentBookmark = useCallback(() => {
    if (!content) return;
    const now = Date.now();
    const bookmark: ReaderBookmark = {
      id: `${chapterId}:${now}`,
      chapterId,
      chapterTitle:
        content.title ||
        (chapterIndex >= 0 ? `第 ${chapterIndex + 1} 章` : '正文'),
      fraction: chapterFraction,
      excerpt: makeExcerpt(content.text, chapterFraction),
      createdAt: now,
    };
    setBookmarks(addBookmark(id, bookmark));
    showToast('已添加书签');
  }, [content, chapterId, chapterIndex, chapterFraction, id, showToast]);

  const deleteBookmark = useCallback(
    (bookmarkId: string) => {
      setBookmarks(removeBookmark(id, bookmarkId));
      showToast('已删除书签');
    },
    [id, showToast],
  );

  const openBookmark = useCallback(
    (bookmark: ReaderBookmark) => {
      setSheet(null);
      setChromeOpen(false);
      setPanelView('main');
      if (bookmark.chapterId === chapterId) {
        seekTo(bookmark.fraction);
        return;
      }
      navigate(`/novel/${id}/read/${bookmark.chapterId}`, {
        state: { fraction: bookmark.fraction },
      });
    },
    [chapterId, id, navigate, seekTo],
  );

  const openFind = useCallback(() => {
    setChromeOpen(false);
    setPanelView('main');
    setFindOpen(true);
  }, []);

  const toggleFullscreen = useCallback(async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await document.documentElement.requestFullscreen();
      }
    } catch {
      showToast('当前浏览器不支持全屏');
    }
  }, [showToast]);

  const findNeedle = findQuery.trim();
  const matches = useMemo(() => {
    if (!findNeedle || !content?.text) return [];
    const haystack = content.text.toLowerCase();
    const needle = findNeedle.toLowerCase();
    const output: number[] = [];
    let from = 0;
    while (output.length < 500) {
      const index = haystack.indexOf(needle, from);
      if (index < 0) break;
      output.push(index);
      from = index + Math.max(1, needle.length);
    }
    return output;
  }, [content, findNeedle]);
  const activeMatch = matches.length > 0 ? findIndex % matches.length : 0;

  useEffect(() => {
    if (!findOpen || !findNeedle || matches.length === 0) return;
    const element = document.querySelector(
      `[data-reader-match="${activeMatch}"]`,
    );
    element?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [activeMatch, findOpen, findNeedle, matches.length]);

  const moveFind = (delta: number) => {
    if (matches.length === 0) return;
    setFindIndex(
      (current) => (current + delta + matches.length) % matches.length,
    );
  };

  const paragraphs = useMemo(
    () => (content ? buildParagraphs(content) : []),
    [content],
  );

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect
    setListenRange(null);
  }, [chapterId]);
  const initialListenScrollRef = useRef(false);

  const listenKey = listenRange
    ? `${listenRange.paraIndex}:${listenRange.start}:${listenRange.end}:${
        listenRange.endPara ?? ''
      }:${listenRange.endOff ?? ''}`
    : '';
  const lastListenParaRef = useRef<number | null>(null);

  useEffect(() => {
    if (!listenKey) {
      lastListenParaRef.current = null;
      initialListenScrollRef.current = false;
      return;
    }
    const paraIndex = listenRange?.paraIndex ?? null;
    // 段落切换时一定滚到新段落；同一段里的逐句高亮只在离开视野时滚。
    const paraChanged = lastListenParaRef.current !== paraIndex;
    const mark = document.querySelector<HTMLElement>('[data-listen-mark]');
    const element =
      mark ??
      document.querySelector<HTMLElement>(
        `[data-para-index="${paraIndex ?? 0}"]`,
      );
    // 正文还没渲染时先不记段落，等 paragraphs 变化后重试。
    if (!element) return;
    lastListenParaRef.current = paraIndex;
    const rect = element.getBoundingClientRect();
    const topSafe = 110;
    const bottomSafe = window.innerHeight - 150;
    if (
      paraChanged ||
      rect.top < topSafe ||
      rect.bottom > bottomSafe ||
      rect.top > bottomSafe
    ) {
      // 第一次进入阅读页直接跳过去，不慢慢滚；后续才用平滑滚动。
      const behavior = initialListenScrollRef.current ? 'smooth' : 'auto';
      initialListenScrollRef.current = true;
      element.scrollIntoView({ block: 'center', behavior });
    }
    // paragraphs.length 让正文晚于高亮到达时也能补一次定位。
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [listenKey, paragraphs.length]);
  const ideasByParagraph = useMemo(
    () =>
      new Map(
        (ideas?.paragraphs ?? []).map((idea) => [idea.index, idea] as const),
      ),
    [ideas],
  );

  const bookmarked = bookmarks.some((item) => item.chapterId === chapterId);
  const chapterTitle =
    content?.title ||
    (chapterIndex >= 0 ? `第 ${chapterIndex + 1} 章` : '正在加载…');

  const handleReaderClick = (event: MouseEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement | null;
    if (target?.closest('[data-reader-ui]')) return;
    if (target?.closest('a, button, input, textarea, select')) return;
    if (window.getSelection()?.toString()) return;
    if (findOpen) {
      setFindOpen(false);
      return;
    }
    if (chromeOpen) {
      setChromeOpen(false);
      setPanelView('main');
    } else {
      setChromeOpen(true);
      setPanelView('main');
    }
  };

  if (!id || !chapterId) {
    return (
      <div className={styles.reader} style={themeVars(settings)}>
        <div className={styles.errorCard}>
          <span className={styles.kicker}>READER</span>
          <h1>没找到这一章</h1>
          <p>链接里缺少作品或章节编号。</p>
          <Link to="/browse?type=novel" className={styles.errorButton}>
            返回书库
          </Link>
        </div>
      </div>
    );
  }

  if (error && !content) {
    return (
      <div className={styles.reader} style={themeVars(settings)}>
        <div className={styles.errorCard}>
          <span className={styles.kicker}>READER</span>
          <h1>这一章没打开</h1>
          <p>{error}</p>
          <div className={styles.errorActions}>
            <button
              type="button"
              className={styles.errorButton}
              onClick={() => window.location.reload()}
            >
              重试
            </button>
            <Link
              to={`/novel/${id}`}
              state={playbackDetailState(detailOrigin)}
              className={styles.errorLink}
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
      className={styles.reader}
      style={themeVars(settings)}
      data-site-bg={siteBackgroundOn}
      data-decor={settings.decor}
      onClick={handleReaderClick}
    >
      {listenMode && (
        <ListenAlongController
          bookId={id}
          chapterId={chapterId}
          audioBookId={listenAudioBook}
          audioItemId={listenAudioItem}
          atone={listenTone}
          chapterTitle={content?.title ?? ''}
          paragraphs={paragraphs}
          onRange={setListenRange}
        />
      )}
      <article className={styles.paper}>
        {loading && <ReaderSkeleton />}

        {!loading && content && (
          <>
            {settings.showChapterTitle ? (
              <header className={styles.chapterHead}>
                <span className={styles.kicker}>CHAPTER</span>
                <h1>{chapterTitle}</h1>
                <div className={styles.chapterMeta}>
                  {chapterIndex >= 0 && directory
                    ? `第 ${chapterIndex + 1} / ${directory.chapters.length} 章`
                    : '正文'}
                  <span className={styles.sourceTag}>
                    {content.source === 'batch' ? '备用正文' : '正文'}
                  </span>
                </div>
              </header>
            ) : (
              <div className={styles.chapterMetaCompact}>
                {chapterIndex >= 0 && directory
                  ? `第 ${chapterIndex + 1} / ${directory.chapters.length} 章`
                  : '正文'}
              </div>
            )}

            {listenMode && !listenRange && (
              <div className={styles.listenHint} data-reader-ui>
                <Headphones size={14} />
                <span>
                  边听边读：在听书页开始播放后，这里会自动跟着高亮；如果一直没有，可能是本章字幕和正文对不上。
                </span>
                <Link to={`/novel/${listenAudioBook || id}/listen`}>
                  去听书页
                </Link>
              </div>
            )}

            <div className={styles.body}>
              {paragraphs.map((paragraph, index) => {
                const end = paragraph.start + paragraph.text.length;
                const localMatches =
                  findOpen && findNeedle
                    ? matches
                        .map((position, globalIndex) => ({
                          position,
                          globalIndex,
                        }))
                        .filter(
                          ({ position }) =>
                            position >= paragraph.start &&
                            position + findNeedle.length <= end,
                        )
                    : [];
                const idea = settings.paragraphComments
                  ? ideasByParagraph.get(paragraph.index)
                  : undefined;
                const bubble = idea ? (
                  <button
                    type="button"
                    className={styles.paraBubble}
                    data-reader-ui
                    onClick={(event) => {
                      event.stopPropagation();
                      setParaSheet({
                        index: paragraph.index,
                        count: idea.count,
                        excerpt: paragraph.text.slice(0, 60),
                      });
                    }}
                    aria-label={`本段 ${idea.count} 条段评`}
                    title={`本段 ${idea.count} 条段评`}
                  >
                    <MessageCircle size={11} />
                    {formatPlayCount(idea.count) || idea.count}
                  </button>
                ) : null;
                const key = `${chapterId}-${paragraph.index}-${index}`;
                const listenStartPara = listenRange?.paraIndex ?? -1;
                const listenEndPara = listenRange
                  ? (listenRange.endPara ?? listenRange.paraIndex)
                  : -1;
                const inListen = Boolean(
                  listenRange &&
                    paragraph.index >= listenStartPara &&
                    paragraph.index <= listenEndPara,
                );
                const length = paragraph.text.length;
                let listenStart = 0;
                let listenEnd = 0;
                if (inListen && listenRange) {
                  const isStart = paragraph.index === listenStartPara;
                  const isEnd = paragraph.index === listenEndPara;
                  listenStart = isStart
                    ? Math.max(0, Math.min(listenRange.start, length))
                    : 0;
                  if (isStart && isEnd) {
                    listenEnd = Math.max(
                      listenStart,
                      Math.min(listenRange.end, length),
                    );
                  } else if (isEnd) {
                    listenEnd = Math.max(
                      0,
                      Math.min(listenRange.endOff ?? length, length),
                    );
                  } else {
                    listenEnd = length;
                  }
                }
                const hasListen = inListen && listenEnd > listenStart;
                // 边听边读时以收听范围为主；这时搜索高亮暂时让位，
                // 避免两层 mark 叠在一起变成两种颜色。
                if (localMatches.length === 0 || hasListen) {
                  return (
                    <p key={key} data-para-index={paragraph.index}>
                      {hasListen ? (
                        <>
                          {paragraph.text.slice(0, listenStart)}
                          <mark
                            className={styles.listenMark}
                            data-listen-mark
                          >
                            {paragraph.text.slice(listenStart, listenEnd)}
                          </mark>
                          {paragraph.text.slice(listenEnd)}
                        </>
                      ) : (
                        paragraph.text
                      )}
                      {bubble}
                    </p>
                  );
                }
                const nodes: ReactNode[] = [];
                let cursor = 0;
                for (const { position, globalIndex } of localMatches) {
                  const relative = position - paragraph.start;
                  if (relative > cursor) {
                    nodes.push(paragraph.text.slice(cursor, relative));
                  }
                  nodes.push(
                    <mark
                      key={`${key}-${globalIndex}`}
                      data-reader-match={globalIndex}
                      data-active={globalIndex === activeMatch}
                    >
                      {paragraph.text.slice(
                        relative,
                        relative + findNeedle.length,
                      )}
                    </mark>,
                  );
                  cursor = relative + findNeedle.length;
                }
                if (cursor < paragraph.text.length) {
                  nodes.push(paragraph.text.slice(cursor));
                }
                return (
                  <p key={key} data-para-index={paragraph.index}>
                    {nodes}
                    {bubble}
                  </p>
                );
              })}
            </div>

            <footer className={styles.chapterNav}>
              {prevChapter ? (
                <Link
                  to={`/novel/${id}/read/${prevChapter.id}`}
                  className={styles.navButton}
                >
                  <ArrowLeft size={14} />
                  上一章
                </Link>
              ) : (
                <span className={clsx(styles.navButton, styles.disabled)}>
                  <ArrowLeft size={14} />
                  上一章
                </span>
              )}
              <Link
                to={`/novel/${id}`}
                state={playbackDetailState(detailOrigin)}
                className={styles.navMiddle}
              >
                <List size={14} />
                返回目录
              </Link>
              {nextChapter ? (
                <Link
                  to={`/novel/${id}/read/${nextChapter.id}`}
                  className={styles.navButton}
                >
                  下一章
                  <ArrowRight size={14} />
                </Link>
              ) : (
                <span className={clsx(styles.navButton, styles.disabled)}>
                  下一章
                  <ArrowRight size={14} />
                </span>
              )}
            </footer>
          </>
        )}
      </article>

      <p className={styles.hint}>
        轻点页面任意位置，唤出菜单 · 键盘 ← → 翻章 · Ctrl/⌘ + F 查找
      </p>

      <button
        type="button"
        className={clsx(styles.sideButton, styles.sidePrev)}
        data-side-buttons={settings.sideButtons}
        onClick={() =>
          prevChapter && navigate(`/novel/${id}/read/${prevChapter.id}`)
        }
        disabled={!prevChapter}
        aria-label="上一章"
        title="上一章"
      >
        <ChevronLeft size={20} />
        <span className={styles.sideLabel}>上一章</span>
        <span className={styles.sideSparkle} aria-hidden="true">
          ✦
        </span>
      </button>
      <button
        type="button"
        className={clsx(styles.sideButton, styles.sideNext)}
        data-side-buttons={settings.sideButtons}
        onClick={() =>
          nextChapter && navigate(`/novel/${id}/read/${nextChapter.id}`)
        }
        disabled={!nextChapter}
        aria-label="下一章"
        title="下一章"
      >
        <ChevronRight size={20} />
        <span className={styles.sideLabel}>下一章</span>
        <span className={styles.sideSparkle} aria-hidden="true">
          ✦
        </span>
      </button>

      {chromeOpen && (
        <>
          <ReaderTopBar
            topOffset={chromeTop}
            bookTitle={directory?.title || '小说'}
            chapterTitle={chapterTitle}
            onBack={() =>
              navigate(`/novel/${id}`, {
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
            chapterIndex={chapterIndex}
            chapterCount={directory?.chapters.length ?? 0}
            chapterFraction={chapterFraction}
            bookmarked={bookmarked}
            onShelf={onShelf}
            shelfDisabled={!directory}
            fullscreen={fullscreen}
            fullscreenSupported={fullscreenSupported}
            hasPrev={Boolean(prevChapter)}
            hasNext={Boolean(nextChapter)}
            onPrev={() =>
              prevChapter &&
              navigate(`/novel/${id}/read/${prevChapter.id}`)
            }
            onNext={() =>
              nextChapter &&
              navigate(`/novel/${id}/read/${nextChapter.id}`)
            }
            onSeek={seekTo}
            onToggleShelf={toggleShelf}
            onOpenBookmarks={openBookmarks}
            onOpenSearch={openFind}
            onOpenDirectory={() => setSheet('directory')}
            onOpenListening={() => {
              setChromeOpen(false);
              navigate(`/novel/${id}/listen?chapter=${chapterId}`);
            }}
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
          />
        </>
      )}

      {sheet === 'directory' && (
        <DirectorySheet
          chapters={directory?.chapters ?? []}
          currentChapterId={chapterId}
          loading={!directory && !directoryError}
          error={directoryError}
          onSelect={openChapter}
          onClose={() => setSheet(null)}
        />
      )}

      {sheet === 'bookmarks' && (
        <BookmarkSheet
          bookmarks={bookmarks}
          canAdd={Boolean(content)}
          onAdd={addCurrentBookmark}
          onSelect={openBookmark}
          onRemove={deleteBookmark}
          onClose={() => setSheet(null)}
        />
      )}

      {paraSheet && (
        <ParagraphCommentsSheet
          bookId={id}
          chapterId={chapterId}
          version={chapterVersion || ideas?.itemVersion || ''}
          paraIndex={paraSheet.index}
          count={paraSheet.count}
          excerpt={paraSheet.excerpt}
          onClose={() => setParaSheet(null)}
        />
      )}

      {findOpen && (
        <div
          className={styles.findBar}
          data-reader-ui
          style={{ top: chromeTop }}
        >
          <Search size={15} />
          <input
            ref={findInputRef}
            value={findQuery}
            onChange={(event) => {
              setFindQuery(event.target.value);
              setFindIndex(0);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                moveFind(event.shiftKey ? -1 : 1);
              } else if (event.key === 'Escape') {
                event.preventDefault();
                setFindOpen(false);
              }
            }}
            placeholder="在本章查找"
            aria-label="在本章查找"
          />
          <span className={styles.findCount}>
            {!findNeedle
              ? '输入关键词'
              : matches.length === 0
                ? '无结果'
                : `${activeMatch + 1}/${matches.length}`}
          </span>
          <button
            type="button"
            className={styles.findButton}
            onClick={() => moveFind(-1)}
            disabled={matches.length === 0}
            aria-label="上一处"
            title="上一处"
          >
            <ChevronUp size={16} />
          </button>
          <button
            type="button"
            className={styles.findButton}
            onClick={() => moveFind(1)}
            disabled={matches.length === 0}
            aria-label="下一处"
            title="下一处"
          >
            <ChevronDown size={16} />
          </button>
          <button
            type="button"
            className={styles.findButton}
            onClick={() => setFindOpen(false)}
            aria-label="关闭查找"
            title="关闭"
          >
            <X size={16} />
          </button>
        </div>
      )}

      {toast && (
        <div className={styles.toast} role="status">
          {toast}
        </div>
      )}
    </div>
  );
}

function ReaderSkeleton() {
  return (
    <div className={styles.skeleton} aria-hidden="true">
      <span className={styles.skeletonKicker} />
      <span className={styles.skeletonTitle} />
      <span className={styles.skeletonMeta} />
      <div className={styles.skeletonBody}>
        {Array.from({ length: 9 }, (_, index) => (
          <span
            key={index}
            style={{ width: index % 4 === 3 ? '72%' : '100%' }}
          />
        ))}
      </div>
    </div>
  );
}
