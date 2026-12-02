import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  PlaySource,
  QualityOption,
  VideoDetail,
  VideoEpisode,
} from '../../../lib/myuko';
import { pickQuality } from '../quality';

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * 播放页数据链：详情 → 剧集 → 清晰度 → 播放地址。
 * 切线路重新拉剧集，切集重新拉清晰度，切清晰度复用当前剧集。
 */
export function useWatch(videoId: string, urlPlayer?: string, urlEp?: number | null) {
  const [detail, setDetail] = useState<VideoDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(true);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [detailNonce, setDetailNonce] = useState(0);

  const [playerCode, setPlayerCode] = useState(urlPlayer ?? '');
  const [episodes, setEpisodes] = useState<VideoEpisode[]>([]);
  const [episodesLoading, setEpisodesLoading] = useState(false);
  const [episodesError, setEpisodesError] = useState<string | null>(null);
  const [episodesNonce, setEpisodesNonce] = useState(0);

  const [epNum, setEpNum] = useState<number | null>(urlEp ?? null);

  const [qualities, setQualities] = useState<QualityOption[]>([]);
  const [qualityCode, setQualityCode] = useState('');
  const [source, setSource] = useState<PlaySource | null>(null);
  const [sourceLoading, setSourceLoading] = useState(false);
  const [sourceError, setSourceError] = useState<string | null>(null);
  const [sourceNonce, setSourceNonce] = useState(0);

  const preferredQuality = useRef('');

  useEffect(() => {
    let alive = true;
    /* oxlint-disable react/set-state-in-effect */
    setDetailLoading(true);
    setDetailError(null);
    /* oxlint-enable react/set-state-in-effect */
    (async () => {
      const { myukoApi } = await import('../../../lib/myuko/browser');
      const data = await myukoApi.videoDetail(videoId);
      if (!alive) return;
      setDetail(data);
      setDetailLoading(false);
      setPlayerCode((prev) =>
        prev && data.players.some((player) => player.code === prev)
          ? prev
          : (data.players[0]?.code ?? ''),
      );
    })().catch((error: unknown) => {
      if (!alive) return;
      setDetailLoading(false);
      setDetailError(errorMessage(error));
    });
    return () => {
      alive = false;
    };
  }, [videoId, detailNonce]);

  // 同一部作品在 URL 里换线路/换集（前进后退）时同步状态。
  useEffect(() => {
    if (!urlPlayer) return;
    // oxlint-disable-next-line react/set-state-in-effect
    setPlayerCode(urlPlayer);
  }, [urlPlayer]);

  useEffect(() => {
    if (urlEp == null) return;
    // oxlint-disable-next-line react/set-state-in-effect
    setEpNum(urlEp);
  }, [urlEp]);

  useEffect(() => {
    if (!detail || !playerCode) return;
    let alive = true;
    /* oxlint-disable react/set-state-in-effect */
    setEpisodesLoading(true);
    setEpisodesError(null);
    setEpisodes([]);
    /* oxlint-enable react/set-state-in-effect */
    (async () => {
      const { myukoApi } = await import('../../../lib/myuko/browser');
      const list = await myukoApi.episodes(detail.id, playerCode);
      if (!alive) return;
      setEpisodes(list);
      setEpisodesLoading(false);
      setEpNum((prev) =>
        prev != null && list.some((episode) => episode.num === prev)
          ? prev
          : (list[0]?.num ?? null),
      );
    })().catch((error: unknown) => {
      if (!alive) return;
      setEpisodesLoading(false);
      setEpisodesError(errorMessage(error));
    });
    return () => {
      alive = false;
    };
  }, [detail, playerCode, episodesNonce]);

  const currentEpisode = episodes.find((episode) => episode.num === epNum) ?? null;

  useEffect(() => {
    if (!detail || !playerCode || !currentEpisode) return;
    let alive = true;
    /* oxlint-disable react/set-state-in-effect */
    setSourceLoading(true);
    setSourceError(null);
    setSource(null);
    /* oxlint-enable react/set-state-in-effect */
    (async () => {
      const { myukoApi } = await import('../../../lib/myuko/browser');
      const qualityList = await myukoApi.qualities(
        detail.id,
        playerCode,
        currentEpisode.num,
      );
      if (!alive) return;
      setQualities(qualityList.qualities);
      const picked = pickQuality(qualityList.qualities, preferredQuality.current);
      if (!picked) throw new Error('当前剧集没有可用清晰度');
      setQualityCode(picked.code);
      const play = await myukoApi.playSource({
        videoId: detail.id,
        playerCode,
        episodeNum: currentEpisode.num,
        quality: picked,
        exchangeToken: qualityList.exchangeToken,
      });
      if (!alive) return;
      setSource(play);
      setSourceLoading(false);
    })().catch((error: unknown) => {
      if (!alive) return;
      setSourceLoading(false);
      setSourceError(errorMessage(error));
    });
    return () => {
      alive = false;
    };
  }, [detail, playerCode, currentEpisode, sourceNonce]);

  const changeEpisode = useCallback(
    (num: number) => {
      if (num === epNum) return;
      setEpNum(num);
      setQualities([]);
      setSource(null);
      setSourceError(null);
      setSourceLoading(true);
      preferredQuality.current = '';
    },
    [epNum],
  );

  const changePlayer = useCallback(
    (code: string) => {
      if (!code || code === playerCode) return;
      setPlayerCode(code);
      setEpisodes([]);
      setQualities([]);
      setSource(null);
      setSourceError(null);
      setSourceLoading(true);
      preferredQuality.current = '';
    },
    [playerCode],
  );

  const changeQuality = useCallback(
    (quality: QualityOption) => {
      if (quality.code === qualityCode) return;
      preferredQuality.current = quality.code;
      setSourceNonce((value) => value + 1);
    },
    [qualityCode],
  );

  const episodeIndex = episodes.findIndex((episode) => episode.num === epNum);
  const prevEpisode = episodeIndex > 0 ? episodes[episodeIndex - 1] : null;
  const nextEpisode =
    episodeIndex >= 0 && episodeIndex < episodes.length - 1
      ? episodes[episodeIndex + 1]
      : null;

  return {
    detail,
    detailLoading,
    detailError,
    retryDetail: () => setDetailNonce((value) => value + 1),

    playerCode,
    changePlayer,

    episodes,
    episodesLoading,
    episodesError,
    retryEpisodes: () => setEpisodesNonce((value) => value + 1),

    epNum,
    currentEpisode,
    changeEpisode,
    prevEpisode,
    nextEpisode,

    qualities,
    qualityCode,
    changeQuality,

    source,
    sourceLoading,
    sourceError,
    retrySource: () => setSourceNonce((value) => value + 1),
  };
}
