import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  addDramaFavorite,
  DRAMA_FAVORITES_EVENT,
  isDramaFavorite,
  removeDramaFavorite,
} from '../../../lib/drama/favorites';
import {
  readDramaHistory,
  saveDramaHistory,
  type DramaHistoryRecord,
} from '../../../lib/drama/history';
import { dramaStreamUrl, warmDramaStream } from '../../../lib/fanqie/api';
import type {
  FanqieDramaDetail,
  FanqieDramaEpisode,
  FanqieDramaKind,
} from '../../../lib/fanqie/types';
import { useStatsActivity } from '../../../lib/stats/useStatsActivity';

export const DRAMA_QUALITIES = [
  '360p',
  '480p',
  '540p',
  '720p',
  '1080p',
] as const;
export type DramaQuality = (typeof DRAMA_QUALITIES)[number];
export const DRAMA_SPEEDS = [0.75, 1, 1.25, 1.5, 2] as const;

const QUALITY_KEY = 'fanqie:drama-quality';
const SPEED_KEY = 'fanqie:drama-speed';
const AUTO_NEXT_KEY = 'fanqie:drama-auto-next';
const QUALITY_EVENT = 'fanqie:drama-quality-changed';
const SPEED_EVENT = 'fanqie:drama-speed-changed';
const AUTO_NEXT_EVENT = 'fanqie:drama-auto-next-changed';

function clampEpisode(value: number, total: number): number {
  if (!Number.isFinite(value) || value < 1) return 1;
  if (total > 0) return Math.min(total, Math.trunc(value));
  return Math.trunc(value);
}

export function readDramaQuality(
  fallback: DramaQuality = '540p',
): DramaQuality {
  try {
    const stored = window.localStorage.getItem(QUALITY_KEY);
    return (DRAMA_QUALITIES as readonly string[]).includes(stored ?? '')
      ? (stored as DramaQuality)
      : fallback;
  } catch {
    return fallback;
  }
}

/**
 * 能硬解 HEVC 的浏览器直接要解密后的 HEVC，省掉服务端 ffmpeg 转码；
 * Chrome 多数环境解不了，仍然走 H.264。只在明确 probably 时才用 HEVC，
 * 避免 canPlayType 的 maybe 误判导致黑屏。
 */
const PREFERRED_FORMAT: 'hevc' | 'auto' = (() => {
  try {
    const probe = document.createElement('video');
    const support =
      probe.canPlayType('video/mp4; codecs="hvc1"') ||
      probe.canPlayType('video/mp4; codecs="hev1"');
    return support === 'probably' ? 'hevc' : 'auto';
  } catch {
    return 'auto';
  }
})();

/** 预热时要和真正播放用同一种格式，否则会白转一份 H.264。 */
export function preferredDramaFormat(): 'hevc' | 'auto' {
  return PREFERRED_FORMAT;
}

function readSpeed(): number {
  try {
    const stored = Number(window.localStorage.getItem(SPEED_KEY));
    return (DRAMA_SPEEDS as readonly number[]).includes(stored) ? stored : 1;
  } catch {
    return 1;
  }
}

function readAutoNext(): boolean {
  try {
    return window.localStorage.getItem(AUTO_NEXT_KEY) !== '0';
  } catch {
    return true;
  }
}

function historyFor(
  seriesId: string,
  episodeIndex: number,
): DramaHistoryRecord | null {
  const record = readDramaHistory().find((item) => item.seriesId === seriesId);
  if (!record || record.episodeIndex !== episodeIndex) return null;
  return record;
}

export interface DramaPlayerFallbackEpisode {
  vid: string;
  cover: string;
  duration: number;
  vertical: boolean | null;
  episodeCount: number;
}

