import clsx from 'clsx';
import { Check } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { formatSchedule } from '../../../lib/format/schedule';
import type { FavoriteItem } from '../../../lib/myuko';
import styles from './FavoriteGrid.module.css';

export function FavoriteGrid({
  items,
  busyId,
  selectionMode = false,
  selectedIds,
  onToggleSelect,
  onRemove,
  hrefOf,
}: {
  items: FavoriteItem[];
  busyId: string | null;
  selectionMode?: boolean;
  selectedIds?: Set<string>;
  onToggleSelect?: (id: string) => void;
  onRemove: (item: FavoriteItem) => void;
  /** 动漫默认走 /anime/:id；短剧等频道可以传自己的详情地址。 */
  hrefOf?: (item: FavoriteItem) => string;
}) {
  return (
    <div className={styles.grid}>
      {items.map((item) => (
        <FavoriteCard
          key={item.id}
          item={item}
          href={hrefOf?.(item) ?? `/anime/${item.targetId}`}
          busy={busyId === item.id}
          selectionMode={selectionMode}
          selected={selectedIds?.has(item.id) ?? false}
          onToggleSelect={onToggleSelect}
          onRemove={onRemove}
        />
      ))}
    </div>
  );
}

function FavoriteCard({
  item,
  href,
  busy,
  selectionMode,
  selected,
  onToggleSelect,
  onRemove,
}: {
  item: FavoriteItem;
  href: string;
  busy: boolean;
  selectionMode: boolean;
  selected: boolean;
  onToggleSelect?: (id: string) => void;
  onRemove: (item: FavoriteItem) => void;
}) {
  const [imageFailed, setImageFailed] = useState(false);
  const progress =
    item.watchProgress ||
    item.episodeNum ||
    (item.currentEpisodes > 0 ? `更新至 ${item.currentEpisodes} 话` : '');

  return (
    <article className={clsx(styles.card, selected && styles.selected)}>
      <div className={styles.posterWrap}>
        <Link to={href} className={styles.poster}>
          {item.coverUrl && !imageFailed ? (
            <img
              src={item.coverUrl}
              alt=""
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              onError={() => setImageFailed(true)}
            />
          ) : (
            <span className={clsx(styles.fallback, 'pattern-halftone')}>
              {item.videoName.slice(0, 1)}
            </span>
          )}
          {progress && <span className={styles.progress}>{progress}</span>}
        </Link>
        {selectionMode && (
          <button
            type="button"
            className={clsx(styles.select, selected && styles.selectActive)}
            aria-pressed={selected}
            aria-label={selected ? `取消选择 ${item.videoName}` : `选择 ${item.videoName}`}
            onClick={() => onToggleSelect?.(item.id)}
          >
            {selected && <Check size={14} strokeWidth={3} />}
          </button>
        )}
      </div>
      <div className={styles.body}>
        <Link to={href} className={styles.title}>
          {item.videoName}
        </Link>
        <p className={styles.meta}>
          {[item.typeItemName, formatSchedule(item.updateSchedule)]
            .filter(Boolean)
            .join(' · ')}
        </p>
        {!selectionMode && (
          <button
            type="button"
            className={styles.remove}
            disabled={busy}
            onClick={() => onRemove(item)}
          >
            {busy ? '取消中…' : '取消收藏'}
          </button>
        )}
      </div>
    </article>
  );
}
