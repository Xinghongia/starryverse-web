import { Skeleton } from '../ui/Skeleton';
import styles from './PosterGridSkeleton.module.css';

export function PosterGridSkeleton({ count = 18 }: { count?: number }) {
  return (
    <div className={styles.grid} aria-busy="true" aria-label="作品加载中">
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className={styles.cell}>
          <Skeleton className={styles.poster} />
          <Skeleton className={styles.title} />
          <Skeleton className={styles.meta} />
        </div>
      ))}
    </div>
  );
}
