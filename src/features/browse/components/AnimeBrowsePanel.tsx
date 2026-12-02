import { useRef, useState } from 'react';
import { EmptyState } from '../../../components/feedback/EmptyState';
import { ErrorState } from '../../../components/feedback/ErrorState';
import { PosterGrid } from '../../../components/media/PosterGrid';
import { PosterGridSkeleton } from '../../../components/media/PosterGridSkeleton';
import { Button } from '../../../components/ui/Button';
import { Pagination } from '../../../components/ui/Pagination';
import { Tabs } from '../../../components/ui/Tabs';
import { BROWSE_PAGE_SIZE_OPTIONS, SORT_OPTIONS } from '../constants';
import { useBrowse } from '../hooks/useBrowse';
import { FilterPanel } from './FilterPanel';
import styles from '../BrowsePage.module.css';

export function AnimeBrowsePanel() {
  const [filterOpen, setFilterOpen] = useState(false);
  const resultsRef = useRef<HTMLElement>(null);
  const {
    channels,
    channelId,
    changeChannel,
    sort,
    changeSort,
    selected,
    toggleFilter,
    resetFilters,
    activeCount,
    dimensions,
    dimensionsLoading,
    items,
    page,
    pageSize,
    total,
    status,
    error,
    goToPage,
    changePageSize,
    reload,
  } = useBrowse();

  const channelTabs = [
    { id: 'all', label: '全部' },
    ...channels.map((channel) => ({ id: channel.id, label: channel.name })),
  ];
  const activeChannel = channelId || 'all';
  const channelName =
    channels.find((channel) => channel.id === channelId)?.name ?? '全部';
  const sortLabel =
    SORT_OPTIONS.find((option) => option.id === sort)?.label ?? '综合';

  const emptyAction =
    activeCount > 0 ? (
      <Button variant="secondary" onClick={resetFilters}>
        清除筛选
      </Button>
    ) : channelId ? (
      <Button variant="secondary" onClick={() => changeChannel('')}>
        查看全部
      </Button>
    ) : undefined;

  const jumpToResults = () => {
    resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <>
      <Tabs
        items={channelTabs}
        activeId={activeChannel}
        onChange={(id) => changeChannel(id === 'all' ? '' : id)}
        groupId="browse-channel"
      />

      <FilterPanel
        dimensions={dimensions}
        selected={selected}
        sort={sort}
        activeCount={activeCount}
        loading={dimensionsLoading}
        open={filterOpen}
        onToggleOpen={() => setFilterOpen((value) => !value)}
        onSort={changeSort}
        onToggleFilter={toggleFilter}
        onReset={resetFilters}
      />

      <header className={styles.resultsHead} ref={resultsRef}>
        <div>
          <span className={styles.kicker}>RESULTS</span>
          <h2 className={styles.resultsTitle}>{channelName}片库</h2>
        </div>
        <span className={styles.total}>
          {status === 'success'
            ? `共 ${total} 部 · ${sortLabel}`
            : status === 'error'
              ? '加载失败'
              : '正在加载…'}
        </span>
      </header>

      {status === 'loading' && <PosterGridSkeleton count={pageSize} />}

      {status === 'error' && <ErrorState message={error?.message} onRetry={reload} />}

      {status === 'success' && items.length === 0 && (
        <EmptyState
          title="没有找到符合条件的作品"
          description="换个分区或减少筛选条件试试。"
          action={emptyAction}
        />
      )}

      {status === 'success' && items.length > 0 && (
        <PosterGrid videos={items} limit={items.length} />
      )}

      {status === 'success' && items.length > 0 && (
        <Pagination
          page={page}
          pageSize={pageSize}
          total={total}
          pageSizeOptions={BROWSE_PAGE_SIZE_OPTIONS}
          unit="部"
          onPageChange={(next) => {
            goToPage(next);
            jumpToResults();
          }}
          onPageSizeChange={(size) => {
            changePageSize(size);
            jumpToResults();
          }}
        />
      )}
    </>
  );
}
