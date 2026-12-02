import { ImageOff } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { MangaItem } from './types';
import styles from './MangaCard.module.css';

export function MangaCard({
  item,
  index = 0,
}: {
  item: MangaItem;
  index?: number;
}) {
  const [failed, setFailed] = useState(false);
  const badge = item.categorySub || item.category;
  const meta = [item.author, item.category].filter(Boolean).join(' · ');
  return (
    <Link
      to={`/manga/${item.id}`}
      className={styles.card}
      aria-label={item.title}
    >
      <div className={styles.cover}>
        {failed || !item.cover ? (
          <div className={styles.fallback}>
            <ImageOff size={20} />
            <span>{item.title.slice(0, 1)}</span>
          </div>
        ) : (
          <img
            src={item.cover}
            alt={item.title}
            loading={index < 6 ? 'eager' : 'lazy'}
            decoding="async"
            onError={() => setFailed(true)}
          />
        )}
        {badge && <span className={styles.badge}>{badge}</span>}
      </div>
      <div className={styles.body}>
        <h3 className={styles.title}>{item.title}</h3>
        {meta && <p className={styles.meta}>{meta}</p>}
      </div>
    </Link>
  );
}
