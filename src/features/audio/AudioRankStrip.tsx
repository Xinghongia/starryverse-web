import { Headphones } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getAudioRank } from '../../lib/fanqie/api';
import type { FanqieAudioRankEntry } from '../../lib/fanqie/types';
import styles from './AudioRankStrip.module.css';

export function AudioRankStrip() {
  const [entries, setEntries] = useState<FanqieAudioRankEntry[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>(
    'loading',
  );

  useEffect(() => {
    const controller = new AbortController();
    getAudioRank(1, 0, controller.signal)
      .then((board) => {
        if (controller.signal.aborted) return;
        setEntries(board.entries.slice(0, 10));
        setStatus('ready');
      })
      .catch(() => {
        if (!controller.signal.aborted) setStatus('error');
      });
    return () => controller.abort();
  }, []);

  if (status === 'error') return null;

  return (
    <section className={styles.section}>
      <header className={styles.head}>
        <div>
          <span className={styles.kicker}>AUDIO RANK</span>
          <h2>
            <Headphones size={18} />
            听书榜
          </h2>
        </div>
        <Link to="/browse?type=audio&view=rank" className={styles.more}>
          完整榜单
        </Link>
      </header>

      {status === 'loading' ? (
        <div className={styles.strip} aria-hidden="true">
          {Array.from({ length: 8 }, (_, index) => (
            <div key={index} className={styles.skeleton} />
          ))}
        </div>
      ) : (
        <div className={styles.strip}>
          {entries.map((entry) => (
            <Link
              key={entry.id}
              to={`/novel/${entry.id}`}
              className={styles.item}
              title={`${entry.title} · 第 ${entry.position} 名`}
            >
              <span className={styles.rank} data-top={entry.position <= 3}>
                {entry.position}
              </span>
              <span className={styles.cover}>
                {entry.cover ? (
                  <img src={entry.cover} alt="" loading="lazy" />
                ) : (
                  <span>{entry.title.slice(0, 1)}</span>
                )}
              </span>
              <strong>{entry.title}</strong>
              <small>{entry.author || '佚名'}</small>
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}
