import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { getAudioPlayInfo } from '../../lib/fanqie/api';
import type { FanqieChapter } from '../../lib/fanqie/types';
import { useStatsActivity } from '../../lib/stats/useStatsActivity';
import {
  saveAudioProgress,
  type AudioMode,
} from './progress';

export interface AudioSession {
  bookId: string;
  title: string;
  cover: string;
  author: string;
  /** 番茄畅听条目（固定录音）；false 表示普通小说走智能朗读。 */
  isAudio: boolean;
  chapters: FanqieChapter[];
  index: number;
  toneId: string;
  mode: AudioMode;
  rate: number;
  autoNext: boolean;
  position: number;
  duration: number;
  playing: boolean;
  loading: boolean;
  error: string;
  /** 定时关闭的截止时间戳；null 表示未开启。 */
  sleepEndsAt: number | null;
  /** 本章播完就停。 */
  sleepAtChapterEnd: boolean;
}

export interface OpenAudioInput {
  bookId: string;
  title: string;
  cover: string;
  author: string;
  isAudio: boolean;
  chapters: FanqieChapter[];
  index?: number;
  toneId?: string;
  mode?: AudioMode;
  rate?: number;
  autoNext?: boolean;
  /** 秒。 */
  position?: number;
  autoplay?: boolean;
}

interface AudioPlayerContextValue {
  session: AudioSession | null;
  openSession: (input: OpenAudioInput) => void;
  toggle: () => void;
  play: () => void;
  pause: () => void;
  seek: (seconds: number) => void;
  skip: (delta: number) => void;
  goToChapter: (index: number, options?: { autoplay?: boolean }) => void;
  nextChapter: () => void;
  prevChapter: () => void;
  setRate: (rate: number) => void;
  setTone: (toneId: string) => void;
  setAutoNext: (value: boolean) => void;
  setSleep: (minutes: number | null) => void;
  setSleepAtChapterEnd: (value: boolean) => void;
  retry: () => void;
  close: () => void;
}

const AudioPlayerContext = createContext<AudioPlayerContextValue | null>(null);
/** 只告诉布局层「有没有音频会话」，避免进度刷新带着整个页面重渲染。 */
const AudioPresenceContext = createContext(false);

const SAVE_INTERVAL_MS = 5_000;

export const AUDIO_RATES = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3];

