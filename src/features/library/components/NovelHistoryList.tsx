import { BookOpen, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { formatDateTime } from '../../../lib/format/date';
import type { NovelProgressEntry } from '../../novel/progress';
import styles from './NovelHistoryList.module.css';

export function NovelHistoryList({
  items,
  onRemove,
}: {
  items: NovelProgressEntry[];
  onRemove: (item: NovelProgressEntry) => void;
}) {
  return (
    <div className={styles.list}>
      {items.map((item) => (
        <NovelHistoryRow key={item.bookId} item={item} onRemove={onRemove} />
      ))}
    </div>
  );
}

function NovelHistoryRow({
  item,
  onRemove,
}: {
  item: NovelProgressEntry;
  onRemove: (item: NovelProgressEntry) => void;
}) {
  const [imageFailed, setImageFailed] = useState(false);
  const chapterLabel = `第 ${item.index + 1} 章`;
  const meta =
    item.chapterTitle && item.chapterTitle !== chapterLabel
      ? `读到 ${chapterLabel} · ${item.chapterTitle}`
      : `读到 ${chapterLabel}`;
  const readerHref = `/novel/${item.bookId}/read/${item.chapterId}`;

  return (
    <article className={styles.row}>
      <Link
        to={`/novel/${item.bookId}`}
        className={styles.cover}
        title={`查看《${item.bookTitle || '未命名小说'}》详情`}
      >
        {item.cover && !imageFailed ? (
          <img
            src={item.cover}
            alt=""
            loading="lazy"
            decoding="async"
            onError={() => setImageFailed(true)}
          />
        ) : (
          <span>{(item.bookTitle || '书').slice(0, 1)}</span>
        )}
      </Link>

      <div className={styles.info}>
        <div className={styles.head}>
          <Link
            to={`/novel/${item.bookId}`}
            className={styles.name}
            title={`查看《${item.bookTitle || '未命名小说'}》详情`}
          >
            {item.bookTitle || '未命名小说'}
          </Link>
        </div>
        <p className={styles.meta}>{meta}</p>
      </div>

      <span className={styles.time}>{formatDateTime(item.updatedAt)}</span>

      <Link
        to={readerHref}
        className={styles.continue}
        aria-label={`继续阅读《${item.bookTitle || '未命名小说'}》`}
      >
        <BookOpen size={15} />
        <span>继续读</span>
      </Link>

      <button
        type="button"
        className={styles.remove}
        onClick={() => onRemove(item)}
        aria-label={`删除《${item.bookTitle || '未命名小说'}》的阅读记录`}
        title="删除这条记录"
      >
        <Trash2 size={14} />
      </button>
    </article>
  );
}
