import { ChevronRight } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Skeleton } from '../../components/ui/Skeleton';
import { searchManga } from './api';
import { MangaGrid } from './MangaGrid';
import type { MangaItem } from './types';
import styles from './MangaSearchPreview.module.css';

export function MangaSearchPreview({ query }: { query: string }) {
  const [items, setItems] = useState<MangaItem[]>([]);
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>('loading');

  useEffect(() => {
    const value = query.trim();
    if (!value) return;
    const controller = new AbortController();
    // oxlint-disable-next-line react/set-state-in-effect
    setStatus('loading');
    void searchManga(value, 'mr', 1, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setItems(result.items.slice(0, 6));
        setStatus('success');
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setStatus('error');
      });
    return () => controller.abort();
  }, [query]);

  if (status === 'error') return null;
  if (status === 'success' && !items.length) return null;

  return (
    <section className={styles.section}>
      <header className={styles.head}>
        <div>
          <span className={styles.kicker}>MANGA</span>
          <h2>漫画结果</h2>
          <span className={styles.count}>
            {status === 'success' ? '先看前 6 部' : '正在搜索…'}
          </span>
        </div>
        <Link
          to={`/search?q=${encodeURIComponent(query)}&scope=manga`}
          className={styles.onlyLink}
        >
          只看漫画
          <ChevronRight size={14} />
        </Link>
      </header>
      {status === 'loading' ? (
        <div className={styles.skeletonGrid} aria-hidden="true">
          {Array.from({ length: 6 }, (_, index) => (
            <div key={index}>
              <Skeleton className={styles.skeletonCover} />
              <Skeleton style={{ width: '76%', height: 12, marginTop: 8 }} />
            </div>
          ))}
        </div>
      ) : (
        <MangaGrid items={items} />
      )}
    </section>
  );
}
