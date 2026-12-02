import clsx from 'clsx';
import type { CSSProperties } from 'react';
import type { VideoSummary } from '../../lib/myuko';
import { PosterCard } from './PosterCard';
import styles from './PosterGrid.module.css';

export function PosterGrid({
  videos,
  limit = 12,
  className,
}: {
  videos: VideoSummary[];
  limit?: number;
  className?: string;
}) {
  return (
    <div className={clsx(styles.grid, className)}>
      {videos.slice(0, limit).map((video, index) => (
        <div
          key={video.id}
          className={styles.cell}
          style={{ '--i': index } as CSSProperties}
        >
          <PosterCard video={video} index={index} />
        </div>
      ))}
    </div>
  );
}
