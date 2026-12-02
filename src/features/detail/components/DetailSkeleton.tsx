import { Skeleton } from '../../../components/ui/Skeleton';
import styles from './DetailSkeleton.module.css';

export function DetailSkeleton() {
  return (
    <div className={styles.wrap} aria-hidden="true">
      <div className={styles.hero}>
        <div className={styles.posterColumn}>
          <Skeleton className={styles.poster} />
          <Skeleton className={styles.posterMeta} />
        </div>
        <div className={styles.info}>
          <div className={styles.headline}>
            <Skeleton className={styles.kicker} />
            <Skeleton className={styles.title} />
            <Skeleton className={styles.subtitle} />
            <div className={styles.badges}>
              <Skeleton className={styles.badge} />
              <Skeleton className={styles.badge} />
              <Skeleton className={styles.badge} />
            </div>
          </div>
          <div className={styles.stats}>
            {Array.from({ length: 4 }, (_, index) => (
              <Skeleton key={index} className={styles.stat} />
            ))}
          </div>
          <Skeleton className={styles.actions} />
          <Skeleton className={styles.description} />
        </div>
      </div>
      <Skeleton className={styles.sectionHead} />
      <div className={styles.episodes}>
        {Array.from({ length: 12 }, (_, index) => (
          <Skeleton key={index} className={styles.ticket} />
        ))}
      </div>
    </div>
  );
}
