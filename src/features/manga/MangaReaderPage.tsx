import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  List,
  Maximize2,
  Minimize2,
  RotateCcw,
  SlidersHorizontal,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useSiteAuth } from '../../app/providers/site-auth-context';
import { Modal } from '../../components/ui/Modal';
import { Skeleton } from '../../components/ui/Skeleton';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { useStatsActivity } from '../../lib/stats/useStatsActivity';
import {
  playbackDetailState,
  usePlaybackOrigin,
} from '../../lib/navigation/detail-back';
import {
  readMangaHistory,
  saveMangaHistory,
} from '../../lib/manga/history';
import {
  getMangaAlbum,
  getMangaChapter,
  updateJmSettings,
} from './api';
import { decodeMangaImage } from './descramble';
import { MangaGate } from './MangaGate';
import { MangaReaderSettings } from './MangaReaderSettings';
import {
  DEFAULT_MANGA_READER_SETTINGS,
  MANGA_READER_THEME_MAP,
  MANGA_SCROLL_WIDTHS,
  readMangaReaderSettings,
  saveMangaReaderSettings,
  type MangaReaderSettings as ReaderSettings,
} from './reader-settings';
import type {
  MangaAlbum,
  MangaChapter,
  MangaChapterImage,
  MangaSeriesChapter,
} from './types';
import styles from './MangaReaderPage.module.css';

interface WakeLockSentinelLike {
  release: () => Promise<void>;
}

interface WakeLockLike {
  request: (type: 'screen') => Promise<WakeLockSentinelLike>;
}

function MangaPageImage({
  image,
  photoId,
  scrambleId,
  speed,
  index,
  fallbackRatio,
  onRatio,
  forceVisible = false,
  rootMargin = '1200px 0px',
}: {
  image: MangaChapterImage;
  photoId: number;
  scrambleId: number;
  speed: string;
  index: number;
  fallbackRatio: string;
  onRatio: (ratio: string) => void;
  forceVisible?: boolean;
  rootMargin?: string;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const canvasHostRef = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(forceVisible || index < 2);
  const [state, setState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [message, setMessage] = useState('');
  const [canvas, setCanvas] = useState<HTMLCanvasElement | null>(null);
  const [imageSrc, setImageSrc] = useState('');
  const [ratio, setRatio] = useState(fallbackRatio);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (!forceVisible) return;
    // oxlint-disable-next-line react/set-state-in-effect
    setVisible(true);
  }, [forceVisible]);

  useEffect(() => {
    if (state === 'ready') return;
    // oxlint-disable-next-line react/set-state-in-effect
    setRatio(fallbackRatio);
  }, [fallbackRatio, state]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setVisible(true);
            continue;
          }
          if (forceVisible) continue;
          // 离视口太远时释放 Canvas，避免长章节把几十张原图都留在内存里。
          const rect = entry.boundingClientRect;
          if (rect.bottom < -1200 || rect.top > window.innerHeight + 1200) {
            canvasHostRef.current?.replaceChildren();
            setVisible(false);
            setCanvas(null);
            setImageSrc('');
            setState('idle');
          }
        }
      },
      { rootMargin },
    );
    observer.observe(host);
    return () => observer.disconnect();
  }, [forceVisible, rootMargin]);

  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    // oxlint-disable-next-line react/set-state-in-effect
    setState('loading');
    // oxlint-disable-next-line react/set-state-in-effect
    setMessage('');
    canvasHostRef.current?.replaceChildren();
    setCanvas(null);
    setImageSrc('');
    const img = new Image();
    img.decoding = 'async';
    img.src = image.src;
    img.onload = () => {
      if (cancelled) return;
      try {
        const decoded = decodeMangaImage(img, {
          photoId,
          scrambleId,
          speed,
          name: image.name,
          page: image.page,
        });
        if (decoded) {
          decoded.style.width = '100%';
          decoded.style.height = 'auto';
          decoded.style.display = 'block';
          setCanvas(decoded);
          const nextRatio = `${decoded.width} / ${decoded.height}`;
          setRatio(nextRatio);
          onRatio(nextRatio);
        } else {
          setImageSrc(image.src);
          const nextRatio = `${img.naturalWidth} / ${img.naturalHeight}`;
          setRatio(nextRatio);
          onRatio(nextRatio);
        }
        setState('ready');
      } catch (reason) {
        setMessage(reason instanceof Error ? reason.message : '图片解码失败');
        setState('error');
      }
    };
    img.onerror = () => {
      if (cancelled) return;
      setMessage('图片加载失败');
      setState('error');
    };
    return () => {
      cancelled = true;
      img.onload = null;
      img.onerror = null;
    };
  }, [visible, image.src, image.name, image.page, photoId, scrambleId, speed, retry, onRatio]);

  useEffect(() => {
    if (!canvas || !canvasHostRef.current) return;
    canvasHostRef.current.replaceChildren(canvas);
  }, [canvas]);

  return (
    <div
      ref={hostRef}
      className={styles.pageFrame}
      data-manga-page={index}
      style={{ aspectRatio: ratio }}
    >
      {state === 'ready' ? (
        canvas ? (
          <div ref={canvasHostRef} className={styles.canvasHost} />
        ) : (
          <img src={imageSrc} alt={`第 ${index + 1} 页`} decoding="async" />
        )
      ) : state === 'error' ? (
        <div className={styles.pageError}>
          <span>{message}</span>
          <button
            type="button"
            onClick={() => {
              setRetry((value) => value + 1);
              setVisible(true);
            }}
          >
            <RotateCcw size={13} />
            重试
          </button>
        </div>
      ) : (
        <div className={styles.pageSkeleton}>
          <Skeleton className={styles.pageSkeletonFill} />
        </div>
      )}
    </div>
  );
}

