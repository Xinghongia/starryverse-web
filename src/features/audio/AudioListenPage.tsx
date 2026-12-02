import clsx from 'clsx';
import {
  ArrowLeft,
  BookOpen,
  BookmarkCheck,
  BookmarkPlus,
  ChevronRight,
  Clock3,
  Disc3,
  Gauge,
  Headphones,
  ListMusic,
  Loader2,
  Mic2,
  Music2,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Search,
  SkipBack,
  SkipForward,
  Sparkles,
} from 'lucide-react';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useSiteAuth } from '../../app/providers/site-auth-context';
import {
  playbackDetailState,
  usePlaybackOrigin,
} from '../../lib/navigation/detail-back';
import { EmptyState } from '../../components/feedback/EmptyState';
import { ErrorState } from '../../components/feedback/ErrorState';
import { PageContainer } from '../../components/layout/PageContainer';
import { Badge } from '../../components/ui/Badge';
import { Modal } from '../../components/ui/Modal';
import { Skeleton } from '../../components/ui/Skeleton';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import {
  getAudioTimeline,
  getAudioTimepoint,
  getAudioTones,
  getBookDetail,
} from '../../lib/fanqie/api';
import type {
  FanqieAudioTimeline,
  FanqieAudioToneSet,
  FanqieBookDetail,
  FanqieDirectory,
} from '../../lib/fanqie/types';
import {
  SHELF_EVENT,
  SHELF_STORAGE_KEY,
  addToShelf,
  isOnShelf,
  removeFromShelf,
} from '../../lib/shelf/shelf';
import { loadDirectoryCached } from '../novel/directory-cache';
import { AudioLyrics } from './AudioLyrics';
import { findActiveCue } from './lyrics-utils';
import { readAudioProgress, type AudioMode } from './progress';
import { AUDIO_RATES, useAudioPlayer } from './AudioPlayerProvider';
import styles from './AudioListenPage.module.css';

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

