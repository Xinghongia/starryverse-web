import { Link } from 'react-router-dom';
import { formatStatsDuration } from '../../../lib/stats/format';
import {
  STATS_MODULE_LABELS,
  type StatsModule,
  type StatsWorkItem,
} from '../../../lib/stats/types';
import styles from '../StatsPage.module.css';

function workHref(module: StatsModule, workId: string): string {
  switch (module) {
    case 'anime':
      return `/anime/${workId}`;
    case 'drama':
      return `/drama/${workId}`;
    case 'novel':
      return `/novel/${workId}`;
    case 'lightnovel':
      return `/lightnovel/${workId}`;
    case 'audio':
      return `/novel/${workId}/listen`;
    case 'manga':
      return `/manga/${workId}`;
    case 'gallery':
      return `/gallery/${workId}`;
  }
}

export function WorkRanking({ works }: { works: StatsWorkItem[] }) {
  return (
    <ol className={styles.workList}>
      {works.slice(0, 10).map((work, index) => (
        <li
          key={`${work.module}:${work.workId}`}
          className={styles.workRow}
        >
          <span className={styles.workRank}>
            {String(index + 1).padStart(2, '0')}
          </span>
          <Link
            to={workHref(work.module, work.workId)}
            className={styles.workCover}
            tabIndex={-1}
            aria-hidden="true"
          >
            {work.cover ? (
              <img
                src={work.cover}
                alt=""
                referrerPolicy="no-referrer"
                loading="lazy"
              />
            ) : (
              <span>{work.title.slice(0, 1)}</span>
            )}
          </Link>
          <div className={styles.workInfo}>
            <Link
              to={workHref(work.module, work.workId)}
              className={styles.workTitle}
            >
              {work.title}
            </Link>
            <span className={styles.workMeta}>
              {STATS_MODULE_LABELS[work.module]} ·{' '}
              {formatStatsDuration(work.seconds)}
            </span>
          </div>
        </li>
      ))}
    </ol>
  );
}
