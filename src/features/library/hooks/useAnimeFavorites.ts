import { useCallback, useEffect, useState } from 'react';
import { useSiteAuth } from '../../../app/providers/site-auth-context';
import {
  ANIME_FAVORITES_EVENT,
  ANIME_FAVORITES_KEY,
  markFavoritesMigrated,
  readAnimeFavorites,
  readFavoritesMigrated,
  removeAnimeFavorite,
  replaceAnimeFavorites,
  type AnimeFavorite,
} from '../../../lib/favorites/anime-favorites';

interface FavoritesState {
  status: 'loading' | 'success' | 'error';
  items: AnimeFavorite[];
  error: Error | null;
}

/**
 * 动漫收藏以本站账号云端为准；绑定动漫共和国后第一次使用时把官方收藏
 * 导入一次，之后只从本机同步队列读写。
 */
export function useAnimeFavorites(enabled: boolean) {
  const { user, myuko } = useSiteAuth();
  const [state, setState] = useState<FavoritesState>(() => {
    const local = readAnimeFavorites();
    return {
      status: local.length ? 'success' : 'loading',
      items: local,
      error: null,
    };
  });
  const [nonce, setNonce] = useState(0);

  const refresh = useCallback(() => {
    const local = readAnimeFavorites();
    setState((current) => ({
      ...current,
      status: current.status === 'loading' ? 'loading' : 'success',
      items: local,
    }));
  }, []);

  useEffect(() => {
    const sync = () => refresh();
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === ANIME_FAVORITES_KEY) sync();
    };
    window.addEventListener(ANIME_FAVORITES_EVENT, sync);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(ANIME_FAVORITES_EVENT, sync);
      window.removeEventListener('storage', onStorage);
    };
  }, [refresh]);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    const local = readAnimeFavorites();
    // 本机已有收藏时先显示，导入在后台做；本机为空时显示加载态。
    /* oxlint-disable react/set-state-in-effect */
    setState({
      status: local.length ? 'success' : 'loading',
      items: local,
      error: null,
    });
    /* oxlint-enable react/set-state-in-effect */

    const migrate = async () => {
      if (!user || myuko.status !== 'linked' || readFavoritesMigrated(user.id)) return;
      const { myukoApi } = await import('../../../lib/myuko/browser');
      const all: {
        targetId: string;
        videoName: string;
        coverUrl: string;
        createdAt: number;
        typeItemName?: string;
        updateSchedule?: string;
        currentEpisodes?: number;
        episodeNum?: string;
        watchProgress?: string;
      }[] = [];
      let page = 1;
      let pages = 1;
      do {
        const data = await myukoApi.favoriteList(page, 50);
        all.push(...data.items);
        pages = data.pages;
        page += 1;
      } while (page <= pages && page <= 10 && all.length < 500);

      const current = readAnimeFavorites();
      const seen = new Set(current.map((item) => item.videoId));
      const merged: AnimeFavorite[] = [...current];
      for (const item of all) {
        if (!item.targetId || seen.has(item.targetId)) continue;
        seen.add(item.targetId);
        merged.push({
          videoId: item.targetId,
          videoName: item.videoName,
          coverUrl: item.coverUrl,
          createdAt: item.createdAt || Date.now(),
          updatedAt: Date.now(),
          typeItemName: item.typeItemName,
          updateSchedule: item.updateSchedule,
          currentEpisodes: item.currentEpisodes,
          episodeNum: item.episodeNum,
          watchProgress: item.watchProgress,
        });
      }
      replaceAnimeFavorites(merged);
      markFavoritesMigrated(user.id);
    };

    void migrate()
      .catch(() => {
        // 动漫共和国暂时不可用；本机/云端收藏仍可正常显示，下次再导入。
      })
      .finally(() => {
        if (cancelled) return;
        setState({
          status: 'success',
          items: readAnimeFavorites(),
          error: null,
        });
      });

    return () => {
      cancelled = true;
    };
  }, [enabled, user, myuko.status, nonce]);

  const remove = useCallback(async (videoId: string, syncOfficial = false) => {
    removeAnimeFavorite(videoId);
    if (!syncOfficial) return;
    try {
      const { myukoApi } = await import('../../../lib/myuko/browser');
      await myukoApi.favoriteDeleteByVideo(videoId);
    } catch {
      // 镜像失败不回滚账号云端收藏。
    }
  }, []);

  return {
    ...state,
    remove,
    reload: () => setNonce((value) => value + 1),
  };
}
