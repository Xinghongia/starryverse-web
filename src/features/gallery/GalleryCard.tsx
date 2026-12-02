import clsx from 'clsx';
import { Image as ImageIcon, Play } from 'lucide-react';
import { Link } from 'react-router-dom';
import motion from '../../components/motion/Stagger.module.css';
import { staggerStyle } from '../../components/motion/stagger';
import { galleryImage } from './api';
import type { GalleryCardItem } from './types';
import styles from './gallery.module.css';

function formatViews(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return '';
  if (value >= 10_000) return `${(value / 10_000).toFixed(1)}万`;
  return String(Math.trunc(value));
}

export function GalleryCard({
  item,
  width = 'full',
  index = 0,
}: {
  item: GalleryCardItem;
  width?: 320 | 480 | 960 | 'full';
  index?: number;
}) {
  const views = formatViews(item.views ?? 0);
  return (
    <Link
      to={`/gallery/${item.id}`}
      className={clsx(styles.card, motion.item)}
      style={staggerStyle(index)}
    >
      <div className={styles.thumb}>
        {item.image ? (
          <img
            src={galleryImage(item.image, width)}
            alt=""
            loading="lazy"
            className={styles.thumbImg}
          />
        ) : (
          <span className={styles.thumbEmpty}>
            <ImageIcon size={28} />
          </span>
        )}
        {item.videos > 0 && (
          <span className={styles.videoBadge}>
            <Play size={10} />
            视频
          </span>
        )}
        {views && <span className={styles.viewsBadge}>{views}</span>}
      </div>
      <div className={styles.cardBody}>
        <strong className={styles.cardTitle}>{item.title}</strong>
        <span className={styles.cardMeta}>
          {item.photos ? `${item.photos} 张` : '写真'}
          {item.videos ? ` · ${item.videos} 段视频` : ''}
        </span>
      </div>
    </Link>
  );
}
