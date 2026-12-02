import clsx from 'clsx';
import {
  ArrowLeft,
  ArrowUpDown,
  ChevronDown,
  ChevronUp,
  Heart,
  Info,
  Play,
  Star,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../../app/providers/auth-context';
import { useSiteAuth } from '../../app/providers/site-auth-context';
import { EmptyState } from '../../components/feedback/EmptyState';
import { ErrorState } from '../../components/feedback/ErrorState';
import { PageContainer } from '../../components/layout/PageContainer';
import { SectionHeader } from '../../components/layout/SectionHeader';
import { EpisodeGrid } from '../../components/media/EpisodeGrid';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { buttonClassName } from '../../components/ui/buttonStyles';
import { Chip } from '../../components/ui/Chip';
import { Skeleton } from '../../components/ui/Skeleton';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import {
  ANIME_FAVORITES_EVENT,
  ANIME_FAVORITES_KEY,
  addAnimeFavorite,
  isAnimeFavorite,
  removeAnimeFavorite,
} from '../../lib/favorites/anime-favorites';
import { formatDurationMs } from '../../lib/format/date';
import { formatPlayCount, formatScore } from '../../lib/format/number';
import { formatSchedule } from '../../lib/format/schedule';
import {
  detailLinkState,
  useDetailBack,
  useDetailOrigin,
} from '../../lib/navigation/detail-back';
import type { VideoEpisode } from '../../lib/myuko';
import { DetailSkeleton } from './components/DetailSkeleton';
import { useDetail } from './hooks/useDetail';
import { useVideoResume } from '../../hooks/useVideoResume';
import styles from './DetailPage.module.css';

const EPISODE_PREVIEW_COUNT = 60;
const EMPTY_EPISODES: VideoEpisode[] = [];

export function DetailPage() {
  const { id = '' } = useParams();
  // key 换作品时整体重置，省掉一堆同步状态的 effect。
  return <DetailView key={id} id={id} />;
}

function DetailView({ id }: { id: string }) {
  const navigate = useNavigate();
  const location = useLocation();
  const { loggedIn } = useAuth();
  const { user: siteUser, myuko } = useSiteAuth();
  const { detail, episodes, playerCode, selectPlayer } = useDetail(id);
  const resume = useVideoResume(id, loggedIn);

  const [descOpen, setDescOpen] = useState(false);
  const [episodesExpanded, setEpisodesExpanded] = useState(false);
  const [order, setOrder] = useState<'asc' | 'desc'>('asc');
  const [notice, setNotice] = useState('');
  const [failedCover, setFailedCover] = useState<string | null>(null);
  const [favoriteOverride, setFavoriteOverride] = useState<boolean | null>(null);
  const [favoriteBusy, setFavoriteBusy] = useState(false);
  const [localFavorite, setLocalFavorite] = useState(() =>
    isAnimeFavorite(id),
  );
  const seededFavoriteRef = useRef('');

  const data = detail.status === 'success' ? detail.data : null;
  useDocumentTitle(data?.title ?? '作品详情');

  useEffect(() => {
    const sync = () => setLocalFavorite(isAnimeFavorite(id));
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === ANIME_FAVORITES_KEY) sync();
    };
    sync();
    window.addEventListener(ANIME_FAVORITES_EVENT, sync);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(ANIME_FAVORITES_EVENT, sync);
      window.removeEventListener('storage', onStorage);
    };
  }, [id]);

  // 老用户的收藏只在动漫共和国里；第一次打开详情时补进本站账号云端。
  useEffect(() => {
    if (!data?.isFavorite || !siteUser) return;
    // 只在本次打开详情时补一次；否则同步刷新账号对象后，
    // 用户刚取消的收藏会被旧的上游状态重新加回来。
    if (seededFavoriteRef.current === data.id) return;
    seededFavoriteRef.current = data.id;
    if (isAnimeFavorite(data.id)) return;
    addAnimeFavorite({
      videoId: data.id,
      videoName: data.title,
      coverUrl: data.coverUrl,
      typeItemName: data.categoryName,
      updateSchedule: data.updateSchedule,
      currentEpisodes: data.currentEpisodes,
    });
  }, [
    data?.id,
    data?.isFavorite,
    data?.title,
    data?.coverUrl,
    data?.categoryName,
    data?.updateSchedule,
    data?.currentEpisodes,
    siteUser,
  ]);

  const goBack = useDetailBack('/browse');
  const playOrigin = useDetailOrigin();

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(''), 4000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const episodeList =
    episodes.status === 'success' ? episodes.data : EMPTY_EPISODES;
  const orderedEpisodes = useMemo(
    () => (order === 'asc' ? episodeList : [...episodeList].reverse()),
    [episodeList, order],
  );
  const visibleEpisodes = episodesExpanded
    ? orderedEpisodes
    : orderedEpisodes.slice(0, EPISODE_PREVIEW_COUNT);

  const watchHref = (
    episodeNum?: number,
    resumePlayer?: string,
    startMs?: number,
  ) => {
    const params = new URLSearchParams();
    const code = resumePlayer || playerCode;
    if (code) params.set('player', code);
    if (episodeNum != null) params.set('ep', String(episodeNum));
    if (startMs != null && startMs >= 1000) {
      params.set('start', String(Math.floor(startMs / 1000)));
    }
    const query = params.toString();
    return `/watch/${id}${query ? `?${query}` : ''}`;
  };

  if (!id) {
    return (
      <PageContainer>
        <ErrorState title="没找到这部作品" message="链接里缺少作品编号，回首页重新选一部吧。" />
      </PageContainer>
    );
  }

  if (detail.status === 'loading') {
    return (
      <PageContainer className={styles.page}>
        <DetailSkeleton />
      </PageContainer>
    );
  }

  if (detail.status === 'error') {
    return (
      <PageContainer className={styles.page}>
        <ErrorState message={detail.error.message} onRetry={detail.reload} />
      </PageContainer>
    );
  }

  const score = formatScore(data!.score);
  const coverFailed = failedCover === data!.coverUrl;
  const isMovie = data!.categoryName.includes('剧场') && data!.currentEpisodes <= 1;
  const descriptionLong = data!.description.length > 110;
  const episodeTotal = data!.currentEpisodes || data!.totalEpisodes;
  const posterLabel = isMovie
    ? '剧场版'
    : data!.isFinished
      ? `全 ${episodeTotal || '?'} 话`
      : `更新至 ${episodeTotal || '?'} 话`;
  const favorited =
    favoriteOverride ?? (localFavorite || Boolean(data!.isFavorite));
  const canResume = Boolean(resume && !resume.finished && resume.episodeNum > 0);
  const resumeEpisodeLabel =
    episodeList.length === 1 ? '正片' : `第 ${resume?.episodeNum ?? 1} 集`;
  const resumePlayerCode =
    resume?.playerCode &&
    data!.players.some((player) => player.code === resume.playerCode)
      ? resume.playerCode
      : '';
  const primaryHref = canResume
    ? watchHref(resume!.episodeNum, resumePlayerCode, resume!.positionMs)
    : watchHref();

  const handleFavorite = async () => {
    if (!siteUser) {
      navigate(
        `/login?redirect=${encodeURIComponent(
          `${location.pathname}${location.search}`,
        )}`,
      );
      return;
    }
    if (favoriteBusy) return;
    setFavoriteBusy(true);
    setNotice('');
    const next = !favorited;
    // 本站账号云端是主数据，先改本机（会进入同步队列）；
    // 绑定了动漫共和国才镜像官方收藏，失败不回滚账号收藏。
    if (next) {
      addAnimeFavorite({
        videoId: data!.id,
        videoName: data!.title,
        coverUrl: data!.coverUrl,
        typeItemName: data!.categoryName,
        updateSchedule: data!.updateSchedule,
        currentEpisodes: data!.currentEpisodes,
      });
    } else {
      removeAnimeFavorite(data!.id);
    }
    setFavoriteOverride(next);
    if (myuko.status !== 'linked') {
      setNotice(next ? '已加入收藏，换设备登录也能同步。' : '已取消收藏。');
      setFavoriteBusy(false);
      return;
    }
    try {
      const { myukoApi } = await import('../../lib/myuko/browser');
      if (next) await myukoApi.favoriteCreate(data!.id);
      else await myukoApi.favoriteDeleteByVideo(data!.id);
      setNotice(
        next
          ? '已加入收藏，换设备登录也能同步。'
          : '已取消收藏。',
      );
    } catch {
      setNotice(
        next
          ? '已加入账号收藏；动漫共和国镜像稍后同步。'
          : '已从账号收藏移除；动漫共和国镜像稍后同步。',
      );
    } finally {
      setFavoriteBusy(false);
    }
  };

  return (
    <PageContainer className={styles.page}>
      <nav className={styles.crumbs} aria-label="面包屑">
        <button type="button" onClick={goBack}>
          <ArrowLeft size={14} />
          返回上一页
        </button>
        <span className={styles.crumbDivider}>/</span>
        <span>{data!.categoryName || '作品档案'}</span>
      </nav>

      <section className={styles.hero}>
        <div className={styles.posterColumn}>
          <div className={clsx(styles.poster, 'corner-ticks')}>
            {coverFailed || !data!.coverUrl ? (
              <div className={clsx(styles.fallback, 'pattern-halftone')}>
                <span>{data!.title.slice(0, 1)}</span>
              </div>
            ) : (
              <img
                src={data!.coverUrl}
                alt={data!.title}
                referrerPolicy="no-referrer"
                onError={() => setFailedCover(data!.coverUrl)}
              />
            )}
            {score && (
              <span className={styles.scoreSticker}>
                <Star size={11} fill="currentColor" />
                {score}
              </span>
            )}
          </div>
          <div className={styles.posterMeta}>
            <span>{posterLabel}</span>
            <span>{formatSchedule(data!.updateSchedule)}</span>
          </div>
        </div>

        <div className={styles.info}>
          <div className={styles.headline}>
            <span className={styles.kicker}>
              DETAIL / {data!.categoryName || '作品档案'}
            </span>
            <h1 className={styles.title}>{data!.title}</h1>
            {data!.subTitle && <p className={styles.subTitle}>{data!.subTitle}</p>}

            <div className={styles.badges}>
              {data!.categoryName && <Badge>{data!.categoryName}</Badge>}
              {data!.area && <Badge>{data!.area}</Badge>}
              {data!.year > 0 && <Badge>{data!.year}</Badge>}
              <Badge tone={data!.isFinished ? 'ink' : 'accent'}>
                {data!.isFinished ? '已完结' : '连载中'}
              </Badge>
              <Badge tone="gold" className={styles.scheduleBadge}>
                {formatSchedule(data!.updateSchedule)}
              </Badge>
            </div>
          </div>

          <dl className={styles.stats}>
            <div className={styles.stat}>
              <dt>评分</dt>
              <dd className={styles.scoreValue}>
                {score || '—'}
                <span>{score ? ' / 10' : '暂无评分'}</span>
              </dd>
            </div>
            <div className={styles.stat}>
              <dt>评分人数</dt>
              <dd>{formatPlayCount(data!.scoreCount) || '—'}</dd>
            </div>
            <div className={styles.stat}>
              <dt>播放</dt>
              <dd>{formatPlayCount(data!.playCount) || '—'}</dd>
            </div>
            <div className={styles.stat}>
              <dt>追番</dt>
              <dd>{formatPlayCount(data!.collectCount) || '—'}</dd>
            </div>
          </dl>

          {data!.director && (
            <p className={styles.credit}>导演：{data!.director}</p>
          )}

          <div className={styles.actions}>
            <Link
              to={primaryHref}
              state={detailLinkState(playOrigin)}
              className={buttonClassName('primary', 'lg', styles.watch)}
            >
              <Play size={17} fill="currentColor" />
              {canResume ? '继续观看' : '立即观看'}
            </Link>
            <Button
              variant="secondary"
              size="lg"
              className={clsx(favorited && styles.favoriteActive)}
              icon={<Heart size={16} fill={favorited ? 'currentColor' : 'none'} />}
              disabled={favoriteBusy}
              onClick={() => void handleFavorite()}
            >
              {favoriteBusy ? '处理中…' : favorited ? '已收藏' : '收藏'}
            </Button>
          </div>
          {canResume && resume && (
            <p className={styles.resumeHint}>
              上次看到 {resumeEpisodeLabel} · {formatDurationMs(resume.positionMs)}
              {resume.durationMs > 0 &&
                ` / ${formatDurationMs(resume.durationMs)}`}
            </p>
          )}
          {notice && (
            <p className={styles.notice}>
              <Info size={14} />
              {notice}
            </p>
          )}

          {data!.tags.length > 0 && (
            <div className={styles.tags}>
              {data!.tags.map((tag) => (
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
      </section>

      {data!.description && (
        <section className={styles.synopsis}>
          <h2 className={styles.synopsisTitle}>剧情简介</h2>
          <p
            className={clsx(
              styles.description,
              descriptionLong && !descOpen && styles.clamped,
            )}
          >
            {data!.description}
          </p>
          {descriptionLong && (
            <button
              type="button"
              className={styles.more}
              onClick={() => setDescOpen((value) => !value)}
            >
              {descOpen ? (
                <>
                  收起 <ChevronUp size={14} />
                </>
              ) : (
                <>
                  展开全部 <ChevronDown size={14} />
                </>
              )}
            </button>
          )}
        </section>
      )}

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
              onClick={() => setOrder((value) => (value === 'asc' ? 'desc' : 'asc'))}
            >
              {order === 'asc' ? '正序' : '倒序'}
            </Button>
          }
        />

        <div className={styles.lineRow}>
          <span className={styles.lineLabel}>放映线路</span>
          <div className={styles.lines}>
            {data!.players.length > 0 ? (
              data!.players.map((player) => (
                <Chip
                  key={player.code}
                  active={player.code === playerCode}
                  onClick={() => selectPlayer(player.code)}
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

        {episodes.status === 'loading' && (
          <div className={styles.episodeSkeleton}>
            {Array.from({ length: 12 }, (_, index) => (
              <Skeleton key={index} className={styles.episodeSkeletonCell} />
            ))}
          </div>
        )}

        {episodes.status === 'error' && (
          <ErrorState
            title="剧集没加载出来"
            message={episodes.error.message}
            onRetry={episodes.reload}
          />
        )}

        {episodes.status === 'success' && episodeList.length === 0 && (
          <EmptyState
            title="这条线路还没有剧集"
            description="换一条放映线路试试。"
          />
        )}

        {episodes.status === 'success' && episodeList.length > 0 && (
          <>
            <EpisodeGrid
              episodes={visibleEpisodes}
              watchedNum={resume?.episodeNum ?? null}
              onSelect={(episode) =>
                navigate(watchHref(episode.num), {
                  state: detailLinkState(playOrigin),
                })
              }
            />
            {orderedEpisodes.length > EPISODE_PREVIEW_COUNT && (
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
    </PageContainer>
  );
}
