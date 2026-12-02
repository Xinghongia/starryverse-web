import clsx from 'clsx';
import { Play, Star } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { VideoSummary } from '../../lib/myuko';
import { formatEpisode, formatScore } from '../../lib/format/number';
import styles from './PosterCard.module.css';

export function PosterCard({
  video,
  index = 0,
  className,
}: {
  video: VideoSummary;
  index?: number;
  className?: string;
}) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const imageFailed = failedUrl === video.coverUrl;

  const score = formatScore(video.score);
  const isMovie = video.categoryName.includes('剧场') && video.currentEpisodes <= 1;
  const episode = isMovie ? '剧场版' : formatEpisode(video.currentEpisodes);
  const meta = [video.categoryName, video.year > 0 ? String(video.year) : '']
    .filter(Boolean)
    .join(' · ');

  return (
    <Link
      to={`/anime/${video.id}`}
      className={clsx(styles.card, className)}
      aria-label={video.title}
    >
      <div className={styles.poster}>
        {imageFailed || !video.coverUrl ? (
          <div className={clsx(styles.fallback, 'pattern-halftone')}>
            <span>{video.title.slice(0, 1)}</span>
          </div>
        ) : (
          <img
            src={video.coverUrl}
            alt={video.title}
            loading={index < 6 ? 'eager' : 'lazy'}
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => setFailedUrl(video.coverUrl)}
          />
        )}
        {score && (
          <span className={styles.score}>
            <Star size={10} fill="currentColor" />
            {score}
          </span>
        )}
        {episode && <span className={styles.episode}>{episode}</span>}
        <span className={styles.play} aria-hidden="true">
          <Play size={18} fill="currentColor" />
        </span>
      </div>
      <div className={styles.body}>
        <h3 className={styles.title}>{video.title}</h3>
        {meta && <p className={styles.meta}>{meta}</p>}
      </div>
    </Link>
  );
}
