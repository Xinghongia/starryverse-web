import { Sparkles } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import motion from '../../components/motion/Stagger.module.css';
import { staggerStyle } from '../../components/motion/stagger';
import type { FanqieAudioRankEntry } from '../../lib/fanqie/types';
import { NovelBookCard } from '../novel/NovelBookGrid';
import styles from './AudioRankGrid.module.css';

export function AudioRankGrid({
  entries,
  extras = [],
  onMissing,
}: {
  entries: FanqieAudioRankEntry[];
  /** 补位书不参与排名，只用来把最后一行排满。 */
  extras?: FanqieAudioRankEntry[];
  onMissing?: (missing: number) => void;
}) {
  const gridRef = useRef<HTMLDivElement>(null);
  const [columns, setColumns] = useState(0);

  useEffect(() => {
    const node = gridRef.current;
    if (!node) return;
    const measure = () => {
      const template = getComputedStyle(node).gridTemplateColumns;
      const count = template
        .split(' ')
        .map((track) => track.trim())
        .filter(Boolean).length;
      if (count > 0) setColumns(count);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const total = entries.length + extras.length;
  const missing =
    columns > 0 && total > 0 ? (columns - (total % columns)) % columns : 0;

  useEffect(() => {
    if (missing > 0) onMissing?.(missing);
  }, [missing, onMissing]);

  return (
    <div ref={gridRef} className={styles.grid}>
      {entries.map((entry, index) => (
        <div
          key={entry.id}
          className={`${styles.item} ${motion.item}`}
          style={staggerStyle(index)}
        >
          <span className={styles.rank} data-top={entry.position <= 3}>
            {entry.position}
          </span>
          <NovelBookCard book={entry} />
        </div>
      ))}
      {extras.map((entry, index) => (
        <div
          key={`extra-${entry.id}`}
          className={`${styles.item} ${motion.item}`}
          style={staggerStyle(entries.length + index)}
        >
          <span className={styles.extra} title="补位推荐">
            <Sparkles size={10} />
            荐
          </span>
          <NovelBookCard book={entry} />
        </div>
      ))}
    </div>
  );
}