export interface DramaPlayerOptions {
  seriesId: string;
  detail: FanqieDramaDetail | null;
  episodeIndex: number;
  /** 详情还没到时先用推荐卡里的第 1 集把画面播起来。 */
  fallbackEpisode?: DramaPlayerFallbackEpisode | null;
  title?: string;
  kind?: FanqieDramaKind;
  active?: boolean;
  load?: boolean;
  autoplayOnMount?: boolean;
  initialLandscape?: boolean;
  defaultQuality?: DramaQuality;
  startMuted?: boolean;
  muted?: boolean;
  onMutedChange?: (muted: boolean) => void;
  saveHistory?: boolean;
  keyboard?: boolean;
  bodyScrollLock?: boolean;
  /** 开播后是否预热下一集；刷剧页主要靠下滑换剧，关掉省一次转码。 */
  prefetchNext?: boolean;
  /** 菜单/弹层打开时别让控制栏自动隐藏。 */
  holdControls?: boolean;
  onEpisodeChange?: (index: number, autoplay: boolean) => void;
  onEnded?: () => void;
  onArrowUp?: () => void;
  onArrowDown?: () => void;
}

export function useDramaPlayer(options: DramaPlayerOptions) {
  const {
    seriesId,
    detail,
    episodeIndex,
    fallbackEpisode = null,
    title = '',
    kind = 'video',
    active = true,
    load = true,
    autoplayOnMount = false,
    initialLandscape = false,
    // 播放器桌面最大约 448px 宽，540p 足够清晰，转码也比 720p 快约 40%。
    defaultQuality = '540p',
    startMuted = false,
    muted,
    onMutedChange,
    saveHistory = true,
    keyboard = true,
    bodyScrollLock = false,
    prefetchNext = true,
    holdControls = false,
    onEpisodeChange,
    onEnded,
    onArrowUp,
    onArrowDown,
  } = options;

  // 清晰度要在算 src 之前就初始化；其余 state 放在后面。
  const [quality, setQuality] = useState<DramaQuality>(() =>
    readDramaQuality(defaultQuality),
  );

  const episodes = useMemo(() => detail?.episodes ?? [], [detail]);
  const fallback = useMemo<FanqieDramaEpisode | null>(() => {
    if (episodes.length || !fallbackEpisode || episodeIndex !== 0) return null;
    return {
      vid: fallbackEpisode.vid,
      title: '第 1 集',
      index: 0,
      duration: fallbackEpisode.duration,
      cover: fallbackEpisode.cover,
      vertical: fallbackEpisode.vertical,
      disabled: false,
      newlyUpdate: false,
      preview: false,
    };
  }, [episodes.length, fallbackEpisode, episodeIndex]);
  const episode = episodes[episodeIndex] ?? fallback;
  const totalEpisodes =
    episodes.length ||
    detail?.episodeCount ||
    fallbackEpisode?.episodeCount ||
    0;
  // 只有推荐卡的第 1 集时不能切集，等详情里的完整目录到了再放开。
  const canSwitchEpisodes = episodes.length > 0 || !fallbackEpisode;
  const seriesTitle = detail?.title || title;
  const seriesKind = detail?.kind ?? kind;
  const seriesCover = detail?.cover || fallbackEpisode?.cover || '';
  const episodeLabel = `第 ${episodeIndex + 1} 集`;
  const src =
    episode?.vid && load
      ? dramaStreamUrl(episode.vid, quality, PREFERRED_FORMAT)
      : '';

  // 下面这些 state 用函数初始化，避免每次渲染都读 localStorage。
  const [speed, setSpeed] = useState<number>(readSpeed);
  const [autoNext, setAutoNext] = useState<boolean>(readAutoNext);
  const [playing, setPlaying] = useState(false);
  const [mutedState, setMutedState] = useState(Boolean(startMuted));
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [buffered, setBuffered] = useState(0);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [ended, setEnded] = useState(false);
  const [showEpisodes, setShowEpisodes] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [landscape, setLandscape] = useState(initialLandscape);
  const [fullscreen, setFullscreen] = useState(false);
  const [favorite, setFavorite] = useState(() => isDramaFavorite(seriesId));
  const [notice, setNotice] = useState('');
  const [controlsVisible, setControlsVisible] = useState(true);
  const [controlsTick, setControlsTick] = useState(0);
  const [burst, setBurst] = useState(0);
  const [reloadKey, setReloadKey] = useState(0);
  const [aspect, setAspect] = useState<number>(() =>
    (detail?.vertical ?? fallbackEpisode?.vertical) === false ? 16 / 9 : 9 / 16,
  );

  useStatsActivity({
    target: seriesId
      ? {
          module: 'drama',
          workId: seriesId,
          title: seriesTitle || '短剧',
          cover: seriesCover,
        }
      : null,
    active: playing && active,
    mode: 'media',
  });

  const effectiveMuted = muted ?? mutedState;
  const canLandscape = episode?.vertical !== true;

  const videoRef = useRef<HTMLVideoElement>(null);
  const pageRef = useRef<HTMLDivElement>(null);
  const pendingSeekRef = useRef(0);
  const lastSaveRef = useRef(0);
  const resumeKeyRef = useRef('');
  const hideTimerRef = useRef<number | null>(null);
  const lastRevealRef = useRef(0);
  const autoPlayRef = useRef(autoplayOnMount);
  const userPausedRef = useRef(false);
  const activeRef = useRef(active);

  useEffect(() => {
    activeRef.current = active;
  }, [active]);

  useEffect(() => {
    // 竖屏片源没有横屏态；手动带 landscape 参数时也要退回来。
    // oxlint-disable-next-line react/set-state-in-effect
    if (!canLandscape && landscape) setLandscape(false);
  }, [canLandscape, landscape]);

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect
    setFavorite(isDramaFavorite(seriesId));
  }, [seriesId]);

  useEffect(() => {
    const vertical =
      episode?.vertical ?? detail?.vertical ?? fallbackEpisode?.vertical;
    // oxlint-disable-next-line react/set-state-in-effect
    setAspect(vertical === false ? 16 / 9 : 9 / 16);
  }, [
    episode?.vid,
    episode?.vertical,
    detail?.vertical,
    fallbackEpisode?.vertical,
  ]);

  useEffect(() => {
    if (!bodyScrollLock) return;
    const previousBody = document.body.style.overflow;
    const previousHtml = document.documentElement.style.overflow;
    const previousGutter = document.documentElement.style.scrollbarGutter;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    document.documentElement.style.scrollbarGutter = 'auto';
    return () => {
      document.body.style.overflow = previousBody;
      document.documentElement.style.overflow = previousHtml;
      document.documentElement.style.scrollbarGutter = previousGutter;
    };
  }, [bodyScrollLock]);

  useEffect(() => {
    const refresh = () => setFavorite(isDramaFavorite(seriesId));
    window.addEventListener(DRAMA_FAVORITES_EVENT, refresh);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener(DRAMA_FAVORITES_EVENT, refresh);
      window.removeEventListener('storage', refresh);
    };
  }, [seriesId]);

  // 刷剧页同时挂了很多个播放器实例；设置要同步到每一张卡。
  useEffect(() => {
    const onQuality = (event: Event) => {
      const next = (event as CustomEvent<DramaQuality>).detail;
      if ((DRAMA_QUALITIES as readonly string[]).includes(next)) {
        setQuality(next);
      }
    };
    const onSpeed = (event: Event) => {
      const next = (event as CustomEvent<number>).detail;
      if ((DRAMA_SPEEDS as readonly number[]).includes(next)) setSpeed(next);
    };
    const onAutoNext = (event: Event) => {
      setAutoNext(Boolean((event as CustomEvent<boolean>).detail));
    };
    window.addEventListener(QUALITY_EVENT, onQuality);
    window.addEventListener(SPEED_EVENT, onSpeed);
    window.addEventListener(AUTO_NEXT_EVENT, onAutoNext);
    return () => {
      window.removeEventListener(QUALITY_EVENT, onQuality);
      window.removeEventListener(SPEED_EVENT, onSpeed);
      window.removeEventListener(AUTO_NEXT_EVENT, onAutoNext);
    };
  }, []);

  const saveProgress = useCallback(
    (force = false) => {
      if (!saveHistory) return;
      const video = videoRef.current;
      if (!video || !episode) return;
      const now = Date.now();
      if (!force && now - lastSaveRef.current < 2000) return;
      if (!Number.isFinite(video.duration) || video.duration <= 0) return;
      lastSaveRef.current = now;
      saveDramaHistory({
        seriesId,
        kind: seriesKind,
        title: seriesTitle,
        cover: seriesCover,
        episodeIndex,
        episodeCount: totalEpisodes,
        vid: episode.vid,
        position: video.currentTime,
        duration: video.duration,
        updatedAt: now,
      });
    },
    [
      episode,
      episodeIndex,
      saveHistory,
      seriesCover,
      seriesId,
      seriesKind,
      seriesTitle,
      totalEpisodes,
    ],
  );

  useEffect(() => {
    if (!saveHistory) return;
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') saveProgress(true);
    };
    const onPageHide = () => saveProgress(true);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onPageHide);
      saveProgress(true);
    };
  }, [saveHistory, saveProgress]);

  useEffect(() => {
    // 换集时把上一集的播放态清干净；quality 不在这里，切清晰度要保留进度。
    // oxlint-disable-next-line react/set-state-in-effect
    setReady(false);
    setFailed(false);
    setEnded(false);
    setCurrentTime(0);
    setDuration(0);
    setBuffered(0);
    setPlaying(false);
    pendingSeekRef.current = 0;
  }, [episode?.vid, seriesId, episodeIndex]);

  const revealControls = useCallback(() => {
    setControlsVisible(true);
    setControlsTick((value) => value + 1);
  }, []);

  useEffect(() => {
    if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    if (
      !playing ||
      showSettings ||
      showEpisodes ||
      dragging ||
      holdControls ||
      active === false
    ) {
      // oxlint-disable-next-line react/set-state-in-effect
      setControlsVisible(true);
      return;
    }
    hideTimerRef.current = window.setTimeout(() => {
      setControlsVisible(false);
    }, 2800);
    return () => {
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    };
  }, [
    playing,
    showSettings,
    showEpisodes,
    dragging,
    holdControls,
    controlsTick,
    active,
  ]);

  // 当前集播起来后，让服务端提前准备下一集；连播/点下一集就不用再等转码。
  const warmedRef = useRef(new Set<string>());
  const warmNextEpisode = useCallback(() => {
    const next = episodes[episodeIndex + 1];
    if (!next?.vid) return;
    const key = `${next.vid}:${quality}`;
    if (warmedRef.current.has(key)) return;
    warmedRef.current.add(key);
    warmDramaStream(next.vid, quality, PREFERRED_FORMAT);
  }, [episodes, episodeIndex, quality]);

  useEffect(() => {
    if (playing && prefetchNext) warmNextEpisode();
  }, [playing, prefetchNext, warmNextEpisode]);

  const attemptAutoplay = useCallback(
    (video: HTMLVideoElement) => {
      void video.play().catch(() => {
        // 浏览器拦截自动播放时先静音播起来，用户点音量就能恢复声音。
        video.muted = true;
        if (onMutedChange) onMutedChange(true);
        else setMutedState(true);
        void video.play().catch(() => {
          setNotice('浏览器拦截了自动播放，请点一下播放');
        });
      });
    },
    [onMutedChange],
  );

  const changeEpisode = useCallback(
    (nextIndex: number, autoplay = true) => {
      if (totalEpisodes <= 0 || !canSwitchEpisodes) return;
      const next = clampEpisode(nextIndex + 1, totalEpisodes) - 1;
      if (next === episodeIndex) return;
      saveProgress(true);
      autoPlayRef.current = autoplay;
      userPausedRef.current = false;
      setShowEpisodes(false);
      setShowSettings(false);
      onEpisodeChange?.(next, autoplay);
    },
    [
      canSwitchEpisodes,
      episodeIndex,
      onEpisodeChange,
      saveProgress,
      totalEpisodes,
    ],
  );

  const togglePlay = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      if (video.ended) video.currentTime = 0;
      autoPlayRef.current = true;
      userPausedRef.current = false;
      setEnded(false);
      setBurst((value) => value + 1);
      void video.play().catch(() => {
        setNotice('浏览器拦截了自动播放，请再点一次播放');
      });
    } else {
      autoPlayRef.current = false;
      userPausedRef.current = true;
      video.pause();
      saveProgress(true);
    }
    revealControls();
  }, [revealControls, saveProgress]);

  const replay = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    video.currentTime = 0;
    setEnded(false);
    setCurrentTime(0);
    autoPlayRef.current = true;
    userPausedRef.current = false;
    setBurst((value) => value + 1);
    void video.play().catch(() => undefined);
    revealControls();
  }, [revealControls]);

  const seekBy = useCallback(
    (delta: number) => {
      const video = videoRef.current;
      if (!video) return;
      video.currentTime = Math.max(
        0,
        Math.min(video.duration || 0, video.currentTime + delta),
      );
      revealControls();
    },
    [revealControls],
  );

  const toggleMute = useCallback(() => {
    if (onMutedChange) onMutedChange(!effectiveMuted);
    else setMutedState((value) => !value);
    revealControls();
  }, [effectiveMuted, onMutedChange, revealControls]);

  const toggleFavorite = useCallback(() => {
    if (isDramaFavorite(seriesId)) {
      removeDramaFavorite(seriesId);
      setFavorite(false);
    } else {
      addDramaFavorite({
        seriesId,
        kind: seriesKind,
        title: seriesTitle,
        cover: seriesCover,
        episodeCount: totalEpisodes,
      });
      setFavorite(true);
    }
  }, [seriesCover, seriesId, seriesKind, seriesTitle, totalEpisodes]);

  const toggleFullscreen = useCallback(async () => {
    const page = pageRef.current;
    if (!page) return;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await page.requestFullscreen();
      }
    } catch {
      setNotice('当前浏览器不支持全屏');
    }
  }, []);

  const toggleLandscape = useCallback(async () => {
    if (!canLandscape) return;
    const next = !landscape;
    setLandscape(next);
    try {
      if (next && !document.fullscreenElement) {
        await pageRef.current?.requestFullscreen();
      }
      if (!next && document.fullscreenElement) {
        await document.exitFullscreen();
      }
      const orientation = screen.orientation as
        | (ScreenOrientation & {
            lock?: (value: string) => Promise<void>;
            unlock?: () => void;
          })
        | undefined;
      if (next) await orientation?.lock?.('landscape');
      else orientation?.unlock?.();
    } catch {
      // 方向锁失败时保留全屏；用户可以手动转屏。
    }
    revealControls();
  }, [canLandscape, landscape, revealControls]);

  const retry = useCallback(() => {
    setFailed(false);
    setReady(false);
    setReloadKey((value) => value + 1);
  }, []);

  const chooseQuality = useCallback(
    (next: DramaQuality) => {
      const video = videoRef.current;
      pendingSeekRef.current = video?.currentTime ?? 0;
      autoPlayRef.current = video ? !video.paused : false;
      setReady(false);
      setFailed(false);
      setEnded(false);
      setQuality(next);
      try {
        window.localStorage.setItem(QUALITY_KEY, next);
      } catch {
        // 忽略隐私模式写入失败。
      }
      window.dispatchEvent(new CustomEvent(QUALITY_EVENT, { detail: next }));
      setShowSettings(false);
      revealControls();
    },
    [revealControls],
  );

  const chooseSpeed = useCallback(
    (next: number) => {
      const video = videoRef.current;
      if (video) video.playbackRate = next;
      setSpeed(next);
      try {
        window.localStorage.setItem(SPEED_KEY, String(next));
      } catch {
        // 忽略隐私模式写入失败。
      }
      window.dispatchEvent(new CustomEvent(SPEED_EVENT, { detail: next }));
      setShowSettings(false);
      revealControls();
    },
    [revealControls],
  );

  const toggleAutoNext = useCallback(() => {
    const next = !autoNext;
    setAutoNext(next);
    try {
      window.localStorage.setItem(AUTO_NEXT_KEY, next ? '1' : '0');
    } catch {
      // 忽略隐私模式写入失败。
    }
    window.dispatchEvent(new CustomEvent(AUTO_NEXT_EVENT, { detail: next }));
    revealControls();
  }, [autoNext, revealControls]);

  useEffect(() => {
    const onChange = () => {
      const activeFs = Boolean(document.fullscreenElement);
      setFullscreen(activeFs);
      if (!activeFs) {
        setLandscape(false);
        try {
          (screen.orientation as ScreenOrientation & { unlock?: () => void })
            .unlock?.();
        } catch {
          // 退出全屏时解锁失败不影响后续操作。
        }
      }
    };
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  useEffect(() => {
    if (!showSettings) return;
    const close = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest('[data-player-menu]')) return;
      setShowSettings(false);
    };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [showSettings]);

  useEffect(() => {
    if (!keyboard || active === false) return;
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target?.closest(
          'input, textarea, select, button, [contenteditable="true"]',
        )
      ) {
        return;
      }
      // 进度条自己处理左右键，别再让全局快捷键加一次，变成一次跳 20 秒。
      if (
        (event.key === 'ArrowLeft' || event.key === 'ArrowRight') &&
        target?.closest('[role="slider"]')
      ) {
        return;
      }
      if (event.key === ' ' || event.key === 'k') {
        event.preventDefault();
        togglePlay();
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        seekBy(-10);
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        seekBy(10);
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        if (onArrowUp) onArrowUp();
        else changeEpisode(episodeIndex + 1, true);
      } else if (event.key === 'ArrowDown') {
        event.preventDefault();
        if (onArrowDown) onArrowDown();
        else changeEpisode(episodeIndex - 1, true);
      } else if (event.key === 'f' || event.key === 'F') {
        void toggleFullscreen();
      } else if (event.key === 'm' || event.key === 'M') {
        toggleMute();
      } else if (event.key === 'Escape') {
        if (showSettings) setShowSettings(false);
        else if (showEpisodes) setShowEpisodes(false);
        else if (landscape) {
          setLandscape(false);
          if (document.fullscreenElement) void document.exitFullscreen();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    keyboard,
    active,
    togglePlay,
    seekBy,
    onArrowUp,
    onArrowDown,
    changeEpisode,
    episodeIndex,
    toggleFullscreen,
    toggleMute,
    showSettings,
    showEpisodes,
    landscape,
  ]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(''), 3200);
    return () => window.clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    if (!burst) return;
    const timer = window.setTimeout(() => setBurst(0), 1000);
    return () => window.clearTimeout(timer);
  }, [burst]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !episode || !src) return;
    const sourceKey = `${episode.vid}:${quality}`;
    const firstForSource = resumeKeyRef.current !== sourceKey;
    resumeKeyRef.current = sourceKey;
    let cancelled = false;
    const apply = () => {
      if (cancelled) return;
      setDuration(video.duration || 0);
      if (video.videoWidth > 0 && video.videoHeight > 0) {
        setAspect(video.videoWidth / video.videoHeight);
      }
      if (firstForSource) {
        const record = historyFor(seriesId, episodeIndex);
        const resume =
          pendingSeekRef.current > 0
            ? pendingSeekRef.current
            : record && record.vid === episode.vid
              ? record.position
              : 0;
        if (resume > 0 && Number.isFinite(video.duration)) {
          video.currentTime = Math.min(resume, Math.max(0, video.duration - 2));
        }
      }
      pendingSeekRef.current = 0;
      video.playbackRate = speed;
      // 相邻预加载的卡片不能自己播；只有当前卡在屏上才自动播放。
      if (autoPlayRef.current && activeRef.current) attemptAutoplay(video);
      setReady(true);
    };
    if (video.readyState >= 1) {
      apply();
      return () => {
        cancelled = true;
      };
    }
    const onMeta = () => apply();
    video.addEventListener('loadedmetadata', onMeta, { once: true });
    return () => {
      cancelled = true;
      video.removeEventListener('loadedmetadata', onMeta);
    };
  }, [
    episode,
    episodeIndex,
    seriesId,
    quality,
    speed,
    src,
    reloadKey,
    attemptAutoplay,
  ]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (active === false) {
      video.pause();
      return;
    }
    if (userPausedRef.current) return;
    if (autoPlayRef.current) attemptAutoplay(video);
  }, [active, attemptAutoplay, src]);

  useEffect(() => {
    const video = videoRef.current;
    if (video) video.muted = effectiveMuted;
  }, [effectiveMuted, src]);

  useEffect(() => {
    const video = videoRef.current;
    if (video) video.playbackRate = speed;
  }, [speed, src]);

  const seekToRatio = (clientX: number, track: HTMLElement) => {
    const video = videoRef.current;
    if (!video || !video.duration) return;
    const rect = track.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    video.currentTime = ratio * video.duration;
    setCurrentTime(video.currentTime);
  };

  const onProgressPointerDown = (
    event: ReactPointerEvent<HTMLDivElement>,
  ) => {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragging(true);
    seekToRatio(event.clientX, event.currentTarget);
    revealControls();
  };

  const onProgressPointerMove = (
    event: ReactPointerEvent<HTMLDivElement>,
  ) => {
    if (!dragging) return;
    seekToRatio(event.clientX, event.currentTarget);
  };

  const onProgressPointerUp = () => {
    setDragging(false);
    revealControls();
  };

  const onSeekKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'ArrowLeft') seekBy(-10);
    if (event.key === 'ArrowRight') seekBy(10);
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== 'mouse') return;
    const now = performance.now();
    if (now - lastRevealRef.current < 180) return;
    lastRevealRef.current = now;
    revealControls();
  };

  const handleVideoClick = () => {
    if (showSettings || showEpisodes) {
      setShowSettings(false);
      setShowEpisodes(false);
      return;
    }
    if (!controlsVisible) {
      revealControls();
      return;
    }
    togglePlay();
  };

  const toggleSettings = useCallback(() => {
    setShowSettings((value) => !value);
    setShowEpisodes(false);
    revealControls();
  }, [revealControls]);

  const toggleEpisodes = useCallback(() => {
    setShowEpisodes((value) => !value);
    setShowSettings(false);
    revealControls();
  }, [revealControls]);

  const closeSettings = useCallback(() => setShowSettings(false), []);
  const closeEpisodes = useCallback(() => setShowEpisodes(false), []);

  const handleEnded = () => {
    saveProgress(true);
    setPlaying(false);
    setEnded(true);
    revealControls();
    if (!autoNext) return;
    if (episodeIndex + 1 < totalEpisodes) {
      changeEpisode(episodeIndex + 1, true);
    } else {
      onEnded?.();
    }
  };

  const handleTimeUpdate = () => {
    const video = videoRef.current;
    if (!video) return;
    if (!activeRef.current) {
      video.pause();
      return;
    }
    setCurrentTime(video.currentTime);
    setDuration(video.duration || 0);
    if (video.buffered.length > 0) {
      setBuffered(video.buffered.end(video.buffered.length - 1));
    }
    saveProgress(false);
  };

  return {
    videoRef,
    pageRef,
    episode,
    episodes,
    episodeIndex,
    episodeLabel,
    totalEpisodes,
    canSwitchEpisodes,
    src,
    aspect,
    canLandscape,
    playing,
    muted: effectiveMuted,
    currentTime,
    duration,
    buffered,
    ready,
    failed,
    ended,
    quality,
    speed,
    autoNext,
    favorite,
    landscape,
    fullscreen,
    controlsVisible,
    showSettings,
    showEpisodes,
    dragging,
    notice,
    burst,
    reloadKey,
    retry,
    togglePlay,
    replay,
    seekBy,
    toggleMute,
    toggleFavorite,
    toggleSettings,
    closeSettings,
    toggleEpisodes,
    closeEpisodes,
    toggleLandscape,
    toggleFullscreen,
    selectEpisode: (index: number) => changeEpisode(index, true),
    prevEpisode: () => changeEpisode(episodeIndex - 1, true),
    nextEpisode: () => changeEpisode(episodeIndex + 1, true),
    chooseQuality,
    chooseSpeed,
    toggleAutoNext,
    revealControls,
    handleVideoClick,
    handlePointerMove,
    onProgressPointerDown,
    onProgressPointerMove,
    onProgressPointerUp,
    onSeekKeyDown,
    videoEvents: {
      onCanPlay: () => setReady(true),
      onPlaying: () => {
        // 预加载卡片的 play() 可能在滑走后才 resolve；不在屏上就立刻暂停。
        if (!activeRef.current) {
          videoRef.current?.pause();
          return;
        }
        setPlaying(true);
        setReady(true);
      },
      onPause: () => setPlaying(false),
      onWaiting: () => setReady(false),
      onTimeUpdate: handleTimeUpdate,
      onEnded: handleEnded,
      onError: () => setFailed(true),
    },
  };
}

export type DramaPlayerController = ReturnType<typeof useDramaPlayer>;
