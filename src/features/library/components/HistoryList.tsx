import clsx from 'clsx';
import { Check, Play } from 'lucide-react';
import { Link } from 'react-router-dom';
import { formatDateTime, formatDurationMs } from '../../../lib/format/date';
import type { PlayHistoryItem } from '../../../lib/myuko';
import styles from './HistoryList.module.css';

export function HistoryList({
  items,
  selectionMode = false,
  selectedIds,
  onToggleSelect,
}: {
  items: PlayHistoryItem[];
  selectionMode?: boolean;
  selectedIds?: Set<string>;
  onToggleSelect?: (videoId: string) => void;
}) {
  return (
    <div className={styles.list}>
      {items.map((item) => {
        const fraction =
          item.totalDuration > 0
            ? Math.min(1, item.playProgress / item.totalDuration)
            : 0;
        const finished = item.playStatus === 3 || fraction >= 0.98;
        const detailHref = `/anime/${item.videoId}`;
        const watchParams = new URLSearchParams({
          ep: String(item.episodeNum),
        });
        if (
          item.playProgress >= 1000 &&
          item.totalDuration > 0 &&
          item.playProgress < item.totalDuration * 0.98
        ) {
          watchParams.set('start', String(Math.floor(item.playProgress / 1000)));
        }
        const watchHref = `/watch/${item.videoId}?${watchParams.toString()}`;
        const selected = selectedIds?.has(item.videoId) ?? false;

        return (
          <article
            key={item.id}
            className={clsx(styles.row, selected && styles.rowSelected)}
          >
            {selectionMode && (
              <button
                type="button"
                className={clsx(styles.select, selected && styles.selectActive)}
                aria-pressed={selected}
                aria-label={
                  selected
                    ? `取消选择 ${item.videoName}`
                    : `选择 ${item.videoName}`
                }
                onClick={() => onToggleSelect?.(item.videoId)}
              >
                {selected && <Check size={13} strokeWidth={3} />}
              </button>
            )}

            <Link
              to={detailHref}
              className={styles.cover}
              title={`查看《${item.videoName}》详情`}
            >
              {item.coverUrl ? (
                <img
                  src={item.coverUrl}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <span>{item.videoName.slice(0, 1)}</span>
              )}
            </Link>

            <div className={styles.info}>
              <div className={styles.head}>
                <Link
                  to={detailHref}
                  className={styles.name}
                  title={`查看《${item.videoName}》详情`}
                >
                  {item.videoName}
                </Link>
                <span className={styles.time}>
                  {formatDateTime(item.lastPlayTime)}
                </span>
              </div>
              <p className={styles.meta}>
                {finished ? '已看完' : `看到第 ${item.episodeNum} 集`}
                {item.totalDuration > 0 &&
                  ` · ${formatDurationMs(item.playProgress)} / ${formatDurationMs(item.totalDuration)}`}
              </p>
              {fraction > 0 && (
                <div className={styles.bar} aria-hidden="true">
                  <span
                    style={{ width: `${Math.max(2, Math.round(fraction * 100))}%` }}
                  />
                </div>
              )}
            </div>

            <Link
              to={watchHref}
              className={styles.continue}
              aria-label={`继续观看 ${item.videoName}`}
            >
              <Play size={15} fill="currentColor" />
              <span>继续看</span>
            </Link>
          </article>
        );
      })}
    </div>
  );
}
