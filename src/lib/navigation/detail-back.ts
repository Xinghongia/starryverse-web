import { useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

/**
 * 详情页和播放/阅读页之间的返回位置。
 *
 * 正常链路：分类(0) → 详情(1) → 播放(2)。
 * 播放页点标题又进详情(3) 时，详情页的「返回上一页」如果只 back 一次，
 * 会回到播放页，播放页再返回又回详情，来回循环。
 *
 * 所以详情页跳播放页时带上「最初进入详情页的位置」origin；
 * 播放页回详情页时把 origin 原样带回来。详情页看到 fromPlayback，
 * 就直接 back 到 origin，跳过中间所有播放/详情页。
 */
export interface DetailBackState {
  /** 详情页是从对应的播放/阅读页进来的。 */
  fromPlayback?: boolean;
  /** 最初进入详情页时，上一页在 history 里的下标；-1 表示没有上一页。 */
  detailOriginIdx?: number;
}

export function historyIndex(): number {
  const value = (window.history.state as { idx?: unknown } | null)?.idx;
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.trunc(value)
    : 0;
}

function numberOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.trunc(value)
    : null;
}

/** 详情页 → 播放/阅读页时带上的 state。 */
export function detailLinkState(origin: number): DetailBackState {
  return { detailOriginIdx: origin };
}

/** 播放/阅读页 → 详情页时带上的 state。 */
export function playbackDetailState(origin: number): DetailBackState {
  return { fromPlayback: true, detailOriginIdx: origin };
}

/**
 * 播放/阅读页里的 origin：优先用详情页传下来的；直接打开播放页时，
 * 上一页就是用户点进来的位置（例如历史/收藏页）。
 */
export function usePlaybackOrigin(): number {
  const location = useLocation();
  const state = location.state as DetailBackState | null;
  const fromState = numberOrNull(state?.detailOriginIdx);
  if (fromState !== null) return fromState;
  return historyIndex() - 1;
}

/**
 * 详情页里的 origin：如果自己就是从播放页回来的，沿用最初的位置；
 * 否则上一页就是入口。
 */
export function useDetailOrigin(): number {
  const location = useLocation();
  const state = location.state as DetailBackState | null;
  if (state?.fromPlayback) {
    const fromState = numberOrNull(state.detailOriginIdx);
    if (fromState !== null) return fromState;
  }
  return historyIndex() - 1;
}

/**
 * 详情页的「返回上一页」。从播放/阅读页回来时跳过它们，直接回到
 * 最初进入详情页的位置；没有可回的位置就回频道首页。
 */
export function useDetailBack(fallback: string): () => void {
  const navigate = useNavigate();
  const location = useLocation();
  return useCallback(() => {
    const index = historyIndex();
    const state = location.state as DetailBackState | null;
    if (state?.fromPlayback) {
      const origin = numberOrNull(state.detailOriginIdx);
      if (origin !== null && origin >= 0 && origin < index) {
        navigate(-(index - origin));
        return;
      }
      navigate(fallback, { replace: true });
      return;
    }
    if (index > 0) navigate(-1);
    else navigate(fallback);
  }, [fallback, location.state, navigate]);
}
