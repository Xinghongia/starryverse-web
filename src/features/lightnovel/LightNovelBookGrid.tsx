import { Sparkles } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import motion from '../../components/motion/Stagger.module.css';
import { staggerStyle } from '../../components/motion/stagger';
import { Badge } from '../../components/ui/Badge';
import novelStyles from '../novel/NovelBookGrid.module.css';
import { formatLightNovelWordCount } from './format';
import { missingSlots } from './grid';
import type { LightNovelBook } from './types';

export function LightNovelBookCard({ book }: { book: LightNovelBook }) {
  const [failed, setFailed] = useState(false);
  const status = book.status === '已完结' ? '完结' : book.status;
  return (
    <Link to={`/lightnovel/${book.aid}`} className={novelStyles.card}>
      <div className={novelStyles.cover}>
        {book.cover && !failed ? (
          <img
            src={book.cover}
            alt=""
            loading="lazy"
            onError={() => setFailed(true)}
          />
        ) : (
          <span className={novelStyles.coverLetter}>
            {book.title.slice(0, 1)}
          </span>
        )}
        {book.wordCount && (
          <span className={novelStyles.coverWords}>
            {formatLightNovelWordCount(book.wordCount)}
          </span>
        )}
        {book.anime && (
          <span className={novelStyles.score}>
            <Sparkles size={8} fill="currentColor" aria-hidden="true" />
            动画化
          </span>
        )}
      </div>
      <div className={novelStyles.body}>
        <h3>{book.title}</h3>
        <p className={novelStyles.author}>
          <span className={novelStyles.authorName}>
            {book.author || '佚名'}
          </span>
          {book.updated && (
            <span className={novelStyles.words}>{book.updated}</span>
          )}
        </p>
        <div className={novelStyles.badges}>
          {book.category && <Badge>{book.category}</Badge>}
          {status && (
            <Badge tone={book.status === '已完结' ? 'ink' : 'accent'}>
              {status}
            </Badge>
          )}
        </div>
      </div>
    </Link>
  );
}

export function LightNovelBookGrid({
  books,
  fill = true,
  minRows = 0,
  onMissing,
}: {
  books: LightNovelBook[];
  fill?: boolean;
  /** 至少铺满几行；首页区块用 3 行，PC 一行 8 本即 24 本。 */
  minRows?: number;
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

  const missing =
    fill && columns > 0 ? missingSlots(books.length, columns, minRows) : 0;

  useEffect(() => {
    if (missing > 0) onMissing?.(missing);
  }, [missing, onMissing]);

  return (
    <div ref={gridRef} className={novelStyles.grid}>
      {books.map((book, index) => (
        <div
          key={book.aid}
          className={motion.item}
          style={staggerStyle(index)}
        >
          <LightNovelBookCard book={book} />
        </div>
      ))}
    </div>
  );
}
