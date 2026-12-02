import { useEffect, useMemo, useRef, useState } from 'react';
import type {
  BrowseFilter,
  ChannelTab,
  FilterDimension,
  VideoSummary,
} from '../../../lib/myuko';
import { BROWSE_PAGE_SIZE } from '../constants';

type BrowseStatus = 'loading' | 'success' | 'error';

let channelCache: ChannelTab[] | null = null;
const dimensionCache = new Map<string, FilterDimension[]>();

async function getApi() {
  const { myukoApi } = await import('../../../lib/myuko/browser');
  return myukoApi;
}

async function loadChannels(): Promise<ChannelTab[]> {
  if (channelCache) return channelCache;
  const api = await getApi();
  channelCache = await api.channels();
  return channelCache;
}

async function loadDimensions(channelId: string): Promise<FilterDimension[]> {
  const key = channelId || 'all';
  const cached = dimensionCache.get(key);
  if (cached) return cached;
  const api = await getApi();
  const dimensions = await api.filterDimensions(channelId);
  dimensionCache.set(key, dimensions);
  return dimensions;
}

function toFilters(selected: Record<string, string>): BrowseFilter[] {
  return Object.entries(selected).map(([dimensionCode, optionId]) => ({
    dimensionCode,
    optionId,
  }));
}

export function useBrowse() {
  const [channels, setChannels] = useState<ChannelTab[]>([]);
  const [channelId, setChannelId] = useState('');
  const [sort, setSort] = useState('');
  const [selected, setSelected] = useState<Record<string, string>>({});
  const [dimensions, setDimensions] = useState<FilterDimension[]>([]);
  const [dimensionsLoading, setDimensionsLoading] = useState(true);
  const [items, setItems] = useState<VideoSummary[]>([]);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(BROWSE_PAGE_SIZE);
  const [total, setTotal] = useState(0);
  const [pages, setPages] = useState(0);
  const [status, setStatus] = useState<BrowseStatus>('loading');
  const [error, setError] = useState<Error | null>(null);
  const [nonce, setNonce] = useState(0);
  const requestRef = useRef(0);

  const filters = useMemo(() => toFilters(selected), [selected]);
  const filterKey = useMemo(
    () =>
      filters
        .map((filter) => `${filter.dimensionCode}:${filter.optionId}`)
        .sort()
        .join(','),
    [filters],
  );
  const activeCount = Object.keys(selected).length + (sort ? 1 : 0);

  const usableDimensions = useMemo(
    () =>
      dimensions.filter(
        (dimension) =>
          dimension.code !== 'sort' &&
          dimension.code !== 'billing' &&
          dimension.options.length >= 2,
      ),
    [dimensions],
  );

  useEffect(() => {
    let alive = true;
    loadChannels()
      .then((list) => {
        if (alive) setChannels(list);
      })
      .catch(() => {
        if (alive) setChannels([]);
      });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    let alive = true;
    /* oxlint-disable react/set-state-in-effect */
    setDimensions([]);
    setDimensionsLoading(true);
    /* oxlint-enable react/set-state-in-effect */
    loadDimensions(channelId)
      .then((list) => {
        if (alive) setDimensions(list);
      })
      .catch(() => {
        if (alive) setDimensions([]);
      })
      .finally(() => {
        if (alive) setDimensionsLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [channelId]);

  useEffect(() => {
    const request = ++requestRef.current;
    /* oxlint-disable react/set-state-in-effect */
    setStatus('loading');
    setError(null);
    setItems([]);
    /* oxlint-enable react/set-state-in-effect */

    (async () => {
      const api = await getApi();
      const result = await api.categoryList({
        categoryId: channelId,
        filters: toFilters(selected),
        sort,
        page,
        size: pageSize,
      });
      if (requestRef.current !== request) return;
      const nextPages =
        result.pages > 0
          ? result.pages
          : result.total > 0
            ? Math.ceil(result.total / pageSize)
            : 0;
      if (nextPages > 0 && page > nextPages) {
        setPage(nextPages);
        return;
      }
      setItems(result.videos);
      setTotal(result.total);
      setPages(nextPages);
      setStatus('success');
    })().catch((cause: unknown) => {
      if (requestRef.current !== request) return;
      setStatus('error');
      setError(cause instanceof Error ? cause : new Error(String(cause)));
    });

    return () => {
      requestRef.current += 1;
    };
    // selected 通过 filterKey 参与依赖，避免对象引用变化导致重复请求。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [channelId, sort, filterKey, page, pageSize, nonce]);

  const goToPage = (next: number) => {
    const max = Math.max(1, pages || 1);
    setPage(Math.min(max, Math.max(1, Math.trunc(next))));
  };

  const changePageSize = (size: number) => {
    setPageSize(size);
    setPage(1);
  };

  const changeChannel = (next: string) => {
    if (next === channelId) return;
    setChannelId(next);
    setSort('');
    setSelected({});
    setPage(1);
  };

  const changeSort = (next: string) => {
    if (next === sort) return;
    setSort(next);
    setPage(1);
  };

  const toggleFilter = (code: string, optionId: string) => {
    setSelected((current) => {
      const next = { ...current };
      if (next[code] === optionId) delete next[code];
      else next[code] = optionId;
      return next;
    });
    setPage(1);
  };

  const resetFilters = () => {
    setSort('');
    setSelected({});
    setPage(1);
  };

  return {
    channels,
    channelId,
    changeChannel,
    sort,
    changeSort,
    selected,
    toggleFilter,
    resetFilters,
    activeCount,
    dimensions: usableDimensions,
    dimensionsLoading,
    items,
    page,
    pageSize,
    total,
    pages,
    status,
    error,
    goToPage,
    changePageSize,
    reload: () => setNonce((value) => value + 1),
  };
}
