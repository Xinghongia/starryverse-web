import clsx from 'clsx';
import type { CSSProperties } from 'react';
import type { MangaItem } from './types';
import { MangaCard } from './MangaCard';
import styles from './MangaGrid.module.css';

export function MangaGrid({
  items,
  limit,
  className,
}: {
  items: MangaItem[];
  limit?: number;
  className?: string;
}) {
  const list = typeof limit === 'number' ? items.slice(0, limit) : items;
  return (
    <div className={clsx(styles.grid, className)}>
      {list.map((item, index) => (
        <div
          key={item.id}
          className={styles.cell}
          style={{ '--i': index } as CSSProperties}
        >
          <MangaCard item={item} index={index} />
        </div>
      ))}
    </div>
  );
}
