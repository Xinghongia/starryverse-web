import clsx from 'clsx';
import { Image as ImageIcon } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useSiteAuth } from '../../app/providers/site-auth-context';
import motion from '../../components/motion/Stagger.module.css';
import { staggerStyle } from '../../components/motion/stagger';
import type { GalgameWorkSummary } from '../../lib/galgame/types';
import styles from './galgame.module.css';
import { workCover, workTitle } from './work';

function formatYear(value: string | null | undefined): string {
  if (!value) return '';
  const year = value.slice(0, 4);
  return /^[0-9]{4}$/.test(year) ? year : '';
}

export function GalgameCard({
  work,
  index = 0,
}: {
  work: GalgameWorkSummary;
  index?: number;
}) {
  const { galgame } = useSiteAuth();
  const cover = workCover(work, galgame.enabled);
  const [failed, setFailed] = useState('');
  const title = workTitle(work);
  const year = formatYear(work.release_date);
  const rating =
    typeof work.rating_score === 'number' && work.rating_count
      ? work.rating_score.toFixed(1)
      : '';
  const meta = [year, work.maker?.display_name].filter(Boolean).join(' · ');

  return (
    <Link
      to={`/galgame/${work.id}`}
      className={clsx(styles.card, motion.item)}
      style={staggerStyle(index)}
    >
      <div className={styles.thumb}>
        {cover && failed !== cover ? (
          <img
            src={cover}
            alt=""
            loading="lazy"
            className={styles.thumbImg}
            onError={() => setFailed(cover)}
          />
        ) : (
          <span className={styles.thumbEmpty}>
            <ImageIcon size={26} />
            <em>{title.slice(0, 1) || 'G'}</em>
          </span>
        )}
        {work.is_nsfw && <span className={styles.nsfwBadge}>18+</span>}
        {rating && <span className={styles.scoreBadge}>{rating}</span>}
      </div>
      <div className={styles.cardBody}>
        <strong className={styles.cardTitle}>{title}</strong>
        <span className={styles.cardMeta}>{meta || 'Galgame'}</span>
      </div>
    </Link>
  );
}
