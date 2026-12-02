import { useCallback, useEffect, useRef, useState } from 'react';
import type { DanmakuItem, DanmakuMode } from '../../../lib/myuko';
import type { DanmakuSettings } from '../danmaku/settings';

const CACHE_LIMIT = 3;

interface Feed {
  items: DanmakuItem[];
  total: number;
}

interface DanmakuState {
  items: DanmakuItem[];
  total: number;
  loading: boolean;
  error: string | null;
}

const INITIAL: DanmakuState = {
  items: [],
  total: 0,
  loading: false,
  error: null,
};

export interface DanmakuSendInput {
  content: string;
  timeMs: number;
  mode: DanmakuMode;
  color: string;
}

export interface DanmakuModel {
  items: DanmakuItem[];
  total: number;
  loading: boolean;
  error: string | null;
  clearEpoch: number;
  send: (input: DanmakuSendInput) => Promise<DanmakuItem>;
  clearScreen: () => void;
  reload: () => void;
}

export interface DanmakuPlayerModel extends DanmakuModel {
  settings: DanmakuSettings;
  updateSettings: (patch: Partial<DanmakuSettings>) => void;
  resetSettings: () => void;
}

/**
 * 整集弹幕：按「视频 + 线路 + 集」缓存最近 3 集；切清晰度不重载。
 * 加载失败只影响弹幕层，不阻塞播放。
 */
export function useDanmaku(
  videoId: string,
  playerName: string,
  episodeNum: number | null,
): DanmakuModel {
  const [state, setState] = useState<DanmakuState>(INITIAL);
  const [clearEpoch, setClearEpoch] = useState(0);
  const [nonce, setNonce] = useState(0);
  const cacheRef = useRef<Map<string, Feed>>(new Map());
  const requestRef = useRef(0);
  const key =
    videoId && playerName && episodeNum != null
      ? `${videoId}|${playerName}|${episodeNum}`
      : '';
  const keyRef = useRef(key);

  useEffect(() => {
    keyRef.current = key;
  }, [key]);

  useEffect(() => {
    if (!key || episodeNum == null) {
      requestRef.current += 1;
      // oxlint-disable-next-line react/set-state-in-effect
      setState(INITIAL);
      return;
    }
    const request = ++requestRef.current;
    const cached = cacheRef.current.get(key);
    if (cached) {
      // 命中缓存时挪到队尾，保持最近使用的 3 集。
      cacheRef.current.delete(key);
      cacheRef.current.set(key, cached);
      // oxlint-disable-next-line react/set-state-in-effect
      setState({
        items: cached.items,
        total: cached.total,
        loading: false,
        error: null,
      });
      return;
    }

    // oxlint-disable-next-line react/set-state-in-effect
    setState({ items: [], total: 0, loading: true, error: null });
    (async () => {
      const { myukoApi } = await import('../../../lib/myuko/browser');
      const feed = await myukoApi.danmakuList({
        videoId,
        playerName,
        episodeNum,
      });
      if (requestRef.current !== request) return;
      const entry: Feed = { items: feed.items, total: feed.total };
      cacheRef.current.set(key, entry);
      while (cacheRef.current.size > CACHE_LIMIT) {
        const oldest = cacheRef.current.keys().next().value;
        if (oldest === undefined) break;
        cacheRef.current.delete(oldest);
      }
      setState({
        items: feed.items,
        total: feed.total,
        loading: false,
        error: null,
      });
    })().catch((error: unknown) => {
      if (requestRef.current !== request) return;
      setState({
        items: [],
        total: 0,
        loading: false,
        error: error instanceof Error ? error.message : String(error),
      });
    });

    return () => {
      requestRef.current += 1;
    };
  }, [key, videoId, playerName, episodeNum, nonce]);

  const reload = useCallback(() => {
    if (key) cacheRef.current.delete(key);
    setNonce((value) => value + 1);
  }, [key]);

  const send = useCallback(
    async (input: DanmakuSendInput): Promise<DanmakuItem> => {
      if (!key || episodeNum == null) {
        throw new Error('还没有选好剧集，暂时不能发弹幕');
      }
      const targetKey = key;
      const { myukoApi } = await import('../../../lib/myuko/browser');
      const result = await myukoApi.danmakuSend({
        videoId,
        playerName,
        episodeNum,
        content: input.content,
        timeOffset: input.timeMs,
        mode: input.mode,
        color: input.color,
      });
      const item: DanmakuItem = {
        id: result.id || `local-${Date.now()}`,
        text: input.content,
        timeMs: result.timeOffset > 0 ? result.timeOffset : input.timeMs,
        type: modeToType(input.mode),
        color: input.color,
        author: '',
        likes: 0,
        fontSize: 0,
        isSelf: true,
        canReport: false,
        canBlock: false,
      };

      const cached = cacheRef.current.get(targetKey);
      if (cached && !cached.items.some((existing) => existing.id === item.id)) {
        const items = [...cached.items, item].sort(
          (a, b) => a.timeMs - b.timeMs,
        );
        cacheRef.current.set(targetKey, {
          items,
          total: Math.max(cached.total + 1, items.length),
        });
      }

      if (keyRef.current === targetKey) {
        setState((current) => {
          if (current.items.some((existing) => existing.id === item.id)) {
            return current;
          }
          const items = [...current.items, item].sort(
            (a, b) => a.timeMs - b.timeMs,
          );
          return {
            ...current,
            items,
            total: Math.max(current.total + 1, items.length),
          };
        });
      }
      return item;
    },
    [key, videoId, playerName, episodeNum],
  );

  const clearScreen = useCallback(() => {
    setClearEpoch((value) => value + 1);
  }, []);

  return {
    items: state.items,
    total: state.total,
    loading: state.loading,
    error: state.error,
    clearEpoch,
    send,
    clearScreen,
    reload,
  };
}

function modeToType(mode: DanmakuMode): 0 | 1 | 2 {
  if (mode === 2) return 1;
  if (mode === 3) return 2;
  return 0;
}
