import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Stamp } from '../../../components/brand/Stamp';
import type { ScheduleItem } from '../types';
import styles from './SchedulePanel.module.css';

export function SchedulePanel({ items }: { items: ScheduleItem[] }) {
  return (
    <aside className={styles.panel} aria-label="放送表">
      <header className={styles.head}>
        <div>
          <span className={styles.eyebrow}>ON AIR</span>
          <h2 className={styles.title}>放送表</h2>
        </div>
        <Stamp tone="sakura" rotate={2}>
          LIVE
        </Stamp>
      </header>

      {items.length > 0 ? (
        <ul className={styles.list}>
          {items.map((item) => (
            <li key={item.id}>
              <Link to={`/anime/${item.id}`} className={styles.row}>
                <span className={styles.time}>{item.schedule}</span>
                <span className={styles.info}>
                  <span className={styles.name}>{item.title}</span>
                  <span className={styles.cat}>{item.categoryName}</span>
                </span>
                <ArrowRight size={14} className={styles.arrow} />
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className={styles.empty}>今天没有新片，去热播榜逛逛。</p>
      )}

      <footer className={styles.foot}>
        <span>每日更新 · 不见不散</span>
        <Link to="/browse">
          全部更新
          <ArrowRight size={13} />
        </Link>
      </footer>
    </aside>
  );
}