function formatTime(seconds: number): string {
  const total = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

function pickTone(
  tones: FanqieAudioToneSet | null,
  isAudio: boolean,
  savedTone: string,
): { toneId: string; mode: AudioMode } {
  if (isAudio) return { toneId: '0', mode: 'narrator' };
  const list = tones?.ttsTones ?? [];
  if (savedTone && list.some((tone) => tone.id === savedTone)) {
    return { toneId: savedTone, mode: 'tts' };
  }
  if (tones?.recommendTone && list.some((tone) => tone.id === tones.recommendTone)) {
    return { toneId: tones.recommendTone, mode: 'tts' };
  }
  if (list[0]?.id) return { toneId: list[0].id, mode: 'tts' };
  return { toneId: '0', mode: 'tts' };
}

function PlayerSkeleton() {
  return (
    <div className={styles.skeleton} aria-hidden="true">
      <Skeleton className={styles.skeletonCover} />
      <div className={styles.skeletonBody}>
        <Skeleton style={{ width: '52%', height: 30 }} />
        <Skeleton style={{ width: '30%', height: 13, marginTop: 12 }} />
        <Skeleton style={{ width: '72%', height: 13, marginTop: 22 }} />
        <Skeleton style={{ width: '100%', height: 8, marginTop: 28 }} />
        <Skeleton style={{ width: '100%', height: 56, marginTop: 26 }} />
      </div>
    </div>
  );
}

export function AudioListenPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const detailOrigin = usePlaybackOrigin();
  const [params] = useSearchParams();
  const chapterParam = params.get('chapter') ?? '';
  const { user: siteUser } = useSiteAuth();
  const {
    session,
    openSession,
    toggle,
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
  } = useAudioPlayer();

  const [detail, setDetail] = useState<FanqieBookDetail | null>(null);
  const [directory, setDirectory] = useState<FanqieDirectory | null>(null);
  const [tones, setTones] = useState<FanqieAudioToneSet | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>(
    'loading',
  );
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [chapterOpen, setChapterOpen] = useState(false);
  const [speedOpen, setSpeedOpen] = useState(false);
  const [sleepOpen, setSleepOpen] = useState(false);
  const [chapterFilter, setChapterFilter] = useState('');
  const [now, setNow] = useState(() => Date.now());
  const [timeline, setTimeline] = useState<FanqieAudioTimeline | null>(null);
  const [timelineLoading, setTimelineLoading] = useState(false);
  const [readAlongLoading, setReadAlongLoading] = useState(false);
  const [readAlongError, setReadAlongError] = useState('');
  const openedRef = useRef('');

  useDocumentTitle(detail ? `${detail.title} · 听书` : '听书');

  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    // oxlint-disable-next-line react/set-state-in-effect
    setStatus('loading');
    setError('');
    setDetail(null);
    setDirectory(null);
    setTones(null);
    openedRef.current = '';
    Promise.all([
      getBookDetail(id, controller.signal),
      loadDirectoryCached(id, controller.signal),
      getAudioTones(id, controller.signal).catch(() => null),
    ])
      .then(([book, dir, toneSet]) => {
        if (controller.signal.aborted) return;
        setDetail(book);
        setDirectory(dir);
        setTones(toneSet);
        setStatus('ready');
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setError(reason instanceof Error ? reason.message : '听书加载失败');
        setStatus('error');
      });
    return () => controller.abort();
  }, [id, reload]);

  const chapters = useMemo(() => directory?.chapters ?? [], [directory]);

  useEffect(() => {
    if (status !== 'ready' || !detail || !chapters.length) return;
    if (session?.bookId === id) {
      if (chapterParam) {
        const target = chapters.findIndex(
          (chapter) => chapter.id === chapterParam,
        );
        if (target >= 0 && target !== session.index) goToChapter(target);
      }
      return;
    }
    if (openedRef.current === id) return;
    openedRef.current = id;
    const saved = readAudioProgress(id);
    const savedIndex = saved
      ? chapters.findIndex((chapter) => chapter.id === saved.chapterId)
      : -1;
    const index = chapterParam
      ? Math.max(
          0,
          chapters.findIndex((chapter) => chapter.id === chapterParam),
        )
      : savedIndex >= 0
        ? savedIndex
        : 0;
    const tone = pickTone(tones, detail.isAudio, saved?.toneId ?? '');
    openSession({
      bookId: id,
      title: detail.title,
      cover: detail.cover,
      author: detail.author,
      isAudio: detail.isAudio,
      chapters,
      index,
      toneId: tone.toneId,
      mode: tone.mode,
      rate: saved?.rate ?? 1,
      position: savedIndex === index ? (saved?.position ?? 0) : 0,
      autoplay: true,
    });
  }, [
    status,
    detail,
    chapters,
    tones,
    id,
    chapterParam,
    session?.bookId,
    session?.index,
    openSession,
    goToChapter,
  ]);

  const shelfType = detail?.isAudio ? 'audio' : 'novel';
  const [onShelf, setOnShelf] = useState(() =>
    isOnShelf(detail?.isAudio ? 'audio' : 'novel', id),
  );

  useEffect(() => {
    if (!id) return;
    const sync = () => setOnShelf(isOnShelf(shelfType, id));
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
  }, [id, shelfType]);

  const handleShelf = () => {
    if (!detail) return;
    if (onShelf) {
      removeFromShelf(shelfType, id);
      return;
    }
    if (!siteUser) {
      navigate(`/login?redirect=${encodeURIComponent(`/novel/${id}/listen`)}`);
      return;
    }
    addToShelf({
      mediaType: shelfType,
      id,
      title: detail.title,
      author: detail.author,
      cover: detail.cover,
      category: detail.category,
    });
  };

  useEffect(() => {
    if (!session?.sleepEndsAt) return;
    // oxlint-disable-next-line react/set-state-in-effect
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => window.clearInterval(timer);
  }, [session?.sleepEndsAt]);

  const currentSession = session?.bookId === id ? session : null;
  const chapter = currentSession
    ? currentSession.chapters[currentSession.index]
    : undefined;
  const duration = currentSession?.duration ?? 0;
  const position = currentSession?.position ?? 0;

  const timelineBookId = currentSession?.bookId ?? '';
  const timelineToneId = currentSession?.toneId ?? '';
  const timelineChapterId = chapter?.id ?? '';

  useEffect(() => {
    if (!timelineBookId || !timelineChapterId) {
      // oxlint-disable-next-line react/set-state-in-effect
      setTimeline(null);
      // oxlint-disable-next-line react/set-state-in-effect
      setTimelineLoading(false);
      return;
    }
    const controller = new AbortController();
    // oxlint-disable-next-line react/set-state-in-effect
    setTimeline(null);
    // oxlint-disable-next-line react/set-state-in-effect
    setTimelineLoading(true);
    getAudioTimeline(
      timelineChapterId,
      timelineToneId,
      1,
      controller.signal,
    )
      .then((value) => {
        if (controller.signal.aborted) return;
        setTimeline(value);
        setTimelineLoading(false);
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setTimeline({ cues: [] });
        setTimelineLoading(false);
      });
    return () => controller.abort();
  }, [timelineBookId, timelineToneId, timelineChapterId]);

  const activeCue = timeline
    ? findActiveCue(timeline.cues, position * 1000)
    : -1;
  const canReadAlong = Boolean(
    detail &&
      currentSession &&
      chapter &&
      (!detail.isAudio || detail.originalBookId || tones?.relatedNovelId),
  );

  const handleReadAlong = async () => {
    if (!detail || !currentSession || !chapter) return;
    setReadAlongError('');
    if (!detail.isAudio) {
      navigate(
        `/novel/${id}/read/${chapter.id}?listen=1&atone=${encodeURIComponent(currentSession.toneId)}`,
      );
      return;
    }
    const originalBookId =
      detail.originalBookId || tones?.relatedNovelId || '';
    if (!originalBookId) {
      setReadAlongError('这本听书没有关联原著，暂时不能边听边读。');
      return;
    }
    setReadAlongLoading(true);
    try {
      const [timepoint, novelDirectory] = await Promise.all([
        getAudioTimepoint(id, chapter.id, currentSession.toneId),
        loadDirectoryCached(originalBookId),
      ]);
      const wanted = timepoint.novelItemTitle.trim();
      const match = wanted
        ? (novelDirectory.chapters.find(
            (entry) => entry.title.trim() === wanted,
          ) ??
          novelDirectory.chapters.find(
            (entry) =>
              entry.title.includes(wanted) || wanted.includes(entry.title),
          ))
        : undefined;
      if (!match) {
        setReadAlongError('没找到对应的原著章节，先去原著详情看看。');
        return;
      }
      navigate(
        `/novel/${originalBookId}/read/${match.id}?listen=1&audio=${encodeURIComponent(id)}&aitem=${encodeURIComponent(chapter.id)}&atone=${encodeURIComponent(currentSession.toneId)}`,
      );
    } catch (reason) {
      setReadAlongError(
        reason instanceof Error ? reason.message : '边听边读暂时打不开',
      );
    } finally {
      setReadAlongLoading(false);
    }
  };
  const sleepLeft = currentSession?.sleepEndsAt
    ? Math.max(0, Math.ceil((currentSession.sleepEndsAt - now) / 1000))
    : null;
  const sleepLabel = currentSession?.sleepAtChapterEnd
    ? '本章结束后停'
    : sleepLeft !== null
      ? `剩余 ${formatTime(sleepLeft)}`
      : '定时关闭';
  const toneLabel = useMemo(() => {
    if (!currentSession) return '';
    if (currentSession.mode === 'narrator') {
      const tone = tones?.narratorTones.find(
        (entry) => entry.id === currentSession.toneId,
      );
      return tone?.title.replace(/^主播[:：]\s*/, '') || '真人讲书';
    }
    const tone = tones?.ttsTones.find(
      (entry) => entry.id === currentSession.toneId,
    );
    return tone?.title || '智能朗读';
  }, [currentSession, tones]);
  const relatedNovelId =
    detail?.isAudio && detail.originalBookId && detail.originalBookId !== id
      ? detail.originalBookId
      : tones?.relatedNovelId || '';
  const audioEditionId = !detail?.isAudio ? tones?.audioBookIds[0] ?? '' : '';

  const filteredChapters = useMemo(() => {
    const keyword = chapterFilter.trim().toLowerCase();
    const indexed = chapters.map((entry, index) => ({ entry, index }));
    if (!keyword) return indexed;
    return indexed.filter(
      ({ entry }) =>
        entry.title.toLowerCase().includes(keyword) ||
        entry.id.includes(keyword),
    );
  }, [chapters, chapterFilter]);

  const goBack = () => {
    const index = (window.history.state as { idx?: number } | null)?.idx ?? 0;
    if (index > 0) navigate(-1);
    else
      navigate(`/novel/${id}`, {
        state: playbackDetailState(detailOrigin),
      });
  };

  if (!id) {
    return (
      <PageContainer>
        <ErrorState title="没找到这本听书" message="链接里缺少作品编号。" />
      </PageContainer>
    );
  }

  if (status === 'loading') {
    return (
      <PageContainer className={styles.page}>
        <PlayerSkeleton />
      </PageContainer>
    );
  }

  if (status === 'error' || !detail) {
    return (
      <PageContainer className={styles.page}>
        <ErrorState
          title="这本听书暂时打不开"
          message={error || '听书加载失败'}
          onRetry={() => setReload((value) => value + 1)}
        />
      </PageContainer>
    );
  }

  const ready = currentSession && chapter;

  return (
    <PageContainer className={styles.page}>
      <nav className={styles.crumbs} aria-label="面包屑">
        <button type="button" onClick={goBack}>
          <ArrowLeft size={14} />
          返回上一页
        </button>
        <span>/</span>
        <Link
          to={`/novel/${id}`}
          state={playbackDetailState(detailOrigin)}
        >
          {detail.title}
        </Link>
        <span>/</span>
        <span>听书</span>
      </nav>

      <section className={styles.stage}>
        <div className={styles.stageDecor} aria-hidden="true">
          <Music2 className={styles.decorNote} size={20} />
          <Sparkles className={styles.decorSpark} size={15} />
          <span className={styles.decorDot} />
        </div>

        <header className={styles.stageTop}>
          <span className={styles.stageKicker}>
            <Disc3 size={13} />
            NOW PLAYING · 番茄畅听
          </span>
          <div className={styles.stageTags}>
            <Badge tone={detail.isAudio ? 'gold' : 'sakura'}>
              {detail.isAudio ? '真人讲书' : '智能朗读'}
            </Badge>
            {currentSession && (
              <span className={styles.chapterCount}>
                第 {currentSession.index + 1} / {currentSession.chapters.length} 章
              </span>
            )}
          </div>
        </header>

        <div className={styles.stageMain}>
          <div className={styles.artColumn}>
            <div className={styles.artWrap}>
              <div className={styles.artHalo} aria-hidden="true" />
              <div className={styles.art}>
                {detail.cover ? (
                  <img src={detail.cover} alt="" />
                ) : (
                  <span>{detail.title?.slice(0, 1) || '听'}</span>
                )}
                {currentSession?.playing && (
                  <span className={styles.playingBadge} aria-hidden="true">
                    <i />
                    <i />
                    <i />
                  </span>
                )}
                <span className={styles.artSticker}>
                  {detail.isAudio ? 'ON AIR' : 'TTS'}
                </span>
              </div>
            </div>
            <div className={styles.artCaption}>
              <span>{detail.author || '佚名'}</span>
              {detail.category && <span>{detail.category}</span>}
            </div>
          </div>

          <div className={styles.body}>
            <div className={styles.head}>
              <span className={styles.kicker}>LISTENING / 听书</span>
              <h1 className={styles.title}>{detail.title}</h1>
              <p className={styles.author}>{detail.author || '佚名'}</p>
            </div>

            {!ready ? (
              <div className={styles.emptyPlayer}>
                <Loader2 size={18} className={styles.spin} />
                正在准备音频…
              </div>
            ) : (
              <>
                <div className={styles.chapterCard}>
                  <span className={styles.chapterIcon}>
                    <Headphones size={16} />
                  </span>
                  <div className={styles.chapterText}>
                    <small>正在播放</small>
                    <strong>{chapter.title}</strong>
                  </div>
                  <span className={styles.tonePill}>{toneLabel}</span>
                </div>

                <div className={styles.lyricsPanel}>
                  <div className={styles.lyricsPanelHead}>
                    <span>
                      <Music2 size={13} />
                      逐行字幕
                    </span>
                    <span>
                      {timeline?.cues.length
                        ? `${timeline.cues.length} 句`
                        : ''}
                    </span>
                  </div>
                  <AudioLyrics
                    cues={timeline?.cues ?? []}
                    activeIndex={activeCue}
                    loading={timelineLoading || !timeline}
                    onSeek={seek}
                  />
                </div>

                <div className={styles.progress}>
                  <input
                    type="range"
                    min={0}
                    max={Math.max(duration, 1)}
                    step={0.1}
                    value={Math.min(position, duration || position)}
                    onChange={(event) => seek(Number(event.target.value))}
                    disabled={!duration}
                    aria-label="播放进度"
                    style={
                      {
                        '--progress': `${
                          duration > 0
                            ? Math.min(100, (position / duration) * 100)
                            : 0
                        }%`,
                      } as CSSProperties
                    }
                  />
                  <div className={styles.times}>
                    <span>{formatTime(position)}</span>
                    <span>{formatTime(duration)}</span>
                  </div>
                </div>

                <div className={styles.transport}>
                  <button
                    type="button"
                    onClick={prevChapter}
                    disabled={currentSession.index <= 0}
                    aria-label="上一章"
                  >
                    <SkipBack size={18} />
                  </button>
                  <button
                    type="button"
                    onClick={() => skip(-15)}
                    aria-label="后退 15 秒"
                    className={styles.skipButton}
                  >
                    <RotateCcw size={18} />
                    <span>15</span>
                  </button>
                  <button
                    type="button"
                    onClick={toggle}
                    className={styles.playButton}
                    aria-label={currentSession.playing ? '暂停' : '播放'}
                  >
                    {currentSession.loading ? (
                      <Loader2 size={24} className={styles.spin} />
                    ) : currentSession.playing ? (
                      <Pause size={26} />
                    ) : (
                      <Play size={26} />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => skip(15)}
                    aria-label="前进 15 秒"
                    className={styles.skipButton}
                  >
                    <RotateCw size={18} />
                    <span>15</span>
                  </button>
                  <button
                    type="button"
                    onClick={nextChapter}
                    disabled={
                      currentSession.index + 1 >= currentSession.chapters.length
                    }
                    aria-label="下一章"
                  >
                    <SkipForward size={18} />
                  </button>
                </div>

                {currentSession.error && (
                  <div className={styles.playerError}>
                    <span>{currentSession.error}</span>
                    <button type="button" onClick={retry}>
                      重试
                    </button>
                  </div>
                )}

                <div className={styles.toolGrid}>
                  <button
                    type="button"
                    className={styles.toolCard}
                    onClick={() => setVoiceOpen(true)}
                  >
                    <span className={styles.toolIcon}>
                      <Mic2 size={16} />
                    </span>
                    <span className={styles.toolText}>
                      <small>音色</small>
                      <strong>{toneLabel}</strong>
                    </span>
                  </button>
                  <button
                    type="button"
                    className={styles.toolCard}
                    onClick={() => setSpeedOpen(true)}
                  >
                    <span className={styles.toolIcon}>
                      <Gauge size={16} />
                    </span>
                    <span className={styles.toolText}>
                      <small>倍速</small>
                      <strong>{currentSession.rate}x</strong>
                    </span>
                  </button>
                  <button
                    type="button"
                    className={styles.toolCard}
                    onClick={() => setSleepOpen(true)}
                  >
                    <span className={styles.toolIcon}>
                      <Clock3 size={16} />
                    </span>
                    <span className={styles.toolText}>
                      <small>定时关闭</small>
                      <strong>{sleepLabel}</strong>
                    </span>
                  </button>
                  <button
                    type="button"
                    className={styles.toolCard}
                    data-active={currentSession.autoNext}
                    onClick={() => setAutoNext(!currentSession.autoNext)}
                  >
                    <span className={styles.toolIcon}>
                      <ListMusic size={16} />
                    </span>
                    <span className={styles.toolText}>
                      <small>自动连播</small>
                      <strong>{currentSession.autoNext ? '已开启' : '已关闭'}</strong>
                    </span>
                  </button>
                </div>

                <div className={styles.actionRow}>
                  <button type="button" onClick={() => setChapterOpen(true)}>
                    <ListMusic size={15} />
                    目录
                  </button>
                  <button
                    type="button"
                    className={styles.actionPrimary}
                    onClick={handleReadAlong}
                    disabled={readAlongLoading || !canReadAlong}
                    title={
                      canReadAlong
                        ? '打开原著并跟随播放高亮'
                        : '这本听书没有关联原著'
                    }
                  >
                    <BookOpen size={15} />
                    {readAlongLoading ? '正在找原著…' : '边听边读'}
                  </button>
                  <button
                    type="button"
                    data-on-shelf={onShelf}
                    onClick={handleShelf}
                  >
                    {onShelf ? (
                      <BookmarkCheck size={15} />
                    ) : (
                      <BookmarkPlus size={15} />
                    )}
                    {onShelf ? '已在书架' : '加入书架'}
                  </button>
                </div>

                {readAlongError && (
                  <p className={styles.readAlongError}>{readAlongError}</p>
                )}

                <div className={styles.links}>
                  {relatedNovelId && (
                    <Link to={`/novel/${relatedNovelId}`}>
                      原著小说
                      <ChevronRight size={13} />
                    </Link>
                  )}
                  {audioEditionId && (
                    <Link to={`/novel/${audioEditionId}/listen`}>
                      真人讲书版
                      <ChevronRight size={13} />
                    </Link>
                  )}
                  {!detail.isAudio && (
                    <Link
                      to={`/novel/${id}/read/${chapter.id}?listen=1&atone=${encodeURIComponent(currentSession.toneId)}`}
                    >
                      边听边读
                      <ChevronRight size={13} />
                    </Link>
                  )}
                  <Link to={`/novel/${id}`}>
                    作品详情
                    <ChevronRight size={13} />
                  </Link>
                </div>
              </>
            )}
          </div>
        </div>
      </section>

      <Modal
        open={voiceOpen}
        onClose={() => setVoiceOpen(false)}
        title="选择音色"
        eyebrow="VOICE"
        size="sm"
      >
        <div className={styles.sheetList}>
          {detail.isAudio ? (
            <button
              type="button"
              className={clsx(
                styles.voiceRow,
                currentSession?.mode === 'narrator' && styles.voiceActive,
              )}
              onClick={() => {
                setTone('0');
                setVoiceOpen(false);
              }}
            >
              <strong>真人讲书</strong>
              <small>番茄畅听录音</small>
              {currentSession?.mode === 'narrator' && <span>使用中</span>}
            </button>
          ) : (
            (tones?.ttsTones ?? []).map((tone) => (
              <button
                key={tone.id}
                type="button"
                className={clsx(
                  styles.voiceRow,
                  currentSession?.mode === 'tts' &&
                    currentSession.toneId === tone.id &&
                    styles.voiceActive,
                )}
                onClick={() => {
                  setTone(tone.id);
                  setVoiceOpen(false);
                }}
              >
                <strong>{tone.title}</strong>
                <small>
                  {tone.description}
                  {tone.badge ? ` · ${tone.badge}` : ''}
                </small>
                {currentSession?.mode === 'tts' &&
                  currentSession.toneId === tone.id && <span>使用中</span>}
              </button>
            ))
          )}
          {detail.isAudio && relatedNovelId && (
            <Link
              to={`/novel/${relatedNovelId}/listen`}
              className={styles.voiceSwitch}
              onClick={() => setVoiceOpen(false)}
            >
              <Mic2 size={16} />
              换成智能朗读（原著）
            </Link>
          )}
          {!detail.isAudio && audioEditionId && (
            <Link
              to={`/novel/${audioEditionId}/listen`}
              className={styles.voiceSwitch}
              onClick={() => setVoiceOpen(false)}
            >
              <Headphones size={16} />
              换成真人讲书（有声版）
            </Link>
          )}
          {!detail.isAudio && !(tones?.ttsTones.length ?? 0) && (
            <EmptyState title="没有可选音色" description="稍后再试，或直接播放默认音色。" />
          )}
        </div>
      </Modal>

      {chapterOpen && (
        <Modal
          open
          onClose={() => setChapterOpen(false)}
          title="章节目录"
          eyebrow={`${chapters.length} 章`}
          size="md"
        >
          <label className={styles.chapterFilter}>
            <Search size={14} />
            <input
              value={chapterFilter}
              onChange={(event) => setChapterFilter(event.target.value)}
              placeholder="搜章节名"
              aria-label="搜索章节"
            />
          </label>
          <ol className={styles.chapterList}>
            {filteredChapters.map(({ entry, index }) => {
              const active = index === currentSession?.index;
              return (
                <li key={entry.id}>
                  <button
                    type="button"
                    className={clsx(
                      styles.chapterRow,
                      active && styles.chapterActive,
                    )}
                    onClick={() => {
                      goToChapter(index);
                      setChapterOpen(false);
                    }}
                  >
                    <span>{String(index + 1).padStart(3, '0')}</span>
                    <strong>{entry.title}</strong>
                    {active && <small>播放中</small>}
                  </button>
                </li>
              );
            })}
          </ol>
          {filteredChapters.length === 0 && (
            <p className={styles.sheetEmpty}>没有匹配的章节。</p>
          )}
        </Modal>
      )}

      <Modal
        open={speedOpen}
        onClose={() => setSpeedOpen(false)}
        title="播放速度"
        eyebrow="SPEED"
        size="sm"
      >
        <div className={styles.rateGrid}>
          {AUDIO_RATES.map((rate) => (
            <button
              key={rate}
              type="button"
              data-active={currentSession?.rate === rate}
              onClick={() => {
                setRate(rate);
                setSpeedOpen(false);
              }}
            >
              {rate}x
            </button>
          ))}
        </div>
      </Modal>

      <Modal
        open={sleepOpen}
        onClose={() => setSleepOpen(false)}
        title="定时关闭"
        eyebrow="SLEEP TIMER"
        size="sm"
      >
        <div className={styles.sleepList}>
          {[15, 30, 60, 90].map((minutes) => (
            <button
              key={minutes}
              type="button"
              onClick={() => {
                setSleep(minutes);
                setSleepOpen(false);
              }}
            >
              {minutes} 分钟
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              setSleepAtChapterEnd(true);
              setSleepOpen(false);
            }}
          >
            本章播完就停
          </button>
          <button
            type="button"
            className={styles.sleepOff}
            onClick={() => {
              setSleep(null);
              setSleepAtChapterEnd(false);
              setSleepOpen(false);
            }}
          >
            关闭定时
          </button>
        </div>
      </Modal>
    </PageContainer>
  );
}
