import { Star } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import motion from '../../components/motion/Stagger.module.css';
import { staggerStyle } from '../../components/motion/stagger';
import { Badge } from '../../components/ui/Badge';
import { formatPlayCount, formatScore } from '../../lib/format/number';
import styles from './NovelBookGrid.module.css';

export interface NovelGridBook {
  id: string;
  title: string;
  author: string;
  cover: string;
  category: string;
  creationStatus: number;
  wordNumber: number;
  score: string;
  rankScore?: string;
  subInfo?: string;
  isAudio?: boolean;
}

function statusLabel(status: number): string {
  if (status === 0) return '完结';
  if (status === 1) return '连载中';
  if (status === 4) return '停更';
  return '';
}

export function NovelBookCard({ book }: { book: NovelGridBook }) {
  const [failed, setFailed] = useState(false);
  const score = formatScore(Number(book.score));
  const words = formatPlayCount(book.wordNumber);
  const fallbackMeta = !words && book.subInfo ? book.subInfo : '';
  const status = statusLabel(book.creationStatus);
  return (
    <Link to={`/novel/${book.id}`} className={styles.card}>
      <div className={styles.cover}>
        {book.cover && !failed ? (
          <img
            src={book.cover}
            alt=""
            loading="lazy"
            onError={() => setFailed(true)}
          />
        ) : (
          <span className={styles.coverLetter}>{book.title.slice(0, 1)}</span>
        )}
        {score && (
          <span className={styles.score}>
            <Star size={8} fill="currentColor" aria-hidden="true" />
            {score}
          </span>
        )}
        {words ? (
          <span className={styles.coverWords}>{words}字</span>
        ) : (
          book.isAudio && <span className={styles.coverWords}>听书</span>
        )}
      </div>
      <div className={styles.body}>
        <h3>{book.title}</h3>
        <p className={styles.author}>
          <span className={styles.authorName}>{book.author || '佚名'}</span>
          {(words || fallbackMeta) && (
            <span className={styles.words}>
              {words ? `${words}字` : fallbackMeta}
            </span>
          )}
        </p>
        <div className={styles.badges}>
          {book.category && <Badge>{book.category}</Badge>}
          {book.isAudio && <Badge tone="gold">听书</Badge>}
          {status && (
            <Badge tone={book.creationStatus === 0 ? 'sakura' : 'accent'}>
              {status}
            </Badge>
          )}
        </div>
      </div>
    </Link>
  );
}

export function NovelBookGrid({
  books,
  fill = true,
  fitRows = false,
  onMissing,
}: {
  books: NovelGridBook[];
  fill?: boolean;
  /** 首页预览区用：按当前列数裁掉末尾不足一行的书，避免最后一行缺角。 */
  fitRows?: boolean;
  onMissing?: (missing: number) => void;
}) {
  const gridRef = useRef<HTMLDivElement>(null);
  const [columns, setColumns] = useState(0);

  useLayoutEffect(() => {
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

  const remainder =
    fitRows && columns > 1 && books.length > columns
      ? books.length % columns
      : 0;
  const visibleBooks = remainder
    ? books.slice(0, books.length - remainder)
    : books;

  const missing =
    fill && columns > 0 && visibleBooks.length > 0
      ? (columns - (visibleBooks.length % columns)) % columns
      : 0;

  useEffect(() => {
    if (missing > 0) onMissing?.(missing);
  }, [missing, onMissing]);

  return (
    <div ref={gridRef} className={styles.grid}>
      {visibleBooks.map((book, index) => (
        <div
          key={book.id}
          className={motion.item}
          style={staggerStyle(index)}
        >
          <NovelBookCard book={book} />
        </div>
      ))}
    </div>
  );
}
