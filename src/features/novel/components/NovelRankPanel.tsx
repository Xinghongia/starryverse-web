import clsx from 'clsx';
import { ChevronRight, RefreshCw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { EmptyState } from '../../../components/feedback/EmptyState';
import { ErrorState } from '../../../components/feedback/ErrorState';
import motion from '../../../components/motion/Stagger.module.css';
import { staggerStyle } from '../../../components/motion/stagger';
import { Button } from '../../../components/ui/Button';
import { Skeleton } from '../../../components/ui/Skeleton';
import { getRankBoard, getRankCatalog } from '../../../lib/fanqie/api';
import type {
  FanqieRankBoard,
  FanqieRankCatalog,
  FanqieRankEntry,
} from '../../../lib/fanqie/types';
import { formatPlayCount, formatScore } from '../../../lib/format/number';
import styles from './NovelRankPanel.module.css';

function statusLabel(status: number): string {
  if (status === 0) return '完结';
  if (status === 1) return '连载中';
  if (status === 4) return '停更';
  return '';
}

function RankRow({ entry }: { entry: FanqieRankEntry }) {
  const [failed, setFailed] = useState(false);
  const score = formatScore(Number(entry.score));
  const status = statusLabel(entry.creationStatus);
  return (
    <Link to={`/novel/${entry.id}`} className={styles.row}>
      <span
        className={clsx(
          styles.position,
          entry.position <= 3 && styles[`top${entry.position}`],
        )}
      >
        {entry.position}
      </span>
      <div className={styles.cover}>
        {entry.cover && !failed ? (
          <img
            src={entry.cover}
            alt=""
            loading="lazy"
            onError={() => setFailed(true)}
          />
        ) : (
          <span>{entry.title.slice(0, 1)}</span>
        )}
      </div>
      <div className={styles.info}>
        <div className={styles.titleRow}>
          <h3>{entry.title}</h3>
          {score && (
            <span className={styles.score}>
              {score}
              <small>分</small>
            </span>
          )}
        </div>
        <p className={styles.meta}>
          {entry.author || '佚名'}
          {entry.category ? ` · ${entry.category}` : ''}
          {status ? ` · ${status}` : ''}
        </p>
        {entry.abstract && <p className={styles.abstract}>{entry.abstract}</p>}
        <div className={styles.footer}>
          {entry.rankScore && (
            <span className={styles.heat}>{entry.rankScore}</span>
          )}
          {entry.readCount && (
            <span>{formatPlayCount(Number(entry.readCount))}人在读</span>
          )}
          {entry.wordNumber > 0 && (
            <span>{formatPlayCount(entry.wordNumber)}字</span>
          )}
          {entry.lastChapterTitle && (
            <span className={styles.chapter}>{entry.lastChapterTitle}</span>
          )}
        </div>
      </div>
      <ChevronRight size={16} className={styles.arrow} />
    </Link>
  );
}

function RankSkeleton() {
  return (
    <div className={styles.list} aria-hidden="true">
      {Array.from({ length: 8 }, (_, index) => (
        <div key={index} className={styles.skeletonRow}>
          <Skeleton style={{ width: 26, height: 26 }} />
          <Skeleton className={styles.skeletonCover} />
          <div className={styles.skeletonInfo}>
            <Skeleton style={{ width: '42%', height: 18 }} />
            <Skeleton style={{ width: '28%', height: 11, marginTop: 8 }} />
            <Skeleton style={{ width: '82%', height: 11, marginTop: 14 }} />
          </div>
        </div>
      ))}
    </div>
  );
}

export function NovelRankPanel({
  algo,
  category,
  onSelect,
}: {
  algo: number;
  category: number;
  onSelect: (next: { algo?: number; category?: number }) => void;
}) {
  const [catalog, setCatalog] = useState<FanqieRankCatalog | null>(null);
  const [catalogError, setCatalogError] = useState('');
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [catalogReload, setCatalogReload] = useState(0);
  const [board, setBoard] = useState<FanqieRankBoard | null>(null);
  const [boardError, setBoardError] = useState('');
  const [boardLoading, setBoardLoading] = useState(false);
  const [boardReload, setBoardReload] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);

  const activeAlgo =
    catalog?.ranks.find((rank) => rank.algo === algo)?.algo ??
    catalog?.ranks[0]?.algo ??
    101;
  const activeCategory =
    catalog?.categories.some((entry) => entry.id === category) ? category : 0;

  useEffect(() => {
    const controller = new AbortController();
    // oxlint-disable-next-line react/set-state-in-effect
    setCatalogLoading(true);
    setCatalogError('');
    getRankCatalog(controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setCatalog(result);
        setCatalogLoading(false);
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setCatalogError(
          reason instanceof Error ? reason.message : '榜单目录加载失败',
        );
        setCatalogLoading(false);
      });
    return () => controller.abort();
  }, [catalogReload]);

  useEffect(() => {
    if (!catalog) return;
    const controller = new AbortController();
    // oxlint-disable-next-line react/set-state-in-effect
    setBoardLoading(true);
    setBoardError('');
    setBoard(null);
    getRankBoard(
      catalog.rankId,
      { algo: activeAlgo, category: activeCategory, limit: 20 },
      controller.signal,
    )
      .then((result) => {
        if (controller.signal.aborted) return;
        setBoard(result);
        setBoardLoading(false);
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setBoardError(reason instanceof Error ? reason.message : '榜单加载失败');
        setBoardLoading(false);
      });
    return () => controller.abort();
  }, [catalog, activeAlgo, activeCategory, boardReload]);

  const loadMore = async () => {
    if (!catalog || !board || !board.hasMore || loadingMore) return;
    setLoadingMore(true);
    try {
      const result = await getRankBoard(catalog.rankId, {
        algo: activeAlgo,
        category: activeCategory,
        offset: board.nextOffset,
        limit: 20,
      });
      setBoard((previous) => {
        if (!previous) return result;
        const seen = new Set(previous.entries.map((entry) => entry.id));
        return {
          ...result,
          entries: [
            ...previous.entries,
            ...result.entries.filter((entry) => !seen.has(entry.id)),
          ],
        };
      });
    } catch (reason) {
      setBoardError(
        reason instanceof Error ? reason.message : '加载更多失败',
      );
    } finally {
      setLoadingMore(false);
    }
  };

  if (catalogLoading) return <RankSkeleton />;

  if (!catalog && catalogError) {
    return (
      <ErrorState
        title="榜单目录暂时打不开"
        message={catalogError}
        onRetry={() => setCatalogReload((value) => value + 1)}
      />
    );
  }

  if (!catalog) return null;

  return (
    <div className={styles.panel}>
      <div className={styles.rankTabs}>
        {catalog.ranks.map((rank) => (
          <button
            key={rank.algo}
            type="button"
            className={clsx(
              styles.rankTab,
              rank.algo === activeAlgo && styles.rankTabActive,
            )}
            onClick={() => {
              if (rank.algo !== activeAlgo) onSelect({ algo: rank.algo });
            }}
          >
            {rank.name}
          </button>
        ))}
      </div>

      <div className={styles.categoryRow}>
        {catalog.categories.map((entry) => (
          <button
            key={entry.id}
            type="button"
            className={clsx(
              styles.categoryChip,
              entry.id === activeCategory && styles.categoryChipActive,
            )}
            onClick={() => {
              if (entry.id !== activeCategory) {
                onSelect({ category: entry.id });
              }
            }}
          >
            {entry.name}
          </button>
        ))}
      </div>

      {boardLoading && <RankSkeleton />}

      {!boardLoading && boardError && (
        <ErrorState
          title="这一页榜单没打开"
          message={boardError}
          onRetry={() => setBoardReload((value) => value + 1)}
        />
      )}

      {!boardLoading && board && board.entries.length === 0 && (
        <EmptyState
          title="这个分类暂时没有上榜作品"
          description="换一个分类，或者看看别的榜。"
        />
      )}

      {!boardLoading && board && board.entries.length > 0 && (
        <>
          <div className={styles.list}>
            {board.entries.map((entry, index) => (
              <div
                key={entry.id}
                className={motion.item}
                style={staggerStyle(index)}
              >
                <RankRow entry={entry} />
              </div>
            ))}
          </div>
          <div className={styles.moreRow}>
            {board.hasMore ? (
              <Button
                variant="secondary"
                onClick={() => void loadMore()}
                disabled={loadingMore}
              >
                <RefreshCw size={14} />
                {loadingMore ? '正在翻页…' : '加载更多'}
              </Button>
            ) : (
              <span className={styles.end}>
                已展示全部 {board.entries.length} 本
              </span>
            )}
          </div>
        </>
      )}
    </div>
  );
}