function ReaderSkeleton() {
  return (
    <div className={styles.loadingPage} aria-hidden="true">
      <Skeleton style={{ width: 220, height: 20 }} />
      <Skeleton className={styles.loadingStrip} />
    </div>
  );
}

function synthesizedChapters(album: MangaAlbum | null): MangaSeriesChapter[] {
  if (!album) return [];
  if (album.series.length) return album.series;
  return [{ id: album.id, name: '第 1 话', sort: 0 }];
}

function parseRatio(value: string): number {
  const [width, height] = value.split('/').map((part) => Number(part.trim()));
  if (!width || !height) return 2 / 3;
  return width / height;
}

export function MangaReaderPage() {
  const { id = '', chapterId = '' } = useParams();
  const { manga, refresh } = useSiteAuth();
  const navigate = useNavigate();
  const origin = usePlaybackOrigin();
  const rootRef = useRef<HTMLDivElement>(null);
  const readerRef = useRef<HTMLDivElement>(null);
  const originalBodyBg = useRef<string | null>(null);
  const [album, setAlbum] = useState<MangaAlbum | null>(null);

  useStatsActivity({
    target: album
      ? {
          module: 'manga',
          workId: id,
          title: album.title || '漫画',
          cover: album.cover,
        }
      : null,
    active: true,
    mode: 'reading',
  });
  const [chapter, setChapter] = useState<MangaChapter | null>(null);
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>('loading');
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [pageIndex, setPageIndex] = useState(0);
  const [chapterOpen, setChapterOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [pageRatio, setPageRatio] = useState('2 / 3');
  const [settings, setSettings] = useState<ReaderSettings>(readMangaReaderSettings);
  const [chromeOpen, setChromeOpen] = useState(false);
  const [hintVisible, setHintVisible] = useState(false);
  const [toast, setToast] = useState('');
  const [shuntBusy, setShuntBusy] = useState(false);
  const [fullscreen, setFullscreen] = useState(() =>
    Boolean(document.fullscreenElement),
  );
  const [fullscreenSupported] = useState(
    () => typeof document.documentElement.requestFullscreen === 'function',
  );
  const pageRef = useRef(0);
  const restoredRef = useRef(false);
  const ratioSetRef = useRef(false);
  const lastSaveRef = useRef(0);
  const hideTimer = useRef<number | null>(null);
  const toastTimer = useRef<number | null>(null);
  const pointerStart = useRef<{ x: number; y: number } | null>(null);
  const suppressClickRef = useRef(false);

  const theme = MANGA_READER_THEME_MAP[settings.theme];
  const themeStyle = {
    '--mr-bg': theme.bg,
    '--mr-surface': theme.surface,
    '--mr-surface2': theme.surface2,
    '--mr-ink': theme.ink,
    '--mr-soft': theme.soft,
    '--mr-line': theme.line,
    '--mr-accent': theme.accent,
    '--mr-accent-soft': theme.accentSoft,
    '--mr-accent-ink': theme.accentInk,
    '--mr-shadow': theme.shadow,
    '--mr-image-scale': String(settings.imageScale),
    colorScheme: theme.dark ? 'dark' : 'light',
  } as CSSProperties;
  const isPageMode = settings.mode !== 'scroll';
  const chapters = useMemo(() => synthesizedChapters(album), [album]);
  const chapterIndex = useMemo(
    () => chapters.findIndex((item) => item.id === chapterId),
    [chapters, chapterId],
  );
  const previous = chapterIndex > 0 ? chapters[chapterIndex - 1] : null;
  const next =
    chapterIndex >= 0 && chapterIndex < chapters.length - 1
      ? chapters[chapterIndex + 1]
      : null;
  const total = chapter?.images.length ?? 0;
  const currentImage = isPageMode ? chapter?.images[pageIndex] ?? null : null;
  const pageFraction = total > 0 ? (pageIndex + 1) / total : 0;
  const containWidth = useMemo(
    () => `min(100%, calc((100vh - 170px) * ${parseRatio(pageRatio).toFixed(4)}))`,
    [pageRatio],
  );

  useDocumentTitle(
    chapter ? `${album?.title ?? '漫画'} · 第 ${chapterIndex + 1} 话` : '漫画阅读',
  );

  useEffect(() => {
    document.body.dataset.mangaReader = 'true';
    return () => {
      delete document.body.dataset.mangaReader;
    };
  }, []);

  useEffect(() => {
    if (originalBodyBg.current === null) {
      originalBodyBg.current = document.body.style.backgroundColor;
    }
    document.body.style.backgroundColor = theme.bg;
  }, [theme.bg]);

  useEffect(
    () => () => {
      document.body.style.backgroundColor = originalBodyBg.current ?? '';
      originalBodyBg.current = null;
    },
    [],
  );

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(''), 2200);
  }, []);

  useEffect(
    () => () => {
      if (toastTimer.current) window.clearTimeout(toastTimer.current);
      if (hideTimer.current) window.clearTimeout(hideTimer.current);
    },
    [],
  );

  useEffect(() => {
    if (!id || !chapterId) return;
    const controller = new AbortController();
    // oxlint-disable-next-line react/set-state-in-effect
    setStatus('loading');
    // oxlint-disable-next-line react/set-state-in-effect
    setError('');
    restoredRef.current = false;
    ratioSetRef.current = false;
    // oxlint-disable-next-line react/set-state-in-effect
    setPageRatio('2 / 3');
    pageRef.current = 0;
    // oxlint-disable-next-line react/set-state-in-effect
    setPageIndex(0);
    // oxlint-disable-next-line react/set-state-in-effect
    setChromeOpen(false);
    // oxlint-disable-next-line react/set-state-in-effect
    setSettingsOpen(false);
    void Promise.all([
      getMangaAlbum(id, controller.signal),
      getMangaChapter(chapterId, controller.signal),
    ])
      .then(([albumResult, chapterResult]) => {
        if (controller.signal.aborted) return;
        setAlbum(albumResult.album);
        setChapter(chapterResult.chapter);
        setStatus('success');
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setError(reason instanceof Error ? reason.message : '章节加载失败');
        setStatus('error');
      });
    return () => controller.abort();
  }, [id, chapterId, reloadKey]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, [chapterId]);

  useEffect(() => {
    if (status !== 'success') return;
    // oxlint-disable-next-line react/set-state-in-effect
    setHintVisible(true);
    const timer = window.setTimeout(() => setHintVisible(false), 3200);
    return () => window.clearTimeout(timer);
  }, [status, chapterId]);

  useEffect(() => {
    if (!chromeOpen) return;
    // oxlint-disable-next-line react/set-state-in-effect
    setHintVisible(false);
  }, [chromeOpen]);

  const handleRatio = useCallback((ratio: string) => {
    if (ratioSetRef.current) return;
    ratioSetRef.current = true;
    setPageRatio(ratio);
  }, []);

  useEffect(() => {
    if (status !== 'success' || !album || !chapter || restoredRef.current) return;
    restoredRef.current = true;
    const history = readMangaHistory().find((item) => item.albumId === album.id);
    if (!history || history.chapterId !== chapter.id || history.page <= 0) return;
    if (isPageMode) {
      const target = Math.min(
        Math.max(0, chapter.images.length - 1),
        Math.max(0, history.page),
      );
      pageRef.current = target;
      // oxlint-disable-next-line react/set-state-in-effect
      setPageIndex(target);
      return;
    }
    const timer = window.setTimeout(() => {
      const target = readerRef.current?.querySelector(
        `[data-manga-page="${history.page}"]`,
      );
      if (target instanceof HTMLElement) {
        const top = target.getBoundingClientRect().top + window.scrollY;
        window.scrollTo({ top, behavior: 'instant' as ScrollBehavior });
        pageRef.current = history.page;
        setPageIndex(history.page);
      }
    }, 260);
    return () => window.clearTimeout(timer);
  }, [status, album, chapter, isPageMode]);

  useEffect(() => {
    if (status !== 'success') return;
    let raf = 0;
    const update = () => {
      raf = 0;
      const nodes = readerRef.current?.querySelectorAll<HTMLElement>(
        '[data-manga-page]',
      );
      if (!nodes || !nodes.length) return;
      const middle = window.innerHeight * 0.45;
      let current = 0;
      for (const node of nodes) {
        const rect = node.getBoundingClientRect();
        if (rect.top <= middle) {
          current = Number(node.dataset.mangaPage ?? 0) || 0;
        } else {
          break;
        }
      }
      pageRef.current = current;
      setPageIndex(current);
    };
    const onScroll = () => {
      if (raf) return;
      raf = window.requestAnimationFrame(update);
    };
    if (settings.mode !== 'scroll') return;
    window.addEventListener('scroll', onScroll, { passive: true });
    update();
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (raf) window.cancelAnimationFrame(raf);
    };
  }, [status, settings.mode]);

  // 切回长条模式时，把滚动位置对回当前页。
  useEffect(() => {
    if (status !== 'success' || settings.mode !== 'scroll' || !chapter) return;
    const frame = window.requestAnimationFrame(() => {
      const target = readerRef.current?.querySelector(
        `[data-manga-page="${pageRef.current}"]`,
      );
      if (target instanceof HTMLElement) {
        const top = target.getBoundingClientRect().top + window.scrollY;
        window.scrollTo({ top, behavior: 'instant' as ScrollBehavior });
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, [settings.mode, status, chapter]);

  useEffect(() => {
    if (!isPageMode) return;
    pageRef.current = pageIndex;
  }, [isPageMode, pageIndex]);

  // 单页模式只渲染当前页，前后页用普通 Image 预加载，命中浏览器缓存。
  useEffect(() => {
    if (!isPageMode || !chapter) return;
    const preloads: HTMLImageElement[] = [];
    for (let offset = 1; offset <= settings.prefetch; offset += 1) {
      for (const target of [pageIndex + offset, pageIndex - offset]) {
        const image = chapter.images[target];
        if (!image) continue;
        const preload = new Image();
        preload.src = image.src;
        preloads.push(preload);
      }
    }
    return () => {
      for (const preload of preloads) preload.src = '';
    };
  }, [isPageMode, chapter, pageIndex, settings.prefetch]);

  useEffect(() => {
    if (status !== 'success' || !album || !chapter) return;
    const save = (force = false) => {
      const now = Date.now();
      if (!force && now - lastSaveRef.current < 1200) return;
      lastSaveRef.current = now;
      saveMangaHistory({
        albumId: album.id,
        title: album.title,
        cover: album.cover,
        coverPath: album.coverPath,
        author: album.authors.join(' / '),
        chapterId: chapter.id,
        chapterIndex: Math.max(0, chapterIndex),
        chapterName: chapters[Math.max(0, chapterIndex)]?.name || '',
        page: pageRef.current,
        total: chapter.images.length,
        updatedAt: now,
      });
    };
    const timer = window.setInterval(() => save(), 2500);
    const onPageHide = () => save(true);
    const onHidden = () => {
      if (document.visibilityState === 'hidden') save(true);
    };
    window.addEventListener('pagehide', onPageHide);
    document.addEventListener('visibilitychange', onHidden);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('pagehide', onPageHide);
      document.removeEventListener('visibilitychange', onHidden);
      save(true);
    };
  }, [status, album, chapter, chapterIndex, chapters]);

  const updateSettings = useCallback((patch: Partial<ReaderSettings>) => {
    setSettings((current) => saveMangaReaderSettings({ ...current, ...patch }));
  }, []);

  const scheduleHide = useCallback(() => {
    if (hideTimer.current) window.clearTimeout(hideTimer.current);
    hideTimer.current = null;
    if (!chromeOpen || settingsOpen || chapterOpen) return;
    if (!settings.autoHideSeconds) return;
    hideTimer.current = window.setTimeout(() => {
      setChromeOpen(false);
    }, settings.autoHideSeconds * 1000);
  }, [chromeOpen, settingsOpen, chapterOpen, settings.autoHideSeconds]);

  useEffect(() => {
    scheduleHide();
    return () => {
      if (hideTimer.current) window.clearTimeout(hideTimer.current);
    };
  }, [scheduleHide, pageIndex]);

  const navigateChapter = useCallback(
    (target: MangaSeriesChapter | null, direction: 'previous' | 'next') => {
      if (!target) {
        showToast(direction === 'next' ? '已经是最后一话了' : '已经是第一话了');
        return;
      }
      navigate(`/manga/${id}/read/${target.id}`, {
        state: playbackDetailState(origin),
      });
    },
    [id, navigate, origin, showToast],
  );

  const seekTo = useCallback(
    (index: number) => {
      if (!chapter) return;
      const clamped = Math.min(Math.max(0, index), Math.max(0, chapter.images.length - 1));
      pageRef.current = clamped;
      setPageIndex(clamped);
      if (settings.mode !== 'scroll') return;
      window.requestAnimationFrame(() => {
        const target = readerRef.current?.querySelector(
          `[data-manga-page="${clamped}"]`,
        );
        if (target instanceof HTMLElement) {
          const top = target.getBoundingClientRect().top + window.scrollY;
          window.scrollTo({ top, behavior: 'instant' as ScrollBehavior });
        }
      });
    },
    [chapter, settings.mode],
  );

  const turnPage = useCallback(
    (delta: 1 | -1) => {
      if (!chapter) return;
      // 用 ref 取当前页，连续点击/滑动时不会因为 state 还没提交而只翻一页。
      const target = pageRef.current + delta;
      if (target >= 0 && target < chapter.images.length) {
        pageRef.current = target;
        setPageIndex(target);
        return;
      }
      if (delta > 0) {
        navigateChapter(next, 'next');
      } else {
        navigateChapter(previous, 'previous');
      }
    },
    [chapter, next, previous, navigateChapter],
  );

  useEffect(() => {
    if (status !== 'success') return;
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT' ||
        target?.isContentEditable
      ) {
        return;
      }
      if (event.key === 'Escape') {
        if (settingsOpen) {
          setSettingsOpen(false);
          return;
        }
        if (chapterOpen) {
          setChapterOpen(false);
          return;
        }
        if (chromeOpen) setChromeOpen(false);
        return;
      }
      if (isPageMode) {
        const forwardKey = settings.mode === 'pageReverse' ? 'ArrowLeft' : 'ArrowRight';
        const backwardKey = settings.mode === 'pageReverse' ? 'ArrowRight' : 'ArrowLeft';
        if (event.key === forwardKey || event.key === ' ') {
          event.preventDefault();
          turnPage(1);
        } else if (event.key === backwardKey) {
          event.preventDefault();
          turnPage(-1);
        }
        return;
      }
      if (event.key === 'ArrowLeft' && previous) {
        navigate(`/manga/${id}/read/${previous.id}`, {
          state: playbackDetailState(origin),
        });
      }
      if (event.key === 'ArrowRight' && next) {
        navigate(`/manga/${id}/read/${next.id}`, {
          state: playbackDetailState(origin),
        });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    status,
    settingsOpen,
    chapterOpen,
    chromeOpen,
    isPageMode,
    settings.mode,
    turnPage,
    previous,
    next,
    navigate,
    id,
    origin,
  ]);

  useEffect(() => {
    const wakeLock = (navigator as Navigator & { wakeLock?: WakeLockLike }).wakeLock;
    if (!settings.keepAwake || !wakeLock) return;
    let sentinel: WakeLockSentinelLike | null = null;
    let disposed = false;
    const request = async () => {
      if (disposed || document.visibilityState !== 'visible') return;
      try {
        sentinel = await wakeLock.request('screen');
      } catch {
        sentinel = null;
      }
    };
    void request();
    const onVisibility = () => {
      if (document.visibilityState === 'visible') void request();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      disposed = true;
      document.removeEventListener('visibilitychange', onVisibility);
      void sentinel?.release().catch(() => undefined);
    };
  }, [settings.keepAwake]);

  useEffect(() => {
    const onChange = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  const toggleFullscreen = useCallback(async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        // 只让阅读器进入全屏，站点顶栏/底栏不会跟着显示。
        await rootRef.current?.requestFullscreen();
      }
    } catch {
      showToast('当前浏览器不支持全屏');
    }
  }, [showToast]);

  const changeShunt = useCallback(
    async (shunt: number) => {
      if (shuntBusy) return;
      setShuntBusy(true);
      try {
        await updateJmSettings({ imageShunt: shunt });
        await refresh();
        setReloadKey((value) => value + 1);
        showToast(`图片分流已切换到线路 ${shunt}`);
      } catch (reason) {
        showToast(reason instanceof Error ? reason.message : '切换图片线路失败');
      } finally {
        setShuntBusy(false);
      }
    },
    [refresh, showToast, shuntBusy],
  );

  const handleReaderClick = (event: ReactMouseEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement | null;
    if (target?.closest('[data-reader-ui]')) return;
    if (target?.closest('a, button, input, textarea, select, label')) return;
    if (window.getSelection()?.toString()) return;
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }
    if (settingsOpen) {
      setSettingsOpen(false);
      return;
    }
    if (isPageMode) {
      const ratio = event.clientX / window.innerWidth;
      const nextZone = settings.mode === 'pageReverse' ? ratio < 0.3 : ratio > 0.7;
      const prevZone = settings.mode === 'pageReverse' ? ratio > 0.7 : ratio < 0.3;
      if (nextZone) {
        turnPage(1);
        return;
      }
      if (prevZone) {
        turnPage(-1);
        return;
      }
    }
    setChromeOpen((value) => !value);
  };

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    suppressClickRef.current = false;
    const target = event.target as HTMLElement | null;
    if (target?.closest('[data-reader-ui]')) {
      pointerStart.current = null;
      return;
    }
    if (target?.closest('a, button, input, textarea, select, label')) {
      pointerStart.current = null;
      return;
    }
    pointerStart.current = { x: event.clientX, y: event.clientY };
  };

  const handlePointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    const start = pointerStart.current;
    pointerStart.current = null;
    if (!start || !isPageMode) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.4) return;
    suppressClickRef.current = true;
    turnPage(dx < 0 ? 1 : -1);
  };

  const modeLabel =
    settings.mode === 'scroll'
      ? '长条滚动'
      : settings.mode === 'page'
        ? '单页右翻'
        : '日漫左翻';

  if (!manga.enabled) {
    return (
      <div className={styles.gateWrap}>
        <MangaGate />
      </div>
    );
  }

  if (status === 'loading') return <ReaderSkeleton />;
  if (status === 'error' || !album || !chapter) {
    return (
      <div className={styles.errorPage}>
        <h1>这一话没打开</h1>
        <p>{error || '上游没有返回章节内容'}</p>
        <div className={styles.errorActions}>
          <button type="button" onClick={() => setReloadKey((value) => value + 1)}>
            重试
          </button>
          <Link to={`/manga/${id}`} state={playbackDetailState(origin)}>
            返回详情
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={rootRef}
      className={styles.reader}
      style={themeStyle}
      data-mode={settings.mode}
      data-theme={settings.theme}
      onClick={handleReaderClick}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
    >
      <div
        className={styles.stage}
        style={{ filter: settings.brightness < 1 ? `brightness(${settings.brightness})` : undefined }}
      >
        {isPageMode ? (
          <div className={styles.singleStage}>
            <div
              className={styles.singlePage}
              style={{
                width: `${Math.round(settings.imageScale * 100)}%`,
                maxWidth: settings.pageFit === 'contain' ? containWidth : '100%',
              }}
            >
              {currentImage ? (
                <MangaPageImage
                  key={currentImage.path}
                  image={currentImage}
                  photoId={Number(chapter.id) || 0}
                  scrambleId={chapter.scrambleId}
                  speed={chapter.speed}
                  index={pageIndex}
                  fallbackRatio={pageRatio}
                  onRatio={setPageRatio}
                  forceVisible
                  rootMargin="0px"
                />
              ) : (
                <div className={styles.emptyPage}>这一话没有图片</div>
              )}
            </div>
            {settings.showPageNumber && (
              <span className={styles.pageBadge} data-reader-ui>
                {pageIndex + 1} / {total}
              </span>
            )}
          </div>
        ) : (
          <div
            ref={readerRef}
            className={styles.pages}
            style={{ maxWidth: MANGA_SCROLL_WIDTHS[settings.scrollWidth] }}
          >
            {chapter.images.map((image, index) => (
              <MangaPageImage
                key={image.path}
                image={image}
                photoId={Number(chapter.id) || 0}
                scrambleId={chapter.scrambleId}
                speed={chapter.speed}
                index={index}
                fallbackRatio={pageRatio}
                onRatio={handleRatio}
                rootMargin={`${settings.prefetch * 600}px 0px`}
              />
            ))}
          </div>
        )}
      </div>

      {hintVisible && !chromeOpen && (
        <div className={styles.hint} data-reader-ui>
          轻点页面唤出菜单 · 键盘 ← → 翻{isPageMode ? '页' : '话'}
        </div>
      )}

      <header
        className={`${styles.topBar} ${chromeOpen ? styles.barOpen : ''}`}
        data-reader-ui
      >
        <button
          type="button"
          className={styles.iconButton}
          onClick={() =>
            navigate(`/manga/${id}`, { state: playbackDetailState(origin) })
          }
          aria-label="返回详情"
        >
          <ArrowLeft size={17} />
        </button>
        <div className={styles.titleBlock}>
          <strong>{album.title}</strong>
          <span>
            第 {chapterIndex + 1} / {chapters.length} 话 · {total} 页 · {modeLabel}
          </span>
        </div>
        {fullscreenSupported && (
          <button
            type="button"
            className={styles.iconButton}
            onClick={() => void toggleFullscreen()}
            aria-label={fullscreen ? '退出全屏' : '全屏阅读'}
          >
            {fullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
          </button>
        )}
        <button
          type="button"
          className={styles.chapterButton}
          onClick={() => setChapterOpen(true)}
        >
          <List size={15} />
          章节
        </button>
      </header>

      <footer
        className={`${styles.bottomBar} ${chromeOpen ? styles.barOpen : ''}`}
        data-reader-ui
      >
        <div className={styles.progressLine} aria-hidden="true">
          <i style={{ width: `${pageFraction * 100}%` }} />
        </div>
        <button
          type="button"
          className={styles.navButton}
          disabled={!previous}
          onClick={() => navigateChapter(previous, 'previous')}
          aria-label="上一话"
        >
          <ChevronLeft size={17} />
          <span>上一话</span>
        </button>
        <span className={styles.pageCount}>
          {pageIndex + 1} / {total}
        </span>
        <button
          type="button"
          className={styles.navButton}
          disabled={!next}
          onClick={() => navigateChapter(next, 'next')}
          aria-label="下一话"
        >
          <span>下一话</span>
          <ChevronRight size={17} />
        </button>
        <span className={styles.barDivider} aria-hidden="true" />
        <button
          type="button"
          className={styles.iconButton}
          onClick={() => setChapterOpen(true)}
          aria-label="打开章节列表"
        >
          <List size={16} />
        </button>
        <button
          type="button"
          className={styles.settingsButton}
          onClick={() => {
            setSettingsOpen(true);
            setChromeOpen(true);
          }}
          aria-label="阅读偏好"
        >
          <SlidersHorizontal size={15} />
          偏好
        </button>
      </footer>

      <MangaReaderSettings
        open={settingsOpen}
        settings={settings}
        onChange={updateSettings}
        onClose={() => setSettingsOpen(false)}
        onReset={() => {
          setSettings(saveMangaReaderSettings({ ...DEFAULT_MANGA_READER_SETTINGS }));
          showToast('已恢复默认阅读偏好');
        }}
        pageIndex={pageIndex}
        total={total}
        onSeek={seekTo}
        hasPrevChapter={Boolean(previous)}
        hasNextChapter={Boolean(next)}
        onPrevChapter={() => navigateChapter(previous, 'previous')}
        onNextChapter={() => navigateChapter(next, 'next')}
        imageShunt={manga.imageShunt}
        shuntBusy={shuntBusy}
        onShuntChange={(value) => void changeShunt(value)}
        fullscreen={fullscreen}
        fullscreenSupported={fullscreenSupported}
        onToggleFullscreen={() => void toggleFullscreen()}
      />

      <Modal
        open={chapterOpen}
        onClose={() => setChapterOpen(false)}
        title="章节"
        eyebrow={album.title}
        size="lg"
      >
        <div className={styles.chapterList}>
          {chapters.map((item, index) => (
            <Link
              key={item.id}
              to={`/manga/${id}/read/${item.id}`}
              state={playbackDetailState(origin)}
              className={`${styles.chapterRow} ${
                item.id === chapter.id ? styles.chapterRowActive : ''
              }`}
              onClick={() => setChapterOpen(false)}
            >
              <span>{String(index + 1).padStart(2, '0')}</span>
              <strong>{item.name || `第 ${index + 1} 话`}</strong>
            </Link>
          ))}
        </div>
      </Modal>

      {toast && (
        <div className={styles.toast} role="status" data-reader-ui>
          {toast}
        </div>
      )}
    </div>
  );
}
