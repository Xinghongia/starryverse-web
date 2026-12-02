import clsx from 'clsx';
import {
  ArrowLeft,
  ArrowUpDown,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Drama as DramaIcon,
  Heart,
  Info,
  Play,
  Smartphone,
  Star,
  Tv,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { EmptyState } from '../../components/feedback/EmptyState';
import { ErrorState } from '../../components/feedback/ErrorState';
import { PageContainer } from '../../components/layout/PageContainer';
import { SectionHeader } from '../../components/layout/SectionHeader';
import { EpisodeGrid } from '../../components/media/EpisodeGrid';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { buttonClassName } from '../../components/ui/buttonStyles';
import {
  getDramaDetail,
  getDramaRelated,
  warmDramaStream,
} from '../../lib/fanqie/api';
import type {
  FanqieDramaCard,
  FanqieDramaDetail,
} from '../../lib/fanqie/types';
import {
  addDramaFavorite,
  DRAMA_FAVORITES_EVENT,
  isDramaFavorite,
  removeDramaFavorite,
} from '../../lib/drama/favorites';
import {
  DRAMA_HISTORY_EVENT,
  readDramaHistory,
  type DramaHistoryRecord,
} from '../../lib/drama/history';
import { formatPlayCount, formatScore } from '../../lib/format/number';
import {
  detailLinkState,
  useDetailBack,
  useDetailOrigin,
} from '../../lib/navigation/detail-back';
import type { VideoEpisode } from '../../lib/myuko';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { DetailSkeleton } from '../detail/components/DetailSkeleton';
import animeStyles from '../detail/DetailPage.module.css';
import { BookReviews } from '../novel/components/BookReviews';
import { DramaGrid } from './DramaGrid';
import {
  preferredDramaFormat,
  readDramaQuality,
} from './player/useDramaPlayer';
import styles from './DramaDetailPage.module.css';

const EPISODE_PREVIEW_COUNT = 60;

function statusLabel(status: number, episodeCount: number): string {
  if (status === 1) return `已完结 · 共 ${episodeCount} 集`;
  if (status === 0) return `更新中 · 已更新 ${episodeCount} 集`;
  if (status === 3) return `今日更新 · 共 ${episodeCount} 集`;
  if (status === 4) return `暂停更新 · 共 ${episodeCount} 集`;
  return episodeCount > 0 ? `共 ${episodeCount} 集` : '';
}

function statusBadge(status: number): string {
  if (status === 1) return '已完结';
  if (status === 0 || status === 3) return '更新中';
  if (status === 4) return '暂停更新';
  return '短剧';
}

function CastAvatar({ name, avatar }: { name: string; avatar: string }) {
  const [failed, setFailed] = useState(false);
  // 服务端已把 HEIC 头像换成 JPEG；只有加载失败时才用面具占位。
  if (!avatar || failed) {
    return (
      <span
        className={styles.castFallback}
        aria-label={`${name || '演职员'}暂无头像`}
      >
        <DramaIcon size={22} />
      </span>
    );
  }
  return (
    <img
      src={avatar}
      alt={name}
      loading="lazy"
      onError={() => setFailed(true)}
    />
  );
}

export function DramaDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const [detail, setDetail] = useState<FanqieDramaDetail | null>(null);
  const [related, setRelated] = useState<FanqieDramaCard[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>(
    'loading',
  );
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const [favorite, setFavorite] = useState(() => isDramaFavorite(id));
  const [history, setHistory] = useState<DramaHistoryRecord | null>(() =>
    readDramaHistory().find((item) => item.seriesId === id) ?? null,
  );
  const [descOpen, setDescOpen] = useState(false);
  const [episodesExpanded, setEpisodesExpanded] = useState(false);
  const [order, setOrder] = useState<'asc' | 'desc'>('asc');
  const [coverFailed, setCoverFailed] = useState(false);
  const [notice, setNotice] = useState('');

  useDocumentTitle(detail?.title || '短剧详情');

  const goBack = useDetailBack('/browse?type=drama');
  const playOrigin = useDetailOrigin();

  useEffect(() => {
    const controller = new AbortController();
    // oxlint-disable-next-line react/set-state-in-effect
    setStatus('loading');
    // oxlint-disable-next-line react/set-state-in-effect
    setCoverFailed(false);
    setError('');
    getDramaDetail(id, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setDetail(result);
        setStatus('ready');
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setError(
          reason instanceof Error ? reason.message : '短剧详情加载失败',
        );
        setStatus('error');
      });
    getDramaRelated(id, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setRelated(result.items);
      })
      .catch(() => {
        // 相关推荐失败不影响详情。
      });
    return () => controller.abort();
  }, [id, reload]);

  useEffect(() => {
    const refreshFavorite = () => setFavorite(isDramaFavorite(id));
    const refreshHistory = () =>
      setHistory(
        readDramaHistory().find((item) => item.seriesId === id) ?? null,
      );
    window.addEventListener(DRAMA_FAVORITES_EVENT, refreshFavorite);
    window.addEventListener(DRAMA_HISTORY_EVENT, refreshHistory);
    window.addEventListener('storage', refreshFavorite);
    window.addEventListener('storage', refreshHistory);
    return () => {
      window.removeEventListener(DRAMA_FAVORITES_EVENT, refreshFavorite);
      window.removeEventListener(DRAMA_HISTORY_EVENT, refreshHistory);
      window.removeEventListener('storage', refreshFavorite);
      window.removeEventListener('storage', refreshHistory);
    };
  }, [id]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(''), 3600);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const resumeEpisode = useMemo(() => {
    if (!detail) return 1;
    if (history) {
      const next = Math.min(
        detail.episodes.length || detail.episodeCount || 1,
        history.episodeIndex + 1,
      );
      if (next > 0) return next;
    }
    return 1;
  }, [detail, history]);

  // 详情一出来就预热「继续看/立即观看」那一集，点播放时通常已经转好。
  useEffect(() => {
    if (!detail) return;
    const episode = detail.episodes[resumeEpisode - 1];
    if (!episode?.vid) return;
    warmDramaStream(
      episode.vid,
      readDramaQuality(),
      preferredDramaFormat(),
    );
  }, [detail, resumeEpisode]);

  const orderedEpisodes = useMemo(() => {
    const entries =
      detail?.episodes.map((episode, index) => ({ episode, index })) ?? [];
    return order === 'asc' ? entries : [...entries].reverse();
  }, [detail, order]);

  const visibleEpisodes = episodesExpanded
    ? orderedEpisodes
    : orderedEpisodes.slice(0, EPISODE_PREVIEW_COUNT);

  const episodeCards: VideoEpisode[] = visibleEpisodes.map(
    ({ episode, index }) => ({
      num: index + 1,
      // 上游把整段简介塞进了每集 title，不能直接当集名；统一用序号。
      displayName: `第 ${index + 1} 集`,
      code: episode.vid,
      isVip: false,
    }),
  );

  const toggleFavorite = useCallback(() => {
    if (!detail) return;
    if (isDramaFavorite(detail.seriesId)) {
      removeDramaFavorite(detail.seriesId);
      setFavorite(false);
      setNotice('已取消收藏');
    } else {
      addDramaFavorite({
        seriesId: detail.seriesId,
        kind: detail.kind,
        title: detail.title,
        cover: detail.cover,
        episodeCount: detail.episodeCount,
      });
      setFavorite(true);
      setNotice('已收藏，登录后会同步到账号云端');
    }
  }, [detail]);

  if (status === 'loading') {
    return (
      <PageContainer className={animeStyles.page}>
        <DetailSkeleton />
      </PageContainer>
    );
  }

  if (status === 'error' || !detail) {
    return (
      <PageContainer className={animeStyles.page}>
        <ErrorState
          title="短剧详情暂时打不开"
          message={error || '这部剧可能已经下架了'}
          onRetry={() => setReload((value) => value + 1)}
        />
      </PageContainer>
    );
  }

  const kindLabel = detail.kind === 'manju' ? '漫剧' : '短剧';
  // 服务端已经把 HEIC 详情封面换成第一集封面；这里再兜一层。
  const displayCover = detail.cover || detail.episodes[0]?.cover || '';
  const score = formatScore(Number(detail.score));
  const intro = detail.intro || '暂无简介';
  const descriptionLong = intro.length > 160;
  const watchedIndex = history?.episodeIndex ?? -1;
  const episodeTotal = detail.episodes.length || detail.episodeCount;
  const playHref = `/drama/${encodeURIComponent(detail.seriesId)}/play/${resumeEpisode}?autoplay=1`;

  return (
    <PageContainer className={animeStyles.page}>
      <nav className={animeStyles.crumbs} aria-label="面包屑">
        <button type="button" onClick={goBack}>
          <ArrowLeft size={14} />
          返回上一页
        </button>
        <span className={animeStyles.crumbDivider}>/</span>
        <span>{kindLabel}档案</span>
      </nav>

      <section className={animeStyles.hero}>
        <div className={animeStyles.posterColumn}>
          <div className={clsx(animeStyles.poster, 'corner-ticks')}>
            {displayCover && !coverFailed ? (
              <img
                src={displayCover}
                alt={detail.title}
                onError={() => setCoverFailed(true)}
              />
            ) : (
              <div className={clsx(animeStyles.fallback, 'pattern-halftone')}>
                <span>{detail.title.slice(0, 1)}</span>
              </div>
            )}
            {score && (
              <span className={animeStyles.scoreSticker}>
                <Star size={11} fill="currentColor" />
                {score}
              </span>
            )}
            <span className={styles.kindSticker} data-kind={detail.kind}>
              {kindLabel}
            </span>
          </div>
          <div className={animeStyles.posterMeta}>
            <span>{statusLabel(detail.status, episodeTotal)}</span>
            <span>{detail.categories[0] || kindLabel}</span>
          </div>
        </div>

        <div className={animeStyles.info}>
          <div className={animeStyles.headline}>
            <span className={animeStyles.kicker}>
              DETAIL / {kindLabel}档案
            </span>
            <h1 className={animeStyles.title}>{detail.title}</h1>
            <div className={animeStyles.badges}>
              <Badge>{kindLabel}</Badge>
              {detail.categories.slice(0, 3).map((category) => (
                <Badge key={category}>{category}</Badge>
              ))}
              <Badge tone={detail.status === 1 ? 'ink' : 'accent'}>
                {statusBadge(detail.status)}
              </Badge>
            </div>
          </div>

          <dl className={animeStyles.stats}>
            <div className={animeStyles.stat}>
              <dt>评分</dt>
              <dd className={animeStyles.scoreValue}>
                {score || '—'}
                <span>{score ? ' / 10' : '暂无评分'}</span>
              </dd>
            </div>
            <div className={animeStyles.stat}>
              <dt>播放</dt>
              <dd>{formatPlayCount(detail.playCount) || '—'}</dd>
            </div>
            <div className={animeStyles.stat}>
              <dt>追剧</dt>
              <dd>{formatPlayCount(detail.followerCount) || '—'}</dd>
            </div>
            <div className={animeStyles.stat}>
              <dt>集数</dt>
              <dd>{episodeTotal > 0 ? `${episodeTotal} 集` : '—'}</dd>
            </div>
          </dl>

          <div className={animeStyles.actions}>
            <button
              type="button"
              className={buttonClassName(
                'primary',
                'lg',
                animeStyles.watch,
              )}
              onClick={() =>
                navigate(playHref, { state: detailLinkState(playOrigin) })
              }
            >
              <Play size={17} fill="currentColor" />
              {history ? `继续看第 ${resumeEpisode} 集` : '立即观看'}
            </button>
            <Button
              variant="secondary"
              size="lg"
              className={clsx(favorite && animeStyles.favoriteActive)}
              icon={
                <Heart size={16} fill={favorite ? 'currentColor' : 'none'} />
              }
              onClick={toggleFavorite}
            >
              {favorite ? '已收藏' : '收藏'}
            </Button>
            {detail.vertical !== true ? (
              <Button
                variant="secondary"
                size="lg"
                icon={<Tv size={16} />}
                onClick={() =>
                  navigate(
                    `/drama/${encodeURIComponent(detail.seriesId)}/play/${resumeEpisode}?landscape=1&autoplay=1`,
                    { state: detailLinkState(playOrigin) },
                  )
                }
              >
                横屏观看
              </Button>
            ) : (
              <Link
                to="/drama/feed"
                className={buttonClassName(
                  'secondary',
                  'lg',
                  styles.feedButton,
                )}
              >
                <Smartphone size={16} />
                竖屏刷剧
              </Link>
            )}
          </div>

          {history && (
            <p className={animeStyles.resumeHint}>
              上次看到第 {history.episodeIndex + 1} 集 ·{' '}
              {Math.round(history.position)} 秒
              {history.duration > 0
                ? ` / ${Math.round(history.duration)} 秒`
                : ''}
            </p>
          )}

          {notice && (
            <p className={animeStyles.notice}>
              <Info size={14} />
              {notice}
            </p>
          )}

          {detail.categories.length > 0 && (
            <div className={animeStyles.tags}>
              {detail.categories.map((category) => (
                <Link
                  key={category}
                  to={`/browse?type=drama&dcat=${encodeURIComponent(category)}`}
                  className={animeStyles.tag}
                >
                  #{category}
                </Link>
              ))}
            </div>
          )}
        </div>
      </section>

      <section className={animeStyles.synopsis}>
        <h2 className={animeStyles.synopsisTitle}>剧情简介</h2>
        <p
          className={clsx(
            animeStyles.description,
            descriptionLong && !descOpen && animeStyles.clamped,
          )}
        >
          {intro}
        </p>
        {descriptionLong && (
          <button
            type="button"
            className={animeStyles.more}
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

      <BookReviews bookId={detail.seriesId} variant="drama" />

      <section className={animeStyles.episodeSection}>
        <SectionHeader
          index="01"
          title="选集票根"
          eyebrow="EPISODES"
          action={
            <Button
              variant="secondary"
              size="sm"
              icon={<ArrowUpDown size={13} />}
              onClick={() =>
                setOrder((value) => (value === 'asc' ? 'desc' : 'asc'))
              }
            >
              {order === 'asc' ? '正序' : '倒序'}
            </Button>
          }
        />

        {detail.episodes.length === 0 ? (
          <EmptyState
            title="选集还没出来"
            description="稍后刷新试试，或者先播放第一集。"
          />
        ) : (
          <>
            <EpisodeGrid
              episodes={episodeCards}
              watchedNum={watchedIndex >= 0 ? watchedIndex + 1 : null}
              onSelect={(episode) =>
                navigate(
                  `/drama/${encodeURIComponent(detail.seriesId)}/play/${episode.num}?autoplay=1`,
                  { state: detailLinkState(playOrigin) },
                )
              }
            />
            {orderedEpisodes.length > EPISODE_PREVIEW_COUNT && (
              <div className={animeStyles.episodeMore}>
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

      {detail.cast.length > 0 && (
        <section className={styles.section}>
          <SectionHeader index="02" title="演职员" eyebrow="CAST" />
          <div className={styles.castRow}>
            {detail.cast.map((member) => (
              <div
                key={`${member.id}-${member.actor}`}
                className={styles.cast}
              >
                <div className={styles.castAvatar}>
                  <CastAvatar name={member.actor} avatar={member.avatar} />
                </div>
                <strong>{member.actor || '未知'}</strong>
                <span>{member.role ? `饰 ${member.role}` : '演员'}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      {detail.originalBook && (
        <section className={styles.section}>
          <SectionHeader
            index="03"
            title="原著小说"
            eyebrow="ORIGINAL NOVEL"
          />
          <Link
            to={`/novel/${encodeURIComponent(detail.originalBook.id)}`}
            className={styles.bookCard}
          >
            {detail.originalBook.cover ? (
              <img src={detail.originalBook.cover} alt="" loading="lazy" />
            ) : (
              <span className={styles.bookFallback}>
                <BookOpen size={20} />
              </span>
            )}
            <div className={styles.bookInfo}>
              <strong>{detail.originalBook.title}</strong>
              <span>
                {detail.originalBook.status === '0' ? '已完结' : '连载中'}
                {detail.originalBook.wordCount > 0
                  ? ` · ${formatPlayCount(detail.originalBook.wordCount)}字`
                  : ''}
              </span>
            </div>
          </Link>
        </section>
      )}

      {related.length > 0 && (
        <section className={styles.section}>
          <SectionHeader
            index="04"
            title="相关推荐"
            eyebrow="MORE LIKE THIS"
          />
          <DramaGrid items={related} />
        </section>
      )}
    </PageContainer>
  );
}
