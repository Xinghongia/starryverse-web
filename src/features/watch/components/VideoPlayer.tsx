import clsx from 'clsx';
import type Hls from 'hls.js';
import {
  FastForward,
  Heart,
  ListVideo,
  Loader2,
  Maximize,
  MessageSquare,
  Minimize,
  Pause,
  Play,
  Rewind,
  RotateCcw,
  RotateCw,
  SkipBack,
  SkipForward,
  Star,
  Sun,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import {
  memo,
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../../app/providers/auth-context';
import { useSiteAuth } from '../../../app/providers/site-auth-context';
import { Button } from '../../../components/ui/Button';
import type { DanmakuMode, QualityOption } from '../../../lib/myuko';
import { DanmakuComposer } from '../danmaku/DanmakuComposer';
import { DanmakuOverlay } from '../danmaku/DanmakuOverlay';
import { DanmakuPanel } from '../danmaku/DanmakuPanel';
import type { DanmakuPlayerModel } from '../hooks/useDanmaku';
import { isHlsSource, toStreamUrl } from '../stream';
import { myukoGateHref } from '../../auth/myuko-gate';
import styles from './VideoPlayer.module.css';

const RATES = [0.75, 1, 1.25, 1.5, 2];
const HOLD_DELAY = 360;
const HOLD_STEP_MS = 250;
const HOLD_STEP_SECONDS = 0.5;
const KEY_HOLD_DELAY = 400;
const SINGLE_TAP_DELAY = 300;
const DOUBLE_TAP_DISTANCE = 32;
const SCRUB_THRESHOLD = 12;
const SCRUB_SPAN_SECONDS = 15 * 60;
const PREVIEW_SEEK_INTERVAL = 300;

type HoldDirection = 'forward' | 'backward';
type GestureZone = 'left' | 'center' | 'right';

interface ScrubState {
  /** 开始拖动时的横坐标，拖动距离从这里算。 */
  startX: number;
  startTime: number;
  target: number;
  wasPaused: boolean;
  /** 拖满整个播放器宽度对应的秒数。 */
  span: number;
}

interface TouchVertical {
  side: 'left' | 'right';
  kind: 'volume' | 'brightness';
  startY: number;
  startValue: number;
  /** 上下滑动多少像素对应 100%。 */
  span: number;
}

interface PlayerGesture {
  pointerId: number;
  pointerType: string;
  zone: GestureZone;
  startX: number;
  startY: number;
  startedAt: number;
  timer: number | null;
  cancelled: boolean;
  doubleTap: boolean;
  scrub: ScrubState | null;
}

interface ActiveHold {
  direction: HoldDirection;
  source: 'pointer' | 'keyboard';
  rewindTimer: number | null;
  rewindTarget: number;
  prevRate: number;
  wasPaused: boolean;
}

interface PendingTap {
  timer: number | null;
  time: number;
  x: number;
  y: number;
}

interface KeyboardHold {
  key: 'ArrowLeft' | 'ArrowRight';
  timer: number | null;
}

type OrientationController = {
  lock?: (orientation: 'landscape' | 'portrait') => Promise<void>;
  unlock?: () => void;
};

function getOrientationController(): OrientationController | undefined {
  return (screen as unknown as { orientation?: OrientationController }).orientation;
}

function formatTime(value: number): string {
  if (!Number.isFinite(value) || value < 0) return '00:00';
  const total = Math.floor(value);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const mm = String(minutes).padStart(2, '0');
  const ss = String(seconds).padStart(2, '0');
  return hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`;
}

export interface VideoPlayerProps {
  src: string | null;
  sourceType: string;
  poster: string;
  title: string;
  subtitle: string;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  qualities?: QualityOption[];
  qualityCode?: string;
  onQualityChange?: (quality: QualityOption) => void;
  canPrev?: boolean;
  canNext?: boolean;
  onPrev?: () => void;
  onNext?: () => void;
  onOpenEpisodes?: () => void;
  onProgress?: (position: number, duration: number) => void;
  /** 播放/暂停变化，统计模块用来计时。 */
  onPlayingChange?: (playing: boolean) => void;
  episodeKey: string;
  videoId: string;
  /** 首次加载时从该秒数开始播放（续播用）。 */
  startAt?: number;
  /** 不传就不显示弹幕相关按钮和面板。 */
  danmaku?: DanmakuPlayerModel | null;
  /** 手机端按视频真实横竖方向显示；PC 始终 16:9。 */
  adaptive?: boolean;
  /** 加载完成后是否自动播放；美图详情传 false，默认 true。 */
  autoPlay?: boolean;
  /** 懒加载：先只显示封面，用户点播放后才加载视频源。 */
  lazy?: boolean;
}

export function VideoPlayer({
  src,
  sourceType,
  poster,
  title,
  subtitle,
  loading,
  error,
  onRetry,
  qualities = [],
  qualityCode = '',
  onQualityChange,
  canPrev = false,
  canNext = false,
  onPrev,
  onNext,
  onOpenEpisodes,
  onProgress,
  onPlayingChange,
  episodeKey,
  videoId,
  startAt,
  danmaku,
  adaptive = false,
  autoPlay = true,
  lazy = false,
}: VideoPlayerProps) {
  const { loggedIn } = useAuth();
  const { user: siteUser } = useSiteAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const videoRef = useRef<HTMLVideoElement>(null);
  const shellRef = useRef<HTMLDivElement>(null);
  const hideTimer = useRef<number | null>(null);
  const lastEpisodeKey = useRef(episodeKey);
  const lastTime = useRef(0);
  const resumeTime = useRef(0);
  const lastVideoIdRef = useRef(videoId);
  const initialStartRef = useRef(startAt ?? 0);
  const startAtPropRef = useRef(startAt ?? 0);
  const startAppliedRef = useRef(false);

  const [frameAspect, setFrameAspect] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [activated, setActivated] = useState(!lazy);
  const pendingPlay = useRef(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [buffered, setBuffered] = useState(0);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [rate, setRate] = useState(1);
  const [controlsVisible, setControlsVisible] = useState(true);
  const controlsVisibleRef = useRef(true);
  const [menu, setMenu] = useState<'quality' | 'rate' | null>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [mediaLoading, setMediaLoading] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [mediaNonce, setMediaNonce] = useState(0);
  const [danmakuOpen, setDanmakuOpen] = useState(false);
  const [composerOpen, setComposerOpen] = useState(false);
  const [composerTime, setComposerTime] = useState(0);
  const [toast, setToast] = useState<string | null>(null);
  const [playBurst, setPlayBurst] = useState(0);
  const [holdDirection, setHoldDirection] = useState<HoldDirection | null>(null);
  const [seekHint, setSeekHint] = useState<{
    side: 'left' | 'right';
    seconds: number;
  } | null>(null);
  const [scrubPreview, setScrubPreview] = useState<{
    time: number;
    delta: number;
  } | null>(null);
  const [brightness, setBrightness] = useState(1);
  const [verticalHint, setVerticalHint] = useState<{
    kind: 'volume' | 'brightness';
    value: number;
  } | null>(null);
  const toastTimer = useRef<number | null>(null);
  const resumeAfterComposer = useRef(false);
  const gestureRef = useRef<PlayerGesture | null>(null);
  const holdRef = useRef<ActiveHold | null>(null);
  const tapRef = useRef<PendingTap | null>(null);
  const keyHoldRef = useRef<KeyboardHold | null>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const touchScrubRef = useRef<ScrubState | null>(null);
  const touchVerticalRef = useRef<TouchVertical | null>(null);
  const brightnessRef = useRef(1);
  const previewCanvasRef = useRef<HTMLCanvasElement>(null);
  const scrubActiveRef = useRef(false);
  const lastPreviewSeekRef = useRef(0);
  const seekHintTimer = useRef<number | null>(null);
  const suppressClickRef = useRef(false);
  const clickSuppressTimer = useRef<number | null>(null);
  const centerTapRef = useRef(0);

  const qualityLabel =
    qualities.find((quality) => quality.code === qualityCode)?.label ?? '清晰度';
  const showError = error ?? mediaError;
  const showLoading = !showError && (loading || mediaLoading);
  const controlsShown = controlsVisible || Boolean(menu);
  const scrubActive = Boolean(scrubPreview);

  // 触摸事件回调可能拿到旧闭包，用 ref 记录最新状态，保证点按能稳定切换。
  const updateControlsVisible = useCallback((visible: boolean) => {
    controlsVisibleRef.current = visible;
    setControlsVisible(visible);
  }, []);

  const togglePlay = useCallback(() => {
    if (lazy && !activated) {
      pendingPlay.current = true;
      setActivated(true);
      return;
    }
    const video = videoRef.current;
    if (!video) return;
    if (!video.currentSrc && !video.src) return;
    if (video.paused) {
      if (video.ended) video.currentTime = 0;
      setPlayBurst((value) => value + 1);
      void video.play().catch(() => {});
    } else {
      video.pause();
    }
  }, [activated, lazy]);

  const seek = useCallback((value: number) => {
    const video = videoRef.current;
    if (!video || !Number.isFinite(value)) return;
    video.currentTime = value;
    lastTime.current = value;
    setCurrentTime(value);
  }, []);

  const skip = useCallback(
    (delta: number) => {
      const video = videoRef.current;
      if (!video || !Number.isFinite(video.duration)) return;
      seek(Math.min(Math.max(0, video.currentTime + delta), video.duration));
    },
    [seek],
  );

  const changeVolume = useCallback((value: number) => {
    const video = videoRef.current;
    if (!video) return;
    video.volume = Math.min(1, Math.max(0, value));
    video.muted = value === 0;
  }, []);

  const toggleMute = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = !video.muted;
  }, []);

  const toggleFullscreen = useCallback(() => {
    const shell = shellRef.current;
    if (!shell) return;
    const orientation = getOrientationController();
    if (document.fullscreenElement) {
      try {
        orientation?.unlock?.();
      } catch {
        // 个别浏览器不支持方向解锁，退出全屏即可。
      }
      void document.exitFullscreen();
      return;
    }
    void shell
      .requestFullscreen()
      .then(() => {
        // 手机全屏按视频方向锁横屏或竖屏；桌面鼠标环境保持原样。
        if (!window.matchMedia('(pointer: coarse)').matches) return;
        const video = videoRef.current;
        const portrait = Boolean(video && video.videoHeight > video.videoWidth);
        const target = adaptive && portrait ? 'portrait' : 'landscape';
        try {
          void orientation?.lock?.(target).catch(() => {});
        } catch {
          // iOS Safari 等不支持方向锁，保持当前方向。
        }
      })
      .catch(() => {});
  }, [adaptive]);

  const changeRate = useCallback((value: number) => {
    const video = videoRef.current;
    if (!video) return;
    video.playbackRate = value;
    setRate(value);
    setMenu(null);
  }, []);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 2200);
  }, []);

  const closeDanmakuComposer = useCallback(() => {
    setComposerOpen(false);
    if (resumeAfterComposer.current) {
      resumeAfterComposer.current = false;
      void videoRef.current?.play().catch(() => {});
    }
  }, []);

  const openDanmakuComposer = () => {
    if (!danmaku) return;
    if (!loggedIn) {
      const redirect = `${location.pathname}${location.search}`;
      navigate(myukoGateHref(Boolean(siteUser), redirect));
      return;
    }
    const video = videoRef.current;
    resumeAfterComposer.current = Boolean(video && !video.paused);
    if (video && !video.paused) video.pause();
    setComposerTime(Math.round((video?.currentTime ?? 0) * 1000));
    setDanmakuOpen(false);
    setComposerOpen(true);
  };

  const sendDanmaku = async (input: {
    content: string;
    mode: DanmakuMode;
    color: string;
  }) => {
    if (!danmaku) return;
    await danmaku.send({ ...input, timeMs: composerTime });
    danmaku.updateSettings({ color: input.color, enabled: true });
    showToast('弹幕已发送');
    closeDanmakuComposer();
  };

  const clearDanmaku = () => {
    if (!danmaku) return;
    danmaku.clearScreen();
    showToast('已清屏');
    setDanmakuOpen(false);
  };

  const revealControls = useCallback(() => {
    updateControlsVisible(true);
    if (hideTimer.current) window.clearTimeout(hideTimer.current);
    hideTimer.current = window.setTimeout(() => {
      updateControlsVisible(false);
    }, 2600);
  }, [updateControlsVisible]);

  const showSeekHint = useCallback((side: 'left' | 'right', seconds: number) => {
    setSeekHint({ side, seconds });
    if (seekHintTimer.current) window.clearTimeout(seekHintTimer.current);
    seekHintTimer.current = window.setTimeout(() => setSeekHint(null), 720);
  }, []);

  const suppressNextClick = useCallback(() => {
    suppressClickRef.current = true;
    if (clickSuppressTimer.current) window.clearTimeout(clickSuppressTimer.current);
    // 触屏滑动/指针取消可能没有后续 click，定时清掉避免吞掉下一次鼠标点击。
    clickSuppressTimer.current = window.setTimeout(() => {
      suppressClickRef.current = false;
    }, 600);
  }, []);

  const finishHold = useCallback(() => {
    const hold = holdRef.current;
    if (!hold) return;
    const video = videoRef.current;
    if (hold.rewindTimer) {
      window.clearInterval(hold.rewindTimer);
      hold.rewindTimer = null;
    }
    if (video) {
      if (hold.direction === 'backward') {
        // HLS 寻址可能滞后，松手时把画面落到累计目标，避免快退后弹回。
        video.currentTime = hold.rewindTarget;
        lastTime.current = hold.rewindTarget;
        setCurrentTime(hold.rewindTarget);
      }
      video.playbackRate = hold.prevRate || 1;
      if (hold.wasPaused) {
        video.pause();
      } else if (video.paused) {
        void video.play().catch(() => {});
      }
    }
    holdRef.current = null;
    setHoldDirection(null);
  }, []);

  const beginHold = useCallback(
    (direction: HoldDirection, source: 'pointer' | 'keyboard') => {
      const video = videoRef.current;
      if (!video || holdRef.current) return;
      if (!Number.isFinite(video.duration) || video.duration <= 0) return;
      const hold: ActiveHold = {
        direction,
        source,
        rewindTimer: null,
        rewindTarget: video.currentTime,
        prevRate: video.playbackRate || 1,
        wasPaused: video.paused,
      };
      holdRef.current = hold;
      setHoldDirection(direction);
      updateControlsVisible(false);
      if (direction === 'forward') {
        video.playbackRate = 2;
        void video.play().catch(() => {});
        return;
      }
      // 浏览器普遍不支持负播放速率，快退用定时回拨时间模拟 2 倍速。
      // 目标时间自己累计，避免 HLS 寻址未完成时 currentTime 还没更新导致回退变慢。
      video.pause();
      hold.rewindTimer = window.setInterval(() => {
        hold.rewindTarget = Math.max(0, hold.rewindTarget - HOLD_STEP_SECONDS);
        const current = videoRef.current;
        if (!current) return;
        current.currentTime = hold.rewindTarget;
        lastTime.current = hold.rewindTarget;
        setCurrentTime(hold.rewindTarget);
      }, HOLD_STEP_MS);
    },
    [updateControlsVisible],
  );

  const drawScrubFrame = useCallback(() => {
    const canvas = previewCanvasRef.current;
    const video = videoRef.current;
    if (!canvas || !video || video.readyState < 2) return;
    const width = video.videoWidth;
    const height = video.videoHeight;
    if (!width || !height) return;
    const targetWidth = 320;
    const targetHeight = Math.max(1, Math.round((height / width) * targetWidth));
    if (canvas.width !== targetWidth) canvas.width = targetWidth;
    if (canvas.height !== targetHeight) canvas.height = targetHeight;
    const context = canvas.getContext('2d');
    if (!context) return;
    try {
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
    } catch {
      // 解码未就绪/跨域时保留上一帧。
    }
  }, []);

  const seekScrubPreview = useCallback((target: number) => {
    const video = videoRef.current;
    if (!video) return;
    const now = performance.now();
    if (now - lastPreviewSeekRef.current < PREVIEW_SEEK_INTERVAL) return;
    if (Math.abs(video.currentTime - target) < 0.8) return;
    lastPreviewSeekRef.current = now;
    video.currentTime = target;
  }, []);

  const updateScrub = (gesture: PlayerGesture, clientX: number) => {
    const scrub = gesture.scrub;
    const video = videoRef.current;
    if (!scrub || !video) return;
    const width = video.getBoundingClientRect().width;
    if (width <= 0 || !Number.isFinite(video.duration) || video.duration <= 0) return;
    const delta = ((clientX - scrub.startX) / width) * scrub.span;
    const target = Math.min(Math.max(0, scrub.startTime + delta), video.duration);
    scrub.target = target;
    setScrubPreview({ time: target, delta: target - scrub.startTime });
    seekScrubPreview(target);
  };

  const handleVideoPointerDown = (event: ReactPointerEvent<HTMLVideoElement>) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if (gestureRef.current || holdRef.current) return;
    const video = videoRef.current;
    if (!video) return;
    const rect = video.getBoundingClientRect();
    const ratio = rect.width > 0 ? (event.clientX - rect.left) / rect.width : 0.5;
    const zone: GestureZone = ratio < 0.35 ? 'left' : ratio > 0.65 ? 'right' : 'center';
    const now = performance.now();
    if (event.pointerType !== 'mouse' && now - centerTapRef.current < 350) {
      // 刚点过中央播放键，第二次触摸不要又暂停或切功能栏。
      suppressNextClick();
      return;
    }
    let doubleTap = false;
    const pending = tapRef.current;
    if (event.pointerType !== 'mouse' && pending?.timer) {
      const within =
        now - pending.time < SINGLE_TAP_DELAY &&
        Math.hypot(event.clientX - pending.x, event.clientY - pending.y) <
          DOUBLE_TAP_DISTANCE;
      if (within) {
        window.clearTimeout(pending.timer);
        tapRef.current = null;
        doubleTap = true;
      }
    }
    const gesture: PlayerGesture = {
      pointerId: event.pointerId,
      pointerType: event.pointerType,
      zone,
      startX: event.clientX,
      startY: event.clientY,
      startedAt: now,
      timer: null,
      cancelled: false,
      doubleTap,
      scrub: null,
    };
    gestureRef.current = gesture;
    try {
      video.setPointerCapture(event.pointerId);
    } catch {
      // 指针捕获失败时仍可依赖 click 完成基础操作。
    }
    if (zone === 'center') return;
    gesture.timer = window.setTimeout(() => {
      if (gestureRef.current !== gesture) return;
      beginHold(zone === 'right' ? 'forward' : 'backward', 'pointer');
    }, HOLD_DELAY);
  };

  const handleVideoPointerMove = (event: ReactPointerEvent<HTMLVideoElement>) => {
    const gesture = gestureRef.current;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    // 触屏的横向滑动由原生 touchmove 处理，避免浏览器 pointercancel 打断。
    if (gesture.pointerType === 'touch') return;
    if (gesture.scrub) {
      updateScrub(gesture, event.clientX);
      return;
    }
    const absX = Math.abs(event.clientX - gesture.startX);
    const absY = Math.abs(event.clientY - gesture.startY);
    if (absX < SCRUB_THRESHOLD && absY < SCRUB_THRESHOLD) return;
    if (absX > SCRUB_THRESHOLD && absX > absY) {
      // 横向拖动：进入进度预览，松手再跳到目标时间。
      if (gesture.timer) {
        window.clearTimeout(gesture.timer);
        gesture.timer = null;
      }
      if (holdRef.current?.source === 'pointer') finishHold();
      const video = videoRef.current;
      if (!video || !Number.isFinite(video.duration) || video.duration <= 0) {
        gesture.cancelled = true;
        return;
      }
      gesture.scrub = {
        startX: event.clientX,
        startTime: video.currentTime,
        target: video.currentTime,
        wasPaused: video.paused,
        span: Math.min(SCRUB_SPAN_SECONDS, video.duration),
      };
      if (!video.paused) video.pause();
      updateControlsVisible(false);
      updateScrub(gesture, event.clientX);
      return;
    }
    // 竖向/斜向滑动：取消手势，把页面滚动留给浏览器。
    gesture.cancelled = true;
    if (gesture.timer) {
      window.clearTimeout(gesture.timer);
      gesture.timer = null;
    }
    if (holdRef.current?.source === 'pointer') finishHold();
  };

  const handleVideoPointerUp = (event: ReactPointerEvent<HTMLVideoElement>) => {
    const gesture = gestureRef.current;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    if (gesture.timer) {
      window.clearTimeout(gesture.timer);
      gesture.timer = null;
    }
    const releasePointer = () => {
      gestureRef.current = null;
      const video = videoRef.current;
      if (video?.hasPointerCapture?.(event.pointerId)) {
        try {
          video.releasePointerCapture(event.pointerId);
        } catch {
          // 已经释放时忽略。
        }
      }
    };
    if (gesture.scrub) {
      const video = videoRef.current;
      if (video) {
        seek(gesture.scrub.target);
        if (!gesture.scrub.wasPaused) void video.play().catch(() => {});
      }
      setScrubPreview(null);
      suppressNextClick();
      revealControls();
      releasePointer();
      return;
    }
    const moved = Math.hypot(
      event.clientX - gesture.startX,
      event.clientY - gesture.startY,
    );
    const hadHold = holdRef.current?.source === 'pointer';
    if (hadHold) {
      finishHold();
      suppressNextClick();
    } else if (
      !gesture.cancelled &&
      moved < 14 &&
      performance.now() - gesture.startedAt < 520
    ) {
      if (gesture.pointerType !== 'mouse') {
        // 手机：单击任何地方切换功能栏，双击播放/暂停。
        suppressNextClick();
        if (gesture.doubleTap) {
          togglePlay();
        } else {
          if (tapRef.current?.timer) window.clearTimeout(tapRef.current.timer);
          const now = performance.now();
          const timer = window.setTimeout(() => {
            tapRef.current = null;
            if (controlsVisibleRef.current) {
              updateControlsVisible(false);
              if (hideTimer.current) {
                window.clearTimeout(hideTimer.current);
                hideTimer.current = null;
              }
            } else {
              revealControls();
            }
          }, SINGLE_TAP_DELAY);
          tapRef.current = { timer, time: now, x: event.clientX, y: event.clientY };
        }
      }
    } else if (gesture.cancelled || gesture.pointerType !== 'mouse') {
      // 触屏滑动/滚动、鼠标拖拽时不要触发 click 的播放暂停。
      suppressNextClick();
    }
    releasePointer();
  };

  const handleVideoPointerCancel = (event: ReactPointerEvent<HTMLVideoElement>) => {
    const gesture = gestureRef.current;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    if (gesture.timer) {
      window.clearTimeout(gesture.timer);
      gesture.timer = null;
    }
    if (gesture.scrub) {
      const video = videoRef.current;
      if (video) {
        // 取消拖动时回到开始拖动的位置，避免停在预览帧。
        seek(gesture.scrub.startTime);
        if (!gesture.scrub.wasPaused) void video.play().catch(() => {});
      }
      setScrubPreview(null);
    }
    if (holdRef.current?.source === 'pointer') finishHold();
    if (gesture.pointerType !== 'mouse') suppressNextClick();
    gestureRef.current = null;
  };

  useEffect(() => {
    if (hideTimer.current) window.clearTimeout(hideTimer.current);
    if (menu) return;
    hideTimer.current = window.setTimeout(() => {
      updateControlsVisible(false);
    }, 2600);
  }, [playing, menu, updateControlsVisible]);

  useEffect(
    () => () => {
      if (hideTimer.current) window.clearTimeout(hideTimer.current);
      if (toastTimer.current) window.clearTimeout(toastTimer.current);
      if (seekHintTimer.current) window.clearTimeout(seekHintTimer.current);
      if (clickSuppressTimer.current) window.clearTimeout(clickSuppressTimer.current);
      const gesture = gestureRef.current;
      if (gesture?.timer) window.clearTimeout(gesture.timer);
      if (tapRef.current?.timer) window.clearTimeout(tapRef.current.timer);
      if (keyHoldRef.current?.timer) window.clearTimeout(keyHoldRef.current.timer);
      const hold = holdRef.current;
      if (hold?.rewindTimer) window.clearInterval(hold.rewindTimer);
    },
    [],
  );

  useEffect(() => {
    if (!playBurst) return;
    const timer = window.setTimeout(() => setPlayBurst(0), 1000);
    return () => window.clearTimeout(timer);
  }, [playBurst]);

  useEffect(() => {
    const onChange = () => {
      const active = Boolean(document.fullscreenElement);
      setFullscreen(active);
      if (!active) {
        try {
          getOrientationController()?.unlock?.();
        } catch {
          // 退出全屏时解锁失败不影响后续操作。
        }
      }
    };
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  useEffect(() => {
    startAtPropRef.current = startAt ?? 0;
  }, [startAt]);

  useEffect(() => {
    if (!menu) return;
    const close = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest('[data-player-menu]')) return;
      setMenu(null);
    };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [menu]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    if (!src) {
      // oxlint-disable-next-line react/set-state-in-effect
      setMediaLoading(false);
      return;
    }

    if (lazy && !activated) {
      // 懒加载：还没点播放，不请求视频流，只保留封面。
      // oxlint-disable-next-line react/set-state-in-effect
      setMediaLoading(false);
      return;
    }

    const videoChanged = lastVideoIdRef.current !== videoId;
    if (videoChanged) {
      lastVideoIdRef.current = videoId;
      lastTime.current = 0;
      startAppliedRef.current = false;
      // startAt 只在换作品时读取一次，避免 URL 参数变化触发重新加载。
      initialStartRef.current = startAtPropRef.current;
    }
    const sameEpisode = lastEpisodeKey.current === episodeKey;
    const firstLoad = videoChanged || !startAppliedRef.current;
    resumeTime.current = firstLoad
      ? initialStartRef.current
      : sameEpisode
        ? lastTime.current
        : 0;
    lastEpisodeKey.current = episodeKey;

    /* oxlint-disable react/set-state-in-effect */
    setMediaError(null);
    setMediaLoading(false);
    setCurrentTime(0);
    setBuffered(0);
    /* oxlint-enable react/set-state-in-effect */

    let cancelled = false;
    let started = false;
    let hls: Hls | null = null;
    const isHls = isHlsSource(src, sourceType);
    // HLS 需要 CORS；部分 MP4 CDN 会被浏览器 ORB 拦截。统一走同源代理。
    const playbackUrl = toStreamUrl(src);

    const applyResume = () => {
      if (cancelled || started) return;
      // HLS 的 MANIFEST_PARSED 可能早于时长就绪，等到有时长再 seek。
      if (!Number.isFinite(video.duration) || video.duration <= 0) return;
      started = true;
      setMediaLoading(false);
      if (resumeTime.current > 0) {
        video.currentTime = Math.min(
          resumeTime.current,
          Math.max(0, video.duration - 0.5),
        );
      }
      startAppliedRef.current = true;
      const shouldPlay = autoPlay || pendingPlay.current;
      pendingPlay.current = false;
      if (shouldPlay) void video.play().catch(() => {});
    };

    const handleLoadedMetadata = () => applyResume();
    const handleVideoError = () => {
      if (cancelled) return;
      setMediaLoading(false);
      setMediaError('视频加载失败，重试或换条线路试试。');
    };

    video.addEventListener('loadedmetadata', handleLoadedMetadata);
    video.addEventListener('canplay', handleLoadedMetadata);
    video.addEventListener('error', handleVideoError);

    if (isHls) {
      setMediaLoading(true);
      void (async () => {
        const { default: HlsPlayer } = await import('hls.js');
        if (cancelled) return;
        if (HlsPlayer.isSupported()) {
          hls = new HlsPlayer({ enableWorker: true });
          hls.on(HlsPlayer.Events.MANIFEST_PARSED, applyResume);
          hls.on(HlsPlayer.Events.ERROR, (_event, data) => {
            if (!data.fatal || cancelled) return;
            setMediaLoading(false);
            setMediaError('视频流加载失败，重试或换条线路试试。');
            hls?.destroy();
            hls = null;
          });
          hls.loadSource(playbackUrl);
          hls.attachMedia(video);
        } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
          video.src = playbackUrl;
        } else {
          setMediaLoading(false);
          setMediaError('当前浏览器不支持 HLS 播放。');
        }
      })();
    } else {
      video.src = playbackUrl;
    }

    return () => {
      cancelled = true;
      video.removeEventListener('loadedmetadata', handleLoadedMetadata);
      video.removeEventListener('canplay', handleLoadedMetadata);
      video.removeEventListener('error', handleVideoError);
      hls?.destroy();
      video.pause();
      video.removeAttribute('src');
      video.load();
    };
  }, [src, sourceType, episodeKey, videoId, mediaNonce, autoPlay, lazy, activated]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, button, [contenteditable="true"]')) {
        return;
      }
      switch (event.key) {
        case ' ':
        case 'k':
          event.preventDefault();
          togglePlay();
          revealControls();
          break;
        case 'ArrowLeft':
        case 'ArrowRight': {
          event.preventDefault();
          const key: 'ArrowLeft' | 'ArrowRight' =
            event.key === 'ArrowRight' ? 'ArrowRight' : 'ArrowLeft';
          if (holdRef.current || event.repeat || keyHoldRef.current) break;
          const direction: HoldDirection = key === 'ArrowRight' ? 'forward' : 'backward';
          // 按住 400ms 进入 2 倍速；快速松开才按单击 ±5 秒处理，避免长按时先跳 5 秒。
          const timer = window.setTimeout(() => {
            const active = keyHoldRef.current;
            if (!active || active.key !== key) return;
            active.timer = null;
            beginHold(direction, 'keyboard');
          }, KEY_HOLD_DELAY);
          keyHoldRef.current = { key, timer };
          break;
        }
        case 'ArrowUp':
          event.preventDefault();
          changeVolume((videoRef.current?.volume ?? 1) + 0.1);
          revealControls();
          break;
        case 'ArrowDown':
          event.preventDefault();
          changeVolume((videoRef.current?.volume ?? 1) - 0.1);
          revealControls();
          break;
        case 'f':
        case 'F':
          toggleFullscreen();
          break;
        case 'm':
        case 'M':
          toggleMute();
          break;
        default:
          break;
      }
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      const active = keyHoldRef.current;
      if (!active || active.key !== event.key) return;
      const quickTap = active.timer != null;
      if (active.timer) window.clearTimeout(active.timer);
      keyHoldRef.current = null;
      if (holdRef.current?.source === 'keyboard') {
        finishHold();
        revealControls();
      } else if (quickTap) {
        const forward = event.key === 'ArrowRight';
        skip(forward ? 5 : -5);
        showSeekHint(forward ? 'right' : 'left', 5);
        revealControls();
      }
    };
    const onBlur = () => {
      const active = keyHoldRef.current;
      if (active?.timer) window.clearTimeout(active.timer);
      keyHoldRef.current = null;
      if (holdRef.current) finishHold();
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [
    togglePlay,
    skip,
    changeVolume,
    toggleFullscreen,
    toggleMute,
    revealControls,
    showSeekHint,
    beginHold,
    finishHold,
  ]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const cancelPointerGesture = () => {
      const gesture = gestureRef.current;
      if (gesture?.timer) window.clearTimeout(gesture.timer);
      gestureRef.current = null;
      if (tapRef.current?.timer) window.clearTimeout(tapRef.current.timer);
      tapRef.current = null;
      if (holdRef.current?.source === 'pointer') finishHold();
    };

    const endTouchGesture = (apply: boolean) => {
      const scrub = touchScrubRef.current;
      const vertical = touchVerticalRef.current;
      touchScrubRef.current = null;
      touchVerticalRef.current = null;
      touchStartRef.current = null;
      if (scrub) {
        if (apply) {
          seek(scrub.target);
          if (!scrub.wasPaused) void video.play().catch(() => {});
          revealControls();
        } else {
          // 取消拖动时回到开始拖动的位置，避免停在预览帧。
          seek(scrub.startTime);
          if (!scrub.wasPaused) void video.play().catch(() => {});
        }
        setScrubPreview(null);
        suppressNextClick();
      }
      if (vertical) {
        setVerticalHint(null);
        suppressNextClick();
      }
    };

    const onTouchStart = (event: TouchEvent) => {
      if (event.touches.length !== 1) {
        endTouchGesture(false);
        return;
      }
      const touch = event.touches[0];
      touchStartRef.current = { x: touch.clientX, y: touch.clientY };
    };

    const onTouchMove = (event: TouchEvent) => {
      const start = touchStartRef.current;
      const touch = event.touches[0];
      if (!start || !touch) return;
      const scrub = touchScrubRef.current;
      if (scrub) {
        event.preventDefault();
        const width = video.getBoundingClientRect().width;
        if (width <= 0) return;
        const delta = ((touch.clientX - scrub.startX) / width) * scrub.span;
        const target = Math.min(
          Math.max(0, scrub.startTime + delta),
          video.duration,
        );
        scrub.target = target;
        setScrubPreview({ time: target, delta: target - scrub.startTime });
        seekScrubPreview(target);
        return;
      }
      const vertical = touchVerticalRef.current;
      if (vertical) {
        event.preventDefault();
        const delta = (vertical.startY - touch.clientY) / vertical.span;
        if (vertical.kind === 'volume') {
          const value = Math.min(1, Math.max(0, vertical.startValue + delta));
          video.volume = value;
          video.muted = value === 0;
          setVerticalHint({ kind: 'volume', value });
        } else {
          const value = Math.min(1, Math.max(0.1, vertical.startValue + delta));
          brightnessRef.current = value;
          setBrightness(value);
          setVerticalHint({ kind: 'brightness', value });
        }
        return;
      }
      const absX = Math.abs(touch.clientX - start.x);
      const absY = Math.abs(touch.clientY - start.y);
      if (absX > SCRUB_THRESHOLD && absX > absY) {
        if (!Number.isFinite(video.duration) || video.duration <= 0) return;
        // 横滑交给播放器；阻止浏览器滚动/返回手势。
        event.preventDefault();
        cancelPointerGesture();
        const nextScrub: ScrubState = {
          startX: touch.clientX,
          startTime: video.currentTime,
          target: video.currentTime,
          wasPaused: video.paused,
          span: Math.min(SCRUB_SPAN_SECONDS, video.duration),
        };
        touchScrubRef.current = nextScrub;
        if (!video.paused) video.pause();
        updateControlsVisible(false);
        setScrubPreview({ time: video.currentTime, delta: 0 });
        return;
      }
      if (absY > SCRUB_THRESHOLD && absY > absX) {
        // 左半屏亮度、右半屏音量；竖向不再滚页面。
        event.preventDefault();
        cancelPointerGesture();
        const rect = video.getBoundingClientRect();
        const side = start.x < rect.left + rect.width / 2 ? 'left' : 'right';
        const kind = side === 'left' ? 'brightness' : 'volume';
        const startValue =
          kind === 'volume'
            ? video.muted
              ? 0
              : video.volume
            : brightnessRef.current;
        touchVerticalRef.current = {
          side,
          kind,
          startY: touch.clientY,
          startValue,
          span: Math.max(80, rect.height * 0.7),
        };
        updateControlsVisible(false);
        setVerticalHint({ kind, value: startValue });
      }
    };

    const onTouchEnd = () => endTouchGesture(true);
    const onTouchCancel = () => endTouchGesture(false);

    video.addEventListener('touchstart', onTouchStart, { passive: true });
    video.addEventListener('touchmove', onTouchMove, { passive: false });
    video.addEventListener('touchend', onTouchEnd);
    video.addEventListener('touchcancel', onTouchCancel);
    return () => {
      video.removeEventListener('touchstart', onTouchStart);
      video.removeEventListener('touchmove', onTouchMove);
      video.removeEventListener('touchend', onTouchEnd);
      video.removeEventListener('touchcancel', onTouchCancel);
    };
  }, [
    finishHold,
    revealControls,
    seek,
    seekScrubPreview,
    suppressNextClick,
    updateControlsVisible,
  ]);

  useEffect(() => {
    scrubActiveRef.current = scrubActive;
    if (!scrubActive) return;
    const frame = window.requestAnimationFrame(() => drawScrubFrame());
    return () => window.cancelAnimationFrame(frame);
  }, [scrubActive, drawScrubFrame]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const onSeeked = () => {
      if (!scrubActiveRef.current) return;
      window.requestAnimationFrame(drawScrubFrame);
    };
    video.addEventListener('seeked', onSeeked);
    return () => video.removeEventListener('seeked', onSeeked);
  }, [drawScrubFrame]);

  const progressMax = duration > 0 ? duration : 0;
  const filledPercent =
    progressMax > 0 ? Math.min(100, (currentTime / progressMax) * 100) : 0;
  const bufferedPercent =
    progressMax > 0 ? Math.min(100, (buffered / progressMax) * 100) : 0;

  const retryMedia = () => {
    setMediaError(null);
    setMediaNonce((value) => value + 1);
    onRetry();
  };

  return (
    <div
      ref={shellRef}
      className={clsx(
        styles.shell,
        adaptive && styles.shellAdaptive,
        holdDirection && styles.holding,
        scrubPreview && styles.scrubbing,
        verticalHint && styles.adjusting,
        !controlsVisible && playing && styles.hideCursor,
      )}
      style={
        adaptive && frameAspect > 0
          ? ({ '--vp-ratio': String(frameAspect) } as CSSProperties)
          : undefined
      }
      onPointerMove={(event) => {
        // 只响应真正的鼠标移动；触屏合成的 mousemove 不能把刚隐藏的功能栏又拉出来。
        if (event.pointerType !== 'mouse' || holdRef.current) return;
        revealControls();
      }}
      onMouseLeave={() => {
        if (!menu) updateControlsVisible(false);
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) updateControlsVisible(false);
      }}
    >
      <video
        ref={videoRef}
        className={styles.video}
        poster={poster || undefined}
        playsInline
        preload="metadata"
        draggable={false}
        onClick={() => {
          if (suppressClickRef.current) {
            suppressClickRef.current = false;
            return;
          }
          // 桌面端单击视频仍然是播放/暂停；手机在 pointerup 里处理点按。
          togglePlay();
          updateControlsVisible(false);
        }}
        onPointerDown={handleVideoPointerDown}
        onPointerMove={handleVideoPointerMove}
        onPointerUp={handleVideoPointerUp}
        onPointerCancel={handleVideoPointerCancel}
        onContextMenu={(event) => event.preventDefault()}
        onLoadedMetadata={(event) => {
          if (!adaptive) return;
          const video = event.currentTarget;
          if (video.videoWidth <= 0 || video.videoHeight <= 0) return;
          const ratio = video.videoWidth / video.videoHeight;
          if (Number.isFinite(ratio) && ratio > 0.3 && ratio < 3.5) {
            setFrameAspect(ratio);
          }
        }}
        onTimeUpdate={(event) => {
          const video = event.currentTarget;
          setCurrentTime(video.currentTime);
          lastTime.current = video.currentTime;
          const ranges = video.buffered;
          if (ranges.length > 0) setBuffered(ranges.end(ranges.length - 1));
          onProgress?.(video.currentTime, video.duration || 0);
        }}
        onDurationChange={(event) => setDuration(event.currentTarget.duration || 0)}
        onProgress={(event) => {
          const ranges = event.currentTarget.buffered;
          if (ranges.length > 0) setBuffered(ranges.end(ranges.length - 1));
        }}
        onPlay={() => {
          setPlaying(true);
          onPlayingChange?.(true);
        }}
        onPause={() => {
          setPlaying(false);
          onPlayingChange?.(false);
        }}
        onEnded={() => {
          setPlaying(false);
          onPlayingChange?.(false);
        }}
        onVolumeChange={(event) => {
          setVolume(event.currentTarget.volume);
          setMuted(event.currentTarget.muted);
        }}
        onRateChange={(event) => setRate(event.currentTarget.playbackRate)}
      />

      <div
        className={styles.brightnessLayer}
        style={{ opacity: 1 - brightness }}
        aria-hidden="true"
      />

      {danmaku && (
        <DanmakuOverlay
          videoRef={videoRef}
          items={danmaku.items}
          settings={danmaku.settings}
          clearEpoch={danmaku.clearEpoch}
          episodeKey={episodeKey}
        />
      )}

      <div className={clsx(styles.topBar, controlsShown && styles.topBarVisible)}>
        <p className={styles.playerTitle}>{title}</p>
        <p className={styles.playerSub}>{subtitle}</p>
      </div>

      <AnimatePresence>
        {!playing &&
          !showLoading &&
          !showError &&
          !holdDirection &&
          !scrubPreview &&
          !verticalHint && (
          <motion.div
            className={styles.centerPlayWrap}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
          >
            <motion.span
              className={styles.centerPulse}
              initial={{ opacity: 0.55, scale: 1 }}
              animate={{ opacity: 0, scale: 1.65 }}
              transition={{ duration: 1.1, ease: 'easeOut' }}
              aria-hidden="true"
            />
            <motion.button
              type="button"
              className={styles.centerPlay}
              onClick={() => {
                const now = performance.now();
                if (now - centerTapRef.current < 350) return;
                centerTapRef.current = now;
                togglePlay();
              }}
              aria-label="播放"
              initial={{ scale: 0.4, rotate: -10, y: 6 }}
              animate={{ scale: 1, rotate: 0, y: 0 }}
              exit={{ scale: 0.8, opacity: 0 }}
              transition={{ type: 'spring', stiffness: 420, damping: 22 }}
              whileHover={{ scale: 1.06 }}
              whileTap={{ scale: 0.94 }}
            >
              <Play size={28} fill="currentColor" />
              <motion.span
                className={styles.zzz}
                aria-hidden="true"
                initial={{ opacity: 0, y: 2, rotate: 6 }}
                animate={{
                  opacity: [0, 1, 1, 0],
                  y: -14,
                  rotate: 10,
                }}
                transition={{
                  duration: 1.8,
                  repeat: Infinity,
                  repeatDelay: 0.5,
                  times: [0, 0.25, 0.75, 1],
                }}
              >
                Zzz
              </motion.span>
            </motion.button>
          </motion.div>
        )}
      </AnimatePresence>

      {playBurst > 0 && <PlayBurst key={playBurst} />}

      {holdDirection && (
        <div className={styles.holdOverlay} aria-hidden="true">
          <div className={styles.holdBadge}>
            {holdDirection === 'forward' ? (
              <FastForward size={18} fill="currentColor" />
            ) : (
              <Rewind size={18} fill="currentColor" />
            )}
            <span>{holdDirection === 'forward' ? '2× 快进' : '2× 快退'}</span>
            <small>{formatTime(currentTime)}</small>
          </div>
        </div>
      )}

      {seekHint && (
        <div
          className={styles.seekHint}
          data-side={seekHint.side}
          role="status"
          aria-live="polite"
        >
          {seekHint.side === 'right' ? (
            <RotateCw size={20} />
          ) : (
            <RotateCcw size={20} />
          )}
          <span>
            {seekHint.side === 'right' ? '快进' : '快退'} {seekHint.seconds} 秒
          </span>
        </div>
      )}

      {scrubPreview && (
        <div className={styles.scrubOverlay} aria-hidden="true">
          <canvas
            ref={previewCanvasRef}
            className={styles.scrubCanvas}
            width={320}
            height={180}
          />
          <div className={styles.scrubBadge}>
            {scrubPreview.delta >= 0 ? (
              <FastForward size={18} fill="currentColor" />
            ) : (
              <Rewind size={18} fill="currentColor" />
            )}
            <span className={styles.scrubTime}>{formatTime(scrubPreview.time)}</span>
            <span className={styles.scrubDelta}>
              {scrubPreview.delta >= 0 ? '+' : '-'}
              {formatTime(Math.abs(scrubPreview.delta))}
            </span>
          </div>
          <div className={styles.scrubTrack}>
            <span
              className={styles.scrubFill}
              style={{
                width: `${
                  duration > 0
                    ? Math.min(100, (scrubPreview.time / duration) * 100)
                    : 0
                }%`,
              }}
            />
          </div>
          <span className={styles.scrubHint}>
            松开跳转 · 共 {formatTime(duration)}
          </span>
        </div>
      )}

      {verticalHint && (
        <div
          className={styles.verticalHint}
          data-kind={verticalHint.kind}
          aria-hidden="true"
        >
          {verticalHint.kind === 'volume' ? (
            verticalHint.value <= 0 ? (
              <VolumeX size={18} />
            ) : (
              <Volume2 size={18} />
            )
          ) : (
            <Sun size={18} />
          )}
          <span>{Math.round(verticalHint.value * 100)}%</span>
          <div className={styles.verticalBar}>
            <span style={{ height: `${verticalHint.value * 100}%` }} />
          </div>
        </div>
      )}

      {showLoading && (
        <div className={styles.overlay}>
          <Loader2 className={styles.spin} size={30} />
          <p>正在接线，准备放映…</p>
        </div>
      )}

      {showError && (
        <div className={styles.overlay}>
          <p className={styles.overlayError}>{showError}</p>
          <Button
            variant="primary"
            size="sm"
            icon={<RotateCcw size={14} />}
            onClick={retryMedia}
          >
            重新连接
          </Button>
        </div>
      )}

      {!src && !showLoading && !showError && (
        <div className={styles.overlay}>
          <p>选一集开始放映</p>
          {onOpenEpisodes && (
            <Button variant="secondary" size="sm" onClick={onOpenEpisodes}>
              选集
            </Button>
          )}
        </div>
      )}

      <div
        className={clsx(styles.controls, controlsShown && styles.controlsVisible)}
        onMouseEnter={() => {
          if (hideTimer.current) window.clearTimeout(hideTimer.current);
        }}
        onMouseLeave={revealControls}
      >
        <div className={styles.progressRow}>
          <input
            type="range"
            className={styles.progress}
            min={0}
            max={progressMax || 0}
            step={0.1}
            value={Math.min(currentTime, progressMax)}
            disabled={progressMax <= 0}
            aria-label="播放进度"
            style={
              {
                '--filled': `${filledPercent}%`,
                '--buffered': `${bufferedPercent}%`,
              } as CSSProperties
            }
            onChange={(event) => seek(Number(event.target.value))}
          />
        </div>

        <div className={styles.buttonRow}>
          {onPrev && (
            <button
              type="button"
              className={styles.iconButton}
              onClick={onPrev}
              disabled={!canPrev}
              aria-label="上一集"
            >
              <SkipBack size={16} />
            </button>
          )}
          <button
            type="button"
            className={styles.iconButton}
            onClick={togglePlay}
            aria-label={playing ? '暂停' : '播放'}
          >
            {playing ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" />}
          </button>
          {onNext && (
            <button
              type="button"
              className={styles.iconButton}
              onClick={onNext}
              disabled={!canNext}
              aria-label="下一集"
            >
              <SkipForward size={16} />
            </button>
          )}
          <span className={styles.time}>
            {formatTime(currentTime)} / {formatTime(duration)}
          </span>

          <span className={styles.spacer} />

          <div className={styles.volumeGroup}>
            <button
              type="button"
              className={styles.iconButton}
              onClick={toggleMute}
              aria-label={muted ? '取消静音' : '静音'}
            >
              {muted || volume === 0 ? <VolumeX size={17} /> : <Volume2 size={17} />}
            </button>
            <input
              type="range"
              className={styles.volume}
              min={0}
              max={1}
              step={0.05}
              value={muted ? 0 : volume}
              aria-label="音量"
              style={
                {
                  '--volume-filled': `${(muted ? 0 : volume) * 100}%`,
                } as CSSProperties
              }
              onChange={(event) => changeVolume(Number(event.target.value))}
            />
          </div>

          {danmaku && (
            <button
              type="button"
              className={clsx(
                styles.textButton,
                danmaku.settings.enabled && styles.danmakuOn,
              )}
              onClick={() => {
                setDanmakuOpen(true);
                revealControls();
              }}
              aria-label="弹幕"
            >
              <MessageSquare size={15} />
              <span className={styles.episodesLabel}>弹幕</span>
            </button>
          )}

          <div className={styles.menuWrap} data-player-menu>
            <button
              type="button"
              className={styles.textButton}
              onClick={() => setMenu(menu === 'rate' ? null : 'rate')}
              aria-label="播放速度"
            >
              {rate}x
            </button>
            {menu === 'rate' && (
              <div className={styles.menu}>
                {RATES.map((value) => (
                  <button
                    key={value}
                    type="button"
                    className={clsx(styles.menuItem, value === rate && styles.menuActive)}
                    onClick={() => changeRate(value)}
                  >
                    {value}x
                  </button>
                ))}
              </div>
            )}
          </div>

          {qualities.length > 0 && onQualityChange && (
            <div className={styles.menuWrap} data-player-menu>
              <button
                type="button"
                className={styles.textButton}
                onClick={() => setMenu(menu === 'quality' ? null : 'quality')}
                aria-label="清晰度"
              >
                {qualityLabel}
              </button>
              {menu === 'quality' && (
                <div className={styles.menu}>
                  {qualities.map((quality) => (
                    <button
                      key={quality.code}
                      type="button"
                      className={clsx(
                        styles.menuItem,
                        quality.code === qualityCode && styles.menuActive,
                      )}
                      disabled={quality.vipOnly}
                      title={
                        quality.vipOnly ? '会员清晰度，登录并开通会员后可用' : undefined
                      }
                      onClick={() => {
                        onQualityChange(quality);
                        setMenu(null);
                      }}
                    >
                      <span>{quality.label}</span>
                      {quality.vipOnly && <span className={styles.vipTag}>VIP</span>}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {onOpenEpisodes && (
            <button
              type="button"
              className={styles.textButton}
              onClick={onOpenEpisodes}
              aria-label="选集"
            >
              <ListVideo size={16} />
              <span className={styles.episodesLabel}>选集</span>
            </button>
          )}

          <button
            type="button"
            className={styles.iconButton}
            onClick={toggleFullscreen}
            aria-label={fullscreen ? '退出全屏' : '全屏'}
          >
            {fullscreen ? <Minimize size={17} /> : <Maximize size={17} />}
          </button>
        </div>
      </div>

      {danmaku && (
        <>
          <DanmakuPanel
            open={danmakuOpen}
            onClose={() => setDanmakuOpen(false)}
            settings={danmaku.settings}
            total={danmaku.total}
            loading={danmaku.loading}
            error={danmaku.error}
            loggedIn={loggedIn}
            onChange={danmaku.updateSettings}
            onReset={danmaku.resetSettings}
            onSend={openDanmakuComposer}
            onClear={clearDanmaku}
            onReload={danmaku.reload}
          />

          <DanmakuComposer
            open={composerOpen}
            timeMs={composerTime}
            defaultColor={danmaku.settings.color}
            onClose={closeDanmakuComposer}
            onSend={sendDanmaku}
          />
        </>
      )}

      {toast && <div className={styles.playerToast}>{toast}</div>}
    </div>
  );
}

const BURST_ANGLES = [0, 60, 120, 180, 240, 300];

/** 用户点播放时的小反应：电视图标 + “开演！” + 星星/爱心散开。 */
const PlayBurst = memo(function PlayBurst() {
  return (
    <div className={styles.playBurst} aria-hidden="true">
      {BURST_ANGLES.map((angle, index) => {
        const radians = (angle * Math.PI) / 180;
        const Icon = index % 2 === 0 ? Star : Heart;
        return (
          <span
            key={angle}
            className={clsx(
              styles.spark,
              index % 2 === 0 ? styles.sparkGold : styles.sparkSakura,
            )}
            style={
              {
                '--spark-x': `${Math.round(Math.cos(radians) * 54)}px`,
                '--spark-y': `${Math.round(Math.sin(radians) * 42)}px`,
                '--spark-rotate': `${index % 2 === 0 ? -70 : 70}deg`,
                '--spark-delay': `${index * 30}ms`,
              } as CSSProperties
            }
          >
            <Icon size={index % 2 === 0 ? 12 : 10} fill="currentColor" />
          </span>
        );
      })}
      <div className={styles.burstBadge}>
        <img src="/favicon.svg" alt="" />
        <span>开演！</span>
      </div>
    </div>
  );
});
