import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useRef } from 'react';
import { Link } from 'react-router-dom';
import { SectionHeader } from '../../../components/layout/SectionHeader';
import { PosterCard } from '../../../components/media/PosterCard';
import { IconButton } from '../../../components/ui/IconButton';
import type { VideoSummary } from '../../../lib/myuko';
import styles from './RankingSection.module.css';

export function RankingSection({ items }: { items: VideoSummary[] }) {
  const railRef = useRef<HTMLDivElement>(null);

  if (!items.length) return null;

  const scroll = (direction: number) => {
    railRef.current?.scrollBy({ left: direction * 420, behavior: 'smooth' });
  };

  return (
    <section className={styles.section}>
      <SectionHeader
        index="01"
        title="本季热播"
        eyebrow="TRENDING NOW"
        action={
          <Link to="/browse" className={styles.more}>
            完整榜单
            <ChevronRight size={14} />
          </Link>
        }
      />

      <div className={styles.railHead}>
        <span className={styles.hint}>TOP {items.length}</span>
        <div className={styles.controls}>
          <IconButton label="向左滚动" className={styles.control} onClick={() => scroll(-1)}>
            <ChevronLeft size={16} />
          </IconButton>
          <IconButton label="向右滚动" className={styles.control} onClick={() => scroll(1)}>
            <ChevronRight size={16} />
          </IconButton>
        </div>
      </div>

      <div className={styles.rail} ref={railRef}>
        {items.map((video, index) => (
          <div key={video.id} className={styles.item}>
            <span className={styles.rank} aria-hidden="true">
              {index + 1}
            </span>
            <PosterCard video={video} index={index} className={styles.poster} />
          </div>
        ))}
      </div>
    </section>
  );
}
