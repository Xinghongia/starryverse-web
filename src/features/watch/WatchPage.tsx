import {
  ArrowLeft,
  ArrowUpDown,
  ArrowUpRight,
  ListVideo,
  SkipBack,
  SkipForward,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Link,
  useLocation,
  useParams,
  useSearchParams,
} from 'react-router-dom';
import { useAuth } from '../../app/providers/auth-context';
import { EmptyState } from '../../components/feedback/EmptyState';
import { ErrorState } from '../../components/feedback/ErrorState';
import { PageContainer } from '../../components/layout/PageContainer';
import { SectionHeader } from '../../components/layout/SectionHeader';
import { EpisodeGrid } from '../../components/media/EpisodeGrid';
import { Button } from '../../components/ui/Button';
import { Chip } from '../../components/ui/Chip';
import { Skeleton } from '../../components/ui/Skeleton';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { useVideoResume } from '../../hooks/useVideoResume';
import { useStatsActivity } from '../../lib/stats/useStatsActivity';
import { formatPlayCount, formatScore } from '../../lib/format/number';
import { formatSchedule } from '../../lib/format/schedule';
import { saveLocalHistory } from '../../lib/history/local-history';
import {
  playbackDetailState,
  usePlaybackOrigin,
} from '../../lib/navigation/detail-back';
import type { VideoEpisode } from '../../lib/myuko';
import { CommentSection } from './comments/CommentSection';
import { EpisodeDrawer } from './components/EpisodeDrawer';
import { VideoPlayer } from './components/VideoPlayer';
import { useDanmaku } from './hooks/useDanmaku';
import { useDanmakuSettings } from './hooks/useDanmakuSettings';
import { useWatch } from './hooks/useWatch';
import styles from './WatchPage.module.css';

/** v2 分段播放：把接口返回的 m3u8 文本转成同源 blob URL，交给 hls.js。 */
function useHlsBlobUrl(text: string | undefined): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!text) {
      // oxlint-disable-next-line react/set-state-in-effect
      setUrl(null);
      return;
    }
    const next = URL.createObjectURL(
      new Blob([text], { type: 'application/vnd.apple.mpegurl' }),
    );
    // oxlint-disable-next-line react/set-state-in-effect
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [text]);
  return url;
}

export function WatchPage() {
  const { id = '' } = useParams();
  // key 换作品时整体重置，避免上一部的播放进度/续播时间串到下一部。
  return <WatchView key={id} id={id} />;
}

