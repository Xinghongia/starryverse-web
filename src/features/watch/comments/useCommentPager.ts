import { useCallback, useEffect, useRef, useState } from 'react';
import type { CommentItem, CommentPage, CommentSort } from '../../../lib/myuko';

interface PagerState {
  status: 'loading' | 'success' | 'error';
  items: CommentItem[];
  page: number;
  pages: number;
  total: number;
  error: Error | null;
}

const INITIAL: PagerState = {
  status: 'loading',
  items: [],
  page: 0,
  pages: 0,
  total: 0,
  error: null,
};

export interface CommentPager {
  status: PagerState['status'];
  items: CommentItem[];
  page: number;
  pages: number;
  total: number;
  error: Error | null;
  sort: CommentSort;
  refreshing: boolean;
  loadingMore: boolean;
  moreError: string | null;
  hasMore: boolean;
  setSort: (sort: CommentSort) => void;
  refresh: () => void;
  loadMore: () => Promise<void>;
  insertPosted: (item: CommentItem) => void;
  removeItem: (item: CommentItem) => Promise<void>;
  toggleLike: (item: CommentItem) => Promise<void>;
  noteReplyAdded: (rootId: string) => void;
  noteReplyDeleted: (rootId: string) => void;
}

/**
 * 评论分页的共用状态机：首屏、刷新、排序、加载更多、发布插入、
 * 删除、点赞乐观更新。顶层评论和回复弹窗各用一个实例。
 */
export function useCommentPager(
  fetchPage: (page: number, sort: CommentSort) => Promise<CommentPage>,
  resetKey: string,
): CommentPager {
  const fetchRef = useRef(fetchPage);
  useEffect(() => {
    fetchRef.current = fetchPage;
  }, [fetchPage]);

  const [sort, setSortState] = useState<CommentSort>('hot');
  const [state, setState] = useState<PagerState>(INITIAL);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);
  const requestRef = useRef(0);
  const loadedKeyRef = useRef('');
  const stateRef = useRef(state);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    const key = `${resetKey}|${sort}`;
    const sameKey =
      loadedKeyRef.current === key && stateRef.current.items.length > 0;
    const request = ++requestRef.current;
    /* oxlint-disable react/set-state-in-effect */
    if (sameKey) {
      setRefreshing(true);
    } else {
      setState(INITIAL);
      setRefreshing(false);
    }
    setLoadingMore(false);
    setMoreError(null);
    /* oxlint-enable react/set-state-in-effect */

    fetchRef
      .current(1, sort)
      .then((page) => {
        if (requestRef.current !== request) return;
        loadedKeyRef.current = key;
        setState({
          status: 'success',
          items: page.items,
          page: 1,
          pages: page.pages,
          total: page.total,
          error: null,
        });
      })
      .catch((error: unknown) => {
        if (requestRef.current !== request) return;
        const cause = error instanceof Error ? error : new Error(String(error));
        if (sameKey) {
          // 刷新失败时保留旧列表，只在上方显示错误条。
          setState((current) => ({ ...current, error: cause }));
        } else {
          setState({ ...INITIAL, status: 'error', error: cause });
        }
      })
      .finally(() => {
        if (requestRef.current === request) setRefreshing(false);
      });

    return () => {
      requestRef.current += 1;
    };
  }, [resetKey, sort, nonce]);

  const setSort = useCallback((next: CommentSort) => {
    setSortState((current) => (current === next ? current : next));
  }, []);

  const refresh = useCallback(() => {
    setNonce((value) => value + 1);
  }, []);

  const loadMore = async () => {
    const current = stateRef.current;
    if (
      current.status !== 'success' ||
      loadingMore ||
      current.page <= 0 ||
      current.page >= current.pages
    ) {
      return;
    }
    const request = requestRef.current;
    const next = current.page + 1;
    setLoadingMore(true);
    setMoreError(null);
    try {
      const page = await fetchRef.current(next, sort);
      if (requestRef.current !== request) return;
      setState((previous) => {
        const seen = new Set(previous.items.map((item) => item.id));
        const items = [
          ...previous.items,
          ...page.items.filter((item) => !seen.has(item.id)),
        ];
        return {
          ...previous,
          items,
          page: next,
          pages: Math.max(next, page.pages),
          total: Math.max(items.length, page.total),
          error: null,
        };
      });
    } catch (error) {
      if (requestRef.current === request) {
        setMoreError(error instanceof Error ? error.message : String(error));
      }
    } finally {
      if (requestRef.current === request) setLoadingMore(false);
    }
  };

  const insertPosted = (item: CommentItem) => {
    setState((current) => {
      if (current.items.some((existing) => existing.id === item.id)) {
        return current;
      }
      const items = [item, ...current.items];
      return {
        ...current,
        status: 'success',
        items,
        total: Math.max(current.total + 1, items.length),
      };
    });
  };

  const removeItem = async (item: CommentItem) => {
    const { myukoApi } = await import('../../../lib/myuko/browser');
    await myukoApi.commentDelete(item.id);
    setState((current) => ({
      ...current,
      items: current.items.filter((existing) => existing.id !== item.id),
      total: Math.max(0, current.total - 1),
    }));
  };

  const toggleLike = async (item: CommentItem) => {
    setState((current) =>
      mapItem(current, item.id, (existing) => ({
        ...existing,
        liked: !existing.liked,
        likeCount: Math.max(
          0,
          existing.likeCount + (existing.liked ? -1 : 1),
        ),
      })),
    );
    try {
      const { myukoApi } = await import('../../../lib/myuko/browser');
      const result = await myukoApi.commentToggleLike({
        commentId: item.id,
        liked: item.liked,
        likeCount: item.likeCount,
      });
      setState((current) =>
        mapItem(current, item.id, (existing) => ({
          ...existing,
          liked: result.liked,
          likeCount: result.likeCount,
        })),
      );
    } catch (error) {
      setState((current) => mapItem(current, item.id, () => item));
      throw error;
    }
  };

  const noteReplyAdded = (rootId: string) => {
    setState((current) =>
      mapItem(current, rootId, (existing) => ({
        ...existing,
        replyCount: existing.replyCount + 1,
      })),
    );
  };

  const noteReplyDeleted = (rootId: string) => {
    setState((current) =>
      mapItem(current, rootId, (existing) => ({
        ...existing,
        replyCount: Math.max(0, existing.replyCount - 1),
      })),
    );
  };

  return {
    ...state,
    sort,
    refreshing,
    loadingMore,
    moreError,
    hasMore: state.page > 0 && state.page < state.pages,
    setSort,
    refresh,
    loadMore,
    insertPosted,
    removeItem,
    toggleLike,
    noteReplyAdded,
    noteReplyDeleted,
  };
}

function mapItem(
  state: PagerState,
  id: string,
  update: (item: CommentItem) => CommentItem,
): PagerState {
  let changed = false;
  const items = state.items.map((item) => {
    if (item.id !== id) return item;
    changed = true;
    return update(item);
  });
  return changed ? { ...state, items } : state;
}
