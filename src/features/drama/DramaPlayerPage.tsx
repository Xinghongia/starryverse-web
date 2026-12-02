import { ArrowLeft } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ErrorState } from '../../components/feedback/ErrorState';
import { Skeleton } from '../../components/ui/Skeleton';
import { getDramaDetail } from '../../lib/fanqie/api';
import type { FanqieDramaDetail } from '../../lib/fanqie/types';
import {
  playbackDetailState,
  usePlaybackOrigin,
} from '../../lib/navigation/detail-back';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { DramaPlayerChrome } from './player/DramaPlayerChrome';
import { useDramaPlayer } from './player/useDramaPlayer';
import styles from './DramaPlayerPage.module.css';

function clampEpisode(value: number, total: number): number {
  if (!Number.isFinite(value) || value < 1) return 1;
  if (total > 0) return Math.min(total, Math.trunc(value));
  return Math.trunc(value);
}

function PlayerSkeleton() {
  return (
    <div className={styles.loadingPage}>
      <Link to="/browse?type=drama" className={styles.loadingBack}>
        <ArrowLeft size={16} />
        返回片库
      </Link>
      <Skeleton className={styles.loadingStage} />
      <span>正在布置放映厅…</span>
    </div>
  );
}

function PlayerView({
  detail,
  episodeIndex,
  autoplay,
  initialLandscape,
  onEpisodeChange,
  onBack,
  onOpenDetail,
}: {
  detail: FanqieDramaDetail;
  episodeIndex: number;
  autoplay: boolean;
  initialLandscape: boolean;
  onEpisodeChange: (index: number, autoplay: boolean) => void;
  onBack: () => void;
  onOpenDetail: () => void;
}) {
  const player = useDramaPlayer({
    seriesId: detail.seriesId,
    detail,
    episodeIndex,
    autoplayOnMount: autoplay,
    initialLandscape,
    bodyScrollLock: true,
    onEpisodeChange,
  });

  useDocumentTitle(
    detail.title ? `${detail.title} · 第${episodeIndex + 1}集` : '短剧播放',
  );

  return (
    <DramaPlayerChrome
      player={player}
      title={detail.title}
      poster={detail.cover}
      backdrop={detail.cover}
      vertical={detail.vertical === true}
      onBack={onBack}
      onTitleClick={onOpenDetail}
    />
  );
}

export function DramaPlayerPage() {
  const { id = '', ep = '1' } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const detailOrigin = usePlaybackOrigin();
  const [detail, setDetail] = useState<FanqieDramaDetail | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>(
    'loading',
  );
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const [episodeIndex, setEpisodeIndex] = useState(() =>
    Math.max(0, clampEpisode(Number.parseInt(ep, 10), 0) - 1),
  );

  useDocumentTitle('短剧播放');

  useEffect(() => {
    const controller = new AbortController();
    // oxlint-disable-next-line react/set-state-in-effect
    setStatus('loading');
    setError('');
    getDramaDetail(id, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setDetail(result);
        setStatus('ready');
        const total = result.episodes.length || result.episodeCount;
        setEpisodeIndex((current) =>
          Math.max(0, Math.min(current, Math.max(0, total - 1))),
        );
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setError(reason instanceof Error ? reason.message : '短剧加载失败');
        setStatus('error');
      });
    return () => controller.abort();
  }, [id, reload]);

  useEffect(() => {
    const next = Math.max(0, clampEpisode(Number.parseInt(ep, 10), 0) - 1);
    // oxlint-disable-next-line react/set-state-in-effect
    setEpisodeIndex((current) => (current === next ? current : next));
  }, [ep]);

  const changeEpisode = useCallback(
    (next: number, autoplay: boolean) => {
      const paramsNext = new URLSearchParams({
        autoplay: autoplay ? '1' : '0',
      });
      if (params.get('landscape') === '1') paramsNext.set('landscape', '1');
      navigate(
        `/drama/${encodeURIComponent(id)}/play/${next + 1}?${paramsNext.toString()}`,
        { replace: true },
      );
    },
    [id, navigate, params],
  );

  if (status === 'loading') return <PlayerSkeleton />;

  if (status === 'error' || !detail) {
    return (
      <div className={styles.errorPage}>
        <Link to="/browse?type=drama" className={styles.errorBack}>
          <ArrowLeft size={16} />
          返回片库
        </Link>
        <ErrorState
          title="播放页暂时打不开"
          message={error || '这部剧可能已经下架了'}
          onRetry={() => setReload((value) => value + 1)}
        />
      </div>
    );
  }

  return (
    <PlayerView
      key={detail.seriesId}
      detail={detail}
      episodeIndex={episodeIndex}
      autoplay={params.get('autoplay') === '1'}
      initialLandscape={params.get('landscape') === '1'}
      onEpisodeChange={changeEpisode}
      onBack={() => {
        const index = (window.history.state as { idx?: number } | null)?.idx ?? 0;
        if (index > 0) navigate(-1);
        else
          navigate(`/drama/${encodeURIComponent(detail.seriesId)}`, {
            state: playbackDetailState(detailOrigin),
          });
      }}
      onOpenDetail={() =>
        navigate(`/drama/${encodeURIComponent(detail.seriesId)}`, {
          state: playbackDetailState(detailOrigin),
        })
      }
    />
  );
}
