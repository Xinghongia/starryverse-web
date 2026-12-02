import { Skeleton } from '../../components/ui/Skeleton';
import gridStyles from './NovelBookGrid.module.css';
import styles from './NovelGridSkeleton.module.css';

/** 和 NovelBookGrid 共用列宽：PC 一行 8 本，手机 3 本。 */
export function NovelGridSkeleton({ count = 24 }: { count?: number }) {
  return (
    <div
      className={gridStyles.grid}
      aria-busy="true"
      aria-label="书籍加载中"
    >
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className={styles.card}>
          <Skeleton className={styles.cover} />
          <Skeleton style={{ width: '78%', height: 13, marginTop: 9 }} />
          <Skeleton style={{ width: '44%', height: 10, marginTop: 6 }} />
        </div>
      ))}
    </div>
  );
}
