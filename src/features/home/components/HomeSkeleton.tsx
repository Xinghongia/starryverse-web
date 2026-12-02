import { Skeleton } from '../../../components/ui/Skeleton';
import styles from './HomeSkeleton.module.css';

export function HomeSkeleton() {
  return (
    <div className={styles.skeleton} aria-busy="true" aria-label="首页加载中">
      <div className={styles.hero}>
        <div className={styles.heroMain}>
          <Skeleton className={styles.heroMedia} />
          <Skeleton className={styles.heroCaption} />
        </div>
        <Skeleton className={styles.schedule} />
      </div>

      <div className={styles.section}>
        <Skeleton className={styles.heading} />
        <div className={styles.rail}>
          {Array.from({ length: 6 }, (_, index) => (
            <Skeleton key={index} className={styles.card} />
          ))}
        </div>
      </div>

      <div className={styles.section}>
        <Skeleton className={styles.heading} />
        <div className={styles.grid}>
          {Array.from({ length: 12 }, (_, index) => (
            <Skeleton key={index} className={styles.card} />
          ))}
        </div>
      </div>
    </div>
  );
}
