import clsx from 'clsx';
import type { GalgameWorkSummary } from '../../lib/galgame/types';
import { GalgameCard } from './GalgameCard';
import styles from './galgame.module.css';
import { useGridColumns } from './useGridColumns';

export function GalgameGrid({
  items,
  fill = false,
  className,
}: {
  items: GalgameWorkSummary[];
  fill?: boolean;
  className?: string;
}) {
  const columns = useGridColumns();
  const missing =
    fill && items.length > 0
      ? (columns - (items.length % columns)) % columns
      : 0;

  return (
    <div className={clsx(styles.grid, className)}>
      {items.map((work, index) => (
        <GalgameCard key={work.id} work={work} index={index} />
      ))}
      {Array.from({ length: missing }, (_, index) => (
        <div key={`fill-${index}`} className={styles.fillCard} aria-hidden="true">
          <div className={styles.thumb} />
          <div className={styles.cardBody}>
            <strong className={styles.cardTitle}>占位</strong>
            <span className={styles.cardMeta}>占位</span>
          </div>
        </div>
      ))}
    </div>
  );
}