export function AudioPlayerProvider({ children }: { children: ReactNode }) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [session, setSession] = useState<AudioSession | null>(null);
  const sessionRef = useRef<AudioSession | null>(null);

  useStatsActivity({
    target: session
      ? {
          module: 'audio',
          workId: session.bookId,
          title: session.title,
          cover: session.cover,
        }
      : null,
    active: Boolean(session?.playing),
    mode: 'media',
  });
  const generationRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const wantPlayRef = useRef(false);
  const pendingSeekRef = useRef(0);
  const lastSaveRef = useRef(0);

  const commit = useCallback(
    (change: Partial<AudioSession> | ((current: AudioSession) => Partial<AudioSession>)) => {
      const current = sessionRef.current;
      if (!current) return;
      const patch = typeof change === 'function' ? change(current) : change;
      const next = { ...current, ...patch };
      sessionRef.current = next;
      setSession(next);
    },
    [],
  );

  const persist = useCallback(() => {
    const s = sessionRef.current;
    const audio = audioRef.current;
    if (!s || !audio) return;
    const chapter = s.chapters[s.index];
    if (!chapter) return;
    const position = Number.isFinite(audio.currentTime)
      ? audio.currentTime
      : s.position;
    const duration =
      Number.isFinite(audio.duration) && audio.duration > 0
        ? audio.duration
        : s.duration;
    saveAudioProgress({
      bookId: s.bookId,
      title: s.title,
      cover: s.cover,
      author: s.author,
      isAudio: s.isAudio,
      chapterId: chapter.id,
      chapterTitle: chapter.title,
      index: s.index,
      chapterCount: s.chapters.length,
      position,
      duration,
      toneId: s.toneId,
      mode: s.mode,
      rate: s.rate,
      updatedAt: Date.now(),
    });
    lastSaveRef.current = Date.now();
  }, []);

  const loadChapter = useCallback(
    async (
      index: number,
      options: { position?: number; autoplay?: boolean } = {},
    ) => {
      const s = sessionRef.current;
      const audio = audioRef.current;
      if (!s || !audio) return;
      const chapter = s.chapters[index];
      if (!chapter) return;
      // 换章/换音色前先把上一章的位置写掉，否则 pause 事件会读到新章节。
      if (audio.currentSrc) persist();
      const generation = ++generationRef.current;
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      const shouldPlay = options.autoplay ?? wantPlayRef.current;
      wantPlayRef.current = shouldPlay;
      pendingSeekRef.current = Math.max(0, options.position ?? 0);
      commit({
        index,
        position: pendingSeekRef.current,
        duration: 0,
        loading: true,
        error: '',
        playing: false,
      });
      try {
        const info = await getAudioPlayInfo(
          s.bookId,
          chapter.id,
          s.toneId,
          controller.signal,
        );
        if (generation !== generationRef.current) return;
        audio.src = info.streamUrl;
        audio.playbackRate = s.rate;
        audio.load();
        commit({ loading: false, duration: info.duration || 0 });
        if (shouldPlay) {
          try {
            await audio.play();
          } catch {
            wantPlayRef.current = false;
            commit({ playing: false });
          }
        }
      } catch (error) {
        if (generation !== generationRef.current) return;
        if (error instanceof DOMException && error.name === 'AbortError') return;
        commit({
          loading: false,
          playing: false,
          error: error instanceof Error ? error.message : '音频加载失败',
        });
      }
    },
    [commit, persist],
  );

  const openSession = useCallback(
    (input: OpenAudioInput) => {
      const audio = audioRef.current;
      if (!audio) return;
      if (audio.currentSrc) persist();
      abortRef.current?.abort();
      generationRef.current += 1;
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
      const index = Math.max(
        0,
        Math.min(input.index ?? 0, input.chapters.length - 1),
      );
      const next: AudioSession = {
        bookId: input.bookId,
        title: input.title,
        cover: input.cover,
        author: input.author,
        isAudio: input.isAudio,
        chapters: input.chapters,
        index,
        toneId: input.toneId ?? '0',
        mode: input.mode ?? (input.isAudio ? 'narrator' : 'tts'),
        rate: input.rate ?? 1,
        autoNext: input.autoNext ?? true,
        position: Math.max(0, input.position ?? 0),
        duration: 0,
        playing: false,
        loading: true,
        error: '',
        sleepEndsAt: null,
        sleepAtChapterEnd: false,
      };
      sessionRef.current = next;
      setSession(next);
      wantPlayRef.current = input.autoplay ?? false;
      void loadChapter(index, {
        position: next.position,
        autoplay: input.autoplay ?? false,
      });
    },
    [loadChapter, persist],
  );

  const play = useCallback(() => {
    const audio = audioRef.current;
    if (!audio || !sessionRef.current) return;
    wantPlayRef.current = true;
    void audio.play().catch(() => {
      wantPlayRef.current = false;
      commit({ playing: false });
    });
  }, [commit]);

  const pause = useCallback(() => {
    wantPlayRef.current = false;
    audioRef.current?.pause();
  }, []);

  const toggle = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) play();
    else pause();
  }, [pause, play]);

  const seek = useCallback(
    (seconds: number) => {
      const audio = audioRef.current;
      const s = sessionRef.current;
      if (!audio || !s) return;
      const max =
        Number.isFinite(audio.duration) && audio.duration > 0
          ? audio.duration
          : s.duration;
      const target = Math.max(0, Math.min(seconds, max || seconds));
      audio.currentTime = target;
      commit({ position: target });
      persist();
    },
    [commit, persist],
  );

  const skip = useCallback(
    (delta: number) => {
      const audio = audioRef.current;
      if (!audio) return;
      seek(audio.currentTime + delta);
    },
    [seek],
  );

  const goToChapter = useCallback(
    (index: number, options: { autoplay?: boolean } = {}) => {
      const s = sessionRef.current;
      if (!s || index < 0 || index >= s.chapters.length) return;
      void loadChapter(index, {
        position: 0,
        autoplay: options.autoplay ?? wantPlayRef.current,
      });
    },
    [loadChapter],
  );

  const nextChapter = useCallback(() => {
    const s = sessionRef.current;
    if (!s) return;
    goToChapter(s.index + 1, { autoplay: wantPlayRef.current });
  }, [goToChapter]);

  const prevChapter = useCallback(() => {
    const s = sessionRef.current;
    if (!s) return;
    goToChapter(s.index - 1, { autoplay: wantPlayRef.current });
  }, [goToChapter]);

  const setRate = useCallback(
    (rate: number) => {
      const audio = audioRef.current;
      const s = sessionRef.current;
      if (!s) return;
      const safe = AUDIO_RATES.includes(rate) ? rate : 1;
      if (audio) audio.playbackRate = safe;
      commit({ rate: safe });
      persist();
    },
    [commit, persist],
  );

  const setTone = useCallback(
    (toneId: string) => {
      const s = sessionRef.current;
      const audio = audioRef.current;
      if (!s) return;
      const position = audio?.currentTime ?? s.position;
      commit({ toneId });
      void loadChapter(s.index, {
        position,
        autoplay: wantPlayRef.current,
      });
    },
    [commit, loadChapter],
  );

  const setAutoNext = useCallback(
    (value: boolean) => {
      commit({ autoNext: value });
    },
    [commit],
  );

  const setSleep = useCallback(
    (minutes: number | null) => {
      commit({
        sleepEndsAt:
          minutes && minutes > 0 ? Date.now() + minutes * 60_000 : null,
        sleepAtChapterEnd: false,
      });
    },
    [commit],
  );

  const setSleepAtChapterEnd = useCallback(
    (value: boolean) => {
      commit({
        sleepAtChapterEnd: value,
        sleepEndsAt: null,
      });
    },
    [commit],
  );

  const retry = useCallback(() => {
    const s = sessionRef.current;
    const audio = audioRef.current;
    if (!s) return;
    void loadChapter(s.index, {
      position: audio?.currentTime ?? s.position,
      autoplay: wantPlayRef.current,
    });
  }, [loadChapter]);

  const close = useCallback(() => {
    persist();
    abortRef.current?.abort();
    generationRef.current += 1;
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
    }
    wantPlayRef.current = false;
    sessionRef.current = null;
    setSession(null);
  }, [persist]);

  // 音频元素事件：进度、播放状态、自动连播和定时关闭。
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const onLoadedMetadata = () => {
      const s = sessionRef.current;
      if (!s) return;
      const duration = Number.isFinite(audio.duration)
        ? audio.duration
        : s.duration;
      if (pendingSeekRef.current > 0 && pendingSeekRef.current < duration - 1) {
        audio.currentTime = pendingSeekRef.current;
      }
      pendingSeekRef.current = 0;
      audio.playbackRate = s.rate;
      commit({ duration });
    };
    const onTimeUpdate = () => {
      const s = sessionRef.current;
      if (!s) return;
      commit({
        position: audio.currentTime,
        duration: Number.isFinite(audio.duration) ? audio.duration : s.duration,
      });
      if (Date.now() - lastSaveRef.current >= SAVE_INTERVAL_MS) persist();
    };
    const onPlay = () => {
      wantPlayRef.current = true;
      commit({ playing: true, error: '' });
    };
    const onPause = () => {
      wantPlayRef.current = false;
      commit({ playing: false });
      persist();
    };
    const onWaiting = () => commit({ loading: true });
    const onPlaying = () => commit({ loading: false, playing: true });
    const onEnded = () => {
      const s = sessionRef.current;
      if (!s) return;
      if (s.sleepAtChapterEnd) {
        wantPlayRef.current = false;
        commit({ playing: false, sleepAtChapterEnd: false });
        persist();
        return;
      }
      if (s.autoNext && s.index + 1 < s.chapters.length) {
        void loadChapter(s.index + 1, { position: 0, autoplay: true });
        return;
      }
      wantPlayRef.current = false;
      commit({ playing: false });
      persist();
    };
    const onError = () => {
      if (!audio.currentSrc) return;
      commit({ error: '音频播放失败', loading: false, playing: false });
    };
    audio.addEventListener('loadedmetadata', onLoadedMetadata);
    audio.addEventListener('timeupdate', onTimeUpdate);
    audio.addEventListener('play', onPlay);
    audio.addEventListener('pause', onPause);
    audio.addEventListener('waiting', onWaiting);
    audio.addEventListener('playing', onPlaying);
    audio.addEventListener('ended', onEnded);
    audio.addEventListener('error', onError);
    return () => {
      audio.removeEventListener('loadedmetadata', onLoadedMetadata);
      audio.removeEventListener('timeupdate', onTimeUpdate);
      audio.removeEventListener('play', onPlay);
      audio.removeEventListener('pause', onPause);
      audio.removeEventListener('waiting', onWaiting);
      audio.removeEventListener('playing', onPlaying);
      audio.removeEventListener('ended', onEnded);
      audio.removeEventListener('error', onError);
    };
  }, [commit, loadChapter, persist]);

  // 定时关闭。
  useEffect(() => {
    if (!session?.sleepEndsAt) return;
    const timer = window.setInterval(() => {
      const s = sessionRef.current;
      if (!s?.sleepEndsAt) return;
      if (Date.now() >= s.sleepEndsAt) {
        wantPlayRef.current = false;
        audioRef.current?.pause();
        commit({ sleepEndsAt: null, playing: false });
      }
    }, 1_000);
    return () => window.clearInterval(timer);
  }, [session?.sleepEndsAt, commit]);

  // 离开页面/切后台时补写进度。
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === 'hidden') persist();
    };
    window.addEventListener('beforeunload', persist);
    document.addEventListener('visibilitychange', onHide);
    return () => {
      window.removeEventListener('beforeunload', persist);
      document.removeEventListener('visibilitychange', onHide);
    };
  }, [persist]);

  const mediaBookId = session?.bookId ?? '';
  const mediaIndex = session?.index ?? -1;
  const mediaTitle = session?.title ?? '';
  const mediaAuthor = session?.author ?? '';
  const mediaCover = session?.cover ?? '';
  const mediaChapterTitle = session
    ? (session.chapters[session.index]?.title ?? '')
    : '';

  // 锁屏/媒体键。只依赖展示信息，进度刷新不重设 metadata。
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) {
      return;
    }
    const media = navigator.mediaSession;
    if (!mediaBookId) {
      media.metadata = null;
      return;
    }
    if (typeof MediaMetadata !== 'undefined') {
      media.metadata = new MediaMetadata({
        title: mediaChapterTitle || mediaTitle,
        artist: mediaAuthor || mediaTitle,
        album: mediaTitle,
        artwork: mediaCover
          ? [{ src: mediaCover, sizes: '512x512' }]
          : [],
      });
    }
    const handlers: Array<[MediaSessionAction, MediaSessionActionHandler]> = [
      ['play', () => play()],
      ['pause', () => pause()],
      ['previoustrack', () => prevChapter()],
      ['nexttrack', () => nextChapter()],
      ['seekbackward', () => skip(-15)],
      ['seekforward', () => skip(15)],
      [
        'seekto',
        (details) => {
          if (typeof details.seekTime === 'number') seek(details.seekTime);
        },
      ],
    ];
    for (const [action, handler] of handlers) {
      try {
        media.setActionHandler(action, handler);
      } catch {
        // 个别浏览器不支持某个动作。
      }
    }
    return () => {
      for (const [action] of handlers) {
        try {
          media.setActionHandler(action, null);
        } catch {
          // 忽略。
        }
      }
    };
  }, [
    mediaBookId,
    mediaIndex,
    mediaTitle,
    mediaAuthor,
    mediaCover,
    mediaChapterTitle,
    nextChapter,
    pause,
    play,
    prevChapter,
    seek,
    skip,
  ]);

  const value = useMemo<AudioPlayerContextValue>(
    () => ({
      session,
      openSession,
      toggle,
      play,
      pause,
      seek,
      skip,
      goToChapter,
      nextChapter,
      prevChapter,
      setRate,
      setTone,
      setAutoNext,
      setSleep,
      setSleepAtChapterEnd,
      retry,
      close,
    }),
    [
      session,
      openSession,
      toggle,
      play,
      pause,
      seek,
      skip,
      goToChapter,
      nextChapter,
      prevChapter,
      setRate,
      setTone,
      setAutoNext,
      setSleep,
      setSleepAtChapterEnd,
      retry,
      close,
    ],
  );

  return (
    <AudioPresenceContext.Provider value={session !== null}>
      <AudioPlayerContext.Provider value={value}>
        {children}
        <audio ref={audioRef} preload="metadata" />
      </AudioPlayerContext.Provider>
    </AudioPresenceContext.Provider>
  );
}

export function useAudioPlayer(): AudioPlayerContextValue {
  const value = useContext(AudioPlayerContext);
  if (!value) {
    throw new Error('useAudioPlayer 必须在 AudioPlayerProvider 内使用');
  }
  return value;
}

export function useAudioPresence(): boolean {
  return useContext(AudioPresenceContext);
}
