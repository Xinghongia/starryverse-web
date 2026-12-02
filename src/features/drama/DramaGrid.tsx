import clsx from 'clsx';
import { Flame, Play, Star } from 'lucide-react';
import { useState, type CSSProperties, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { formatPlayCount, formatScore } from '../../lib/format/number';
import type { FanqieDramaCard } from '../../lib/fanqie/types';
import styles from './DramaGrid.module.css';

/**
 * 短剧卡片沿用动漫 PosterCard 的骨架：3:4 封面、悬停轻抬+旋转、
 * 圆形播放键弹出。短剧只额外挂「短剧/漫剧」角标和集数。
 */
export function DramaPosterCard({
  item,
  index = 0,
}: {
  item: FanqieDramaCard;
  index?: number;
}) {
  const [failed, setFailed] = useState(false);
  const kindLabel = item.kind === 'manju' ? '漫剧' : '短剧';
  const score = formatScore(Number(item.score));
  const heat = formatPlayCount(item.playCount);
  const categories = item.categories.slice(0, 2).join(' · ');
  const meta = [
    categories || (item.kind === 'manju' ? '动态漫' : '竖屏短剧'),
    heat ? `${heat}热度` : '',
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <Link
      to={`/drama/${encodeURIComponent(item.seriesId)}`}
      className={styles.card}
      aria-label={`${item.title}（${kindLabel}）`}
      title={item.title}
    >
      <div className={styles.poster}>
        {item.cover && !failed ? (
          <img
            src={item.cover}
            alt=""
            loading={index < 6 ? 'eager' : 'lazy'}
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => setFailed(true)}
          />
        ) : (
          <div className={clsx(styles.fallback, 'pattern-halftone')}>
            <span>{item.title.slice(0, 1)}</span>
          </div>
        )}
        <span className={styles.kind} data-kind={item.kind}>
          {kindLabel}
        </span>
        {score ? (
          <span className={styles.score}>
            <Star size={10} fill="currentColor" />
            {score}
          </span>
        ) : item.badge ? (
          <span className={styles.hot}>{item.badge}</span>
        ) : null}
        {item.episodeLabel && (
          <span className={styles.episode}>{item.episodeLabel}</span>
        )}
        <span className={styles.play} aria-hidden="true">
          <Play size={18} fill="currentColor" />
        </span>
      </div>
      <div className={styles.body}>
        <h3 className={styles.title}>{item.title}</h3>
        <p className={styles.meta}>
          {heat && <Flame size={10} className={styles.metaIcon} />}
          {meta}
        </p>
      </div>
    </Link>
  );
}

export function DramaGrid({
  items,
  className,
  empty,
}: {
  items: FanqieDramaCard[];
  className?: string;
  empty?: ReactNode;
}) {
  if (!items.length) return <>{empty}</>;
  return (
    <div className={clsx(styles.grid, className)}>
      {items.map((item, index) => (
        <div
          key={item.seriesId}
          className={styles.cell}
          style={{ '--i': index } as CSSProperties}
        >
          <DramaPosterCard item={item} index={index} />
        </div>
      ))}
    </div>
  );
}