function WatchView({ id }: { id: string }) {
  const detailOrigin = usePlaybackOrigin();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const rawPlayer = searchParams.get('player') ?? undefined;
  const rawEp = searchParams.get('ep');
  const urlEp = rawEp && /^\d+$/.test(rawEp) ? Number(rawEp) : null;
  const rawStart = searchParams.get('start');
  const startSeconds =
    rawStart && /^\d+$/.test(rawStart)
      ? Math.min(Number(rawStart), 24 * 60 * 60)
      : 0;

  const watch = useWatch(id, rawPlayer, urlEp);
  const hlsBlobUrl = useHlsBlobUrl(watch.source?.hlsText);
  const playerSrc = watch.source?.hlsText
    ? hlsBlobUrl
    : (watch.source?.url ?? null);
  const { loggedIn } = useAuth();
  const resume = useVideoResume(id, loggedIn);
  const danmakuSettings = useDanmakuSettings();
  const danmaku = useDanmaku(id, watch.playerCode, watch.epNum);
  const danmakuModel = {
    ...danmaku,
    settings: danmakuSettings.settings,
    updateSettings: danmakuSettings.update,
    resetSettings: danmakuSettings.reset,
  };
  const startEpisodeRef = useRef<number | null>(urlEp);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [episodesExpanded, setEpisodesExpanded] = useState(false);
  const [episodeOrder, setEpisodeOrder] = useState<'asc' | 'desc'>('asc');
  const orderedEpisodes = useMemo(
    () =>
      episodeOrder === 'asc' ? watch.episodes : [...watch.episodes].reverse(),
    [watch.episodes, episodeOrder],
  );
  const visibleEpisodes = episodesExpanded
    ? orderedEpisodes
    : orderedEpisodes.slice(0, 60);

  useEffect(() => {
    if (startEpisodeRef.current == null && watch.epNum != null) {
      startEpisodeRef.current = watch.epNum;
    }
  }, [watch.epNum]);
  const playbackRef = useRef({
    episodeNum: 0,
    playerCode: '',
    videoName: '',
    coverUrl: '',
    position: 0,
    duration: 0,
    lastUpload: 0,
    lastLocalSave: 0,
  });

  useEffect(() => {
    playbackRef.current.episodeNum = watch.currentEpisode?.num ?? 0;
    playbackRef.current.playerCode = watch.playerCode;
    if (watch.detail) {
      playbackRef.current.videoName = watch.detail.title;
      playbackRef.current.coverUrl = watch.detail.coverUrl;
    }
  }, [watch.currentEpisode, watch.playerCode, watch.detail]);

  const saveLocalProgress = useCallback(
    (force = false) => {
      const current = playbackRef.current;
      if (
        !current.episodeNum ||
        !current.videoName ||
        current.position <= 0 ||
        current.duration <= 0
      ) {
        return;
      }
      const now = Date.now();
      // 本机记录 2 秒一写，另一个标签页的历史页能很快看到最新进度。
      if (!force && now - current.lastLocalSave < 2000) return;
      current.lastLocalSave = now;
      saveLocalHistory({
        videoId: id,
        videoName: current.videoName,
        coverUrl: current.coverUrl,
        episodeNum: current.episodeNum,
        positionMs: Math.round(current.position * 1000),
        durationMs: Math.round(current.duration * 1000),
        playerCode: current.playerCode,
        updatedAt: now,
      });
    },
    [id],
  );

  const uploadProgress = useCallback(async () => {
    if (!loggedIn) return;
    const current = playbackRef.current;
    if (!current.episodeNum || current.position <= 0 || current.duration <= 0) {
      return;
    }
    try {
      const { myukoApi } = await import('../../lib/myuko/browser');
      await myukoApi.uploadPlayHistory({
        videoId: id,
        episodeNum: current.episodeNum,
        positionMs: Math.round(current.position * 1000),
        durationMs: Math.round(current.duration * 1000),
        playerCode: current.playerCode,
      });
    } catch {
      // 观看记录上报失败不打断播放。
    }
  }, [id, loggedIn]);

  const handleProgress = useCallback(
    (position: number, duration: number) => {
      const current = playbackRef.current;
      current.position = position;
      current.duration = duration;
      saveLocalProgress(false);
      if (!loggedIn || position <= 0 || duration <= 0) return;
      const now = Date.now();
      if (now - current.lastUpload < 15_000) return;
      current.lastUpload = now;
      void uploadProgress();
    },
    [loggedIn, uploadProgress, saveLocalProgress],
  );

  useEffect(
    () => () => {
      saveLocalProgress(true);
      void uploadProgress();
    },
    [saveLocalProgress, uploadProgress],
  );

  // 切后台或关闭页面时也补写一次，历史页能尽快看到最新进度。
  useEffect(() => {
    const flush = () => {
      saveLocalProgress(true);
      void uploadProgress();
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flush();
    };
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [saveLocalProgress, uploadProgress]);

  const episodeLabel = watch.currentEpisode
    ? watch.currentEpisode.displayName ||
      (watch.episodes.length === 1 ? '正片' : `第 ${watch.currentEpisode.num} 话`)
    : '';
  const playerName =
    watch.detail?.players.find((player) => player.code === watch.playerCode)?.name ?? '';

  useDocumentTitle(
    watch.detail
      ? `${watch.detail.title}${episodeLabel ? ` · ${episodeLabel}` : ''}`
      : '播放',
  );

  useStatsActivity({
    target: watch.detail
      ? {
          module: 'anime',
          workId: id,
          title: watch.detail.title,
          cover: watch.detail.coverUrl,
        }
      : null,
    active: playing,
    mode: 'media',
  });

  useEffect(() => {
    if (!watch.detail) return;
    const next = new URLSearchParams(searchParams);
    let changed = false;
    if (watch.playerCode && next.get('player') !== watch.playerCode) {
      next.set('player', watch.playerCode);
      changed = true;
    }
    if (watch.epNum != null && next.get('ep') !== String(watch.epNum)) {
      next.set('ep', String(watch.epNum));
      changed = true;
    }
    if (
      next.has('start') &&
      startEpisodeRef.current != null &&
      watch.epNum != null &&
      watch.epNum !== startEpisodeRef.current
    ) {
      next.delete('start');
      changed = true;
    }
    // 补全 player/ep 参数时保留导航 state，否则详情页带过来的
    // detailOriginIdx 会被这次 replace 冲掉，返回按钮又会回到播放页。
    if (changed) {
      setSearchParams(next, { replace: true, state: location.state });
    }
  }, [
    watch.detail,
    watch.playerCode,
    watch.epNum,
    searchParams,
    setSearchParams,
    location.state,
  ]);

  if (!id) {
    return (
      <PageContainer className={styles.page}>
        <ErrorState title="没找到这部作品" message="链接里缺少作品编号。" />
      </PageContainer>
    );
  }

  if (watch.detailError) {
    return (
      <PageContainer className={styles.page}>
        <ErrorState message={watch.detailError} onRetry={watch.retryDetail} />
      </PageContainer>
    );
  }

  if (watch.detailLoading || !watch.detail) {
    return (
      <PageContainer className={styles.page}>
        <div className={styles.watchWidth}>
          <div className={styles.topline}>
            <Skeleton className={styles.skeletonBack} />
            <Skeleton className={styles.skeletonKicker} />
          </div>
          <div className={styles.cinemaInner}>
            <Skeleton className={styles.skeletonPlayer} />
            <div className={styles.skeletonMeta}>
              <Skeleton className={styles.skeletonTitle} />
              <Skeleton className={styles.skeletonActions} />
            </div>
          </div>
        </div>
      </PageContainer>
    );
  }

  const detail = watch.detail;
  const selectEpisode = (episode: VideoEpisode) => {
    saveLocalProgress(true);
    void uploadProgress();
    watch.changeEpisode(episode.num);
    setDrawerOpen(false);
  };
  const retryPlayback = () => {
    if (watch.episodesError) watch.retryEpisodes();
    else watch.retrySource();
  };
  const subtitle = [
    episodeLabel,
    playerName ? `线路 · ${playerName}` : '',
    watch.source?.qualityLabel ?? '',
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <PageContainer className={styles.page}>
      <div className={styles.watchWidth}>
        <div className={styles.topline}>
          <Link
            to={`/anime/${id}`}
            state={playbackDetailState(detailOrigin)}
            className={styles.back}
          >
            <ArrowLeft size={15} />
            返回详情
          </Link>
          <span className={styles.kicker}>CINEMA / 放映厅</span>
        </div>

      <section className={styles.cinema}>
        <div className={styles.cinemaInner}>
          <VideoPlayer
            src={playerSrc}
            sourceType={watch.source?.type ?? ''}
            poster={detail.coverUrl}
            title={detail.title}
            subtitle={subtitle}
            loading={
              watch.sourceLoading ||
              watch.episodesLoading ||
              Boolean(watch.source?.hlsText && !hlsBlobUrl)
            }
            error={watch.sourceError ?? watch.episodesError}
            onRetry={retryPlayback}
            qualities={watch.qualities}
            qualityCode={watch.qualityCode}
            onQualityChange={watch.changeQuality}
            canPrev={Boolean(watch.prevEpisode)}
            canNext={Boolean(watch.nextEpisode)}
            onPrev={() => watch.prevEpisode && selectEpisode(watch.prevEpisode)}
            onNext={() => watch.nextEpisode && selectEpisode(watch.nextEpisode)}
            onOpenEpisodes={() => setDrawerOpen(true)}
            onProgress={handleProgress}
            onPlayingChange={setPlaying}
            episodeKey={`${id}:${watch.playerCode}:${watch.epNum ?? ''}`}
            videoId={id}
            startAt={startSeconds}
            danmaku={danmakuModel}
          />

          <div className={styles.stageMeta}>
            <div className={styles.nowPlaying}>
              <span className={styles.kicker}>NOW PLAYING</span>
              <h1 className={styles.title}>{detail.title}</h1>
              <p className={styles.subline}>
                {episodeLabel && <span>{episodeLabel}</span>}
                {playerName && <span>线路 · {playerName}</span>}
                {watch.source?.qualityLabel && (
                  <span>
                    {watch.source.qualityLabel}
                    {watch.source.codec ? ` · ${watch.source.codec}` : ''}
                  </span>
                )}
              </p>
            </div>
            <div className={styles.stageActions}>
              <Button
                variant="secondary"
                size="sm"
                icon={<ListVideo size={14} />}
                onClick={() => setDrawerOpen(true)}
              >
                选集
              </Button>
              <Button
                variant="secondary"
                size="sm"
                icon={<SkipBack size={14} />}
                disabled={!watch.prevEpisode}
                onClick={() => watch.prevEpisode && selectEpisode(watch.prevEpisode)}
              >
                上一集
              </Button>
              <Button
                variant="primary"
                size="sm"
                icon={<SkipForward size={14} />}
                disabled={!watch.nextEpisode}
                onClick={() => watch.nextEpisode && selectEpisode(watch.nextEpisode)}
              >
                下一集
              </Button>
            </div>
          </div>

          <div className={styles.lineBar}>
            <span className={styles.lineLabel}>放映线路</span>
            <div className={styles.lines}>
              {detail.players.length > 0 ? (
                detail.players.map((player) => (
                  <Chip
                    key={player.code}
                    active={player.code === watch.playerCode}
                    onClick={() => watch.changePlayer(player.code)}
                  >
                    {player.name}
                    {player.isVip && ' · VIP'}
                  </Chip>
                ))
              ) : (
                <span className={styles.noLine}>暂无可用线路</span>
              )}
            </div>
          </div>
        </div>
      </section>

      <section className={styles.info}>
        <div className={styles.infoMain}>
          <h2 className={styles.infoTitle}>剧情简介</h2>
          <p className={styles.description}>{detail.description || '暂无简介'}</p>
          {detail.tags.length > 0 && (
            <div className={styles.tags}>
              {detail.tags.map((tag) => (
                <Link
                  key={tag}
                  to={`/search?q=${encodeURIComponent(tag)}`}
                  className={styles.tag}
                >
                  #{tag}
                </Link>
              ))}
            </div>
          )}
        </div>
        <aside className={styles.infoSide}>
          <dl className={styles.metaList}>
            <div>
              <dt>评分</dt>
              <dd>{formatScore(detail.score) || '—'}</dd>
            </div>
            <div>
              <dt>播放</dt>
              <dd>{formatPlayCount(detail.playCount) || '—'}</dd>
            </div>
            <div>
              <dt>更新</dt>
              <dd>{formatSchedule(detail.updateSchedule)}</dd>
            </div>
            <div>
              <dt>状态</dt>
              <dd>{detail.isFinished ? '已完结' : '连载中'}</dd>
            </div>
          </dl>
          <Link
            to={`/anime/${id}`}
            state={playbackDetailState(detailOrigin)}
            className={styles.detailLink}
          >
            查看完整详情
            <ArrowUpRight size={14} />
          </Link>
        </aside>
      </section>

      <section className={styles.episodeSection}>
        <SectionHeader
          index="01"
          title="剧集票根"
          eyebrow="EPISODES"
          action={
            <Button
              variant="secondary"
              size="sm"
              icon={<ArrowUpDown size={13} />}
              onClick={() =>
                setEpisodeOrder((value) => (value === 'asc' ? 'desc' : 'asc'))
              }
            >
              {episodeOrder === 'asc' ? '正序' : '倒序'}
            </Button>
          }
        />

        {watch.episodesLoading && (
          <div className={styles.episodeSkeleton}>
            {Array.from({ length: 12 }, (_, index) => (
              <Skeleton key={index} className={styles.episodeSkeletonCell} />
            ))}
          </div>
        )}

        {!watch.episodesLoading && watch.episodesError && (
          <ErrorState
            title="剧集没加载出来"
            message={watch.episodesError}
            onRetry={watch.retryEpisodes}
          />
        )}

        {!watch.episodesLoading &&
          !watch.episodesError &&
          watch.episodes.length === 0 && (
            <EmptyState
              title="这条线路还没有剧集"
              description="换一条放映线路试试。"
            />
          )}

        {!watch.episodesLoading &&
          !watch.episodesError &&
          watch.episodes.length > 0 && (
            <>
              <EpisodeGrid
                episodes={visibleEpisodes}
                activeNum={watch.epNum}
                watchedNum={resume?.episodeNum ?? null}
                onSelect={selectEpisode}
              />
              {orderedEpisodes.length > 60 && (
                <div className={styles.episodeMore}>
                  <Button
                    variant="secondary"
                    size="md"
                    onClick={() => setEpisodesExpanded((value) => !value)}
                  >
                    {episodesExpanded
                      ? '收起剧集'
                      : `展开全部 ${orderedEpisodes.length} 集`}
                  </Button>
                </div>
              )}
            </>
          )}
      </section>

      <CommentSection videoId={id} episodeNum={watch.epNum ?? 1} />

      <EpisodeDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        episodes={watch.episodes}
        activeNum={watch.epNum}
        watchedNum={resume?.episodeNum ?? null}
        loading={watch.episodesLoading}
        error={watch.episodesError}
        onRetry={watch.retryEpisodes}
        onSelect={selectEpisode}
        title={detail.title}
      />
      </div>
    </PageContainer>
  );
}
