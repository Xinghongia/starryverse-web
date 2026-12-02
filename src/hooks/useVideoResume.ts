import { useEffect, useState } from 'react';
import { readLocalHistory } from '../lib/history/local-history';
import type { PlayHistoryItem } from '../lib/myuko';

export interface VideoResume {
  episodeNum: number;
  positionMs: number;
  durationMs: number;
  playerCode: string;
  updatedAt: number;
  finished: boolean;
}

function fromLocal(videoId: string): VideoResume | null {
  const record = readLocalHistory().find((item) => item.videoId === videoId);
  if (!record) return null;
  return {
    episodeNum: record.episodeNum,
    positionMs: record.positionMs,
    durationMs: record.durationMs,
    playerCode: record.playerCode,
    updatedAt: record.updatedAt,
    finished:
      record.durationMs > 0 && record.positionMs >= record.durationMs * 0.98,
  };
}

function fromCloud(item: PlayHistoryItem): VideoResume {
  return {
    episodeNum: item.episodeNum,
    positionMs: item.playProgress,
    durationMs: item.totalDuration,
    playerCode: '',
    updatedAt: item.lastPlayTime,
    finished:
      item.playStatus === 3 ||
      (item.totalDuration > 0 && item.playProgress >= item.totalDuration * 0.98),
  };
}

/** 详情页「继续观看」：先读本机，登录后再用云端较新的记录覆盖。 */
export function useVideoResume(videoId: string, loggedIn: boolean) {
  const [resume, setResume] = useState<VideoResume | null>(() =>
    fromLocal(videoId),
  );

  useEffect(() => {
    let cancelled = false;
    const local = fromLocal(videoId);
    if (!loggedIn) return;
    (async () => {
      try {
        const { myukoApi } = await import('../lib/myuko/browser');
        const data = await myukoApi.playHistory(1, 100, true);
        if (cancelled) return;
        const cloud = data.items.find((item) => item.videoId === videoId);
        if (!cloud) return;
        const next = fromCloud(cloud);
        if (!local || next.updatedAt > local.updatedAt) setResume(next);
      } catch {
        // 云端失败时保留本机记录。
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [videoId, loggedIn]);

  // 播放页在另一个标签页写入进度时，详情页也能跟着更新。
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === 'anime-republic:local-history') {
        setResume(fromLocal(videoId));
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [videoId]);

  return resume;
}
