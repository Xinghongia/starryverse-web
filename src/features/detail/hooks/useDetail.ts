import { useCallback, useState } from 'react';
import { useAsyncData } from '../../../hooks/useAsyncData';
import type { VideoDetail, VideoEpisode } from '../../../lib/myuko';

/**
 * 详情页数据：先取作品详情，再按当前线路取剧集。
 * 线路切换只重新请求剧集，不动详情。
 */
export function useDetail(videoId: string) {
  const loadDetail = useCallback(async () => {
    const { myukoApi } = await import('../../../lib/myuko/browser');
    return myukoApi.videoDetail(videoId);
  }, [videoId]);

  const detail = useAsyncData<VideoDetail>(loadDetail, videoId);

  const [pickedPlayer, setPickedPlayer] = useState<string | null>(null);
  const data = detail.status === 'success' ? detail.data : null;
  const playerCode =
    pickedPlayer && data?.players.some((player) => player.code === pickedPlayer)
      ? pickedPlayer
      : (data?.players[0]?.code ?? '');

  const loadEpisodes = useCallback(async () => {
    if (!playerCode) return [] as VideoEpisode[];
    const { myukoApi } = await import('../../../lib/myuko/browser');
    return myukoApi.episodes(videoId, playerCode);
  }, [videoId, playerCode]);

  const episodes = useAsyncData<VideoEpisode[]>(
    loadEpisodes,
    `${videoId}:${playerCode}`,
  );

  return {
    detail,
    episodes,
    playerCode,
    selectPlayer: setPickedPlayer,
  };
}
