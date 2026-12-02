import { BookOpen, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { formatDateTime } from '../../../lib/format/date';
import type { LightNovelProgressEntry } from '../../lightnovel/progress';
import styles from './NovelHistoryList.module.css';

export function LightNovelHistoryList({
  items,
  onRemove,
}: {
  items: LightNovelProgressEntry[];
  onRemove: (item: LightNovelProgressEntry) => void;
}) {
  return (
    <div className={styles.list}>
      {items.map((item) => (
        <LightNovelHistoryRow
          key={item.aid}
          item={item}
          onRemove={onRemove}
        />
      ))}
    </div>
  );
}

function LightNovelHistoryRow({
  item,
  onRemove,
}: {
  item: LightNovelProgressEntry;
  onRemove: (item: LightNovelProgressEntry) => void;
}) {
  const [imageFailed, setImageFailed] = useState(false);
  const chapterLabel = `第 ${item.index + 1} 章`;
  const meta =
    item.chapterTitle && item.chapterTitle !== chapterLabel
      ? `读到 ${chapterLabel} · ${item.chapterTitle}`
      : `读到 ${chapterLabel}`;
  const readerHref = `/lightnovel/${item.aid}/read/${item.chapterId}`;
  const title = item.bookTitle || '未命名轻小说';

  return (
    <article className={styles.row}>
      <Link
        to={`/lightnovel/${item.aid}`}
        className={styles.cover}
        title={`查看《${title}》详情`}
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
          <span>{title.slice(0, 1)}</span>
        )}
      </Link>

      <div className={styles.info}>
        <div className={styles.head}>
          <Link
            to={`/lightnovel/${item.aid}`}
            className={styles.name}
            title={`查看《${title}》详情`}
          >
            {title}
          </Link>
        </div>
        <p className={styles.meta}>{meta}</p>
      </div>

      <span className={styles.time}>{formatDateTime(item.updatedAt)}</span>

      <Link
        to={readerHref}
        className={styles.continue}
        aria-label={`继续阅读《${title}》`}
      >
        <BookOpen size={15} />
        <span>继续读</span>
      </Link>

      <button
        type="button"
        className={styles.remove}
        onClick={() => onRemove(item)}
        aria-label={`删除《${title}》的阅读记录`}
        title="删除这条记录"
      >
        <Trash2 size={14} />
      </button>
    </article>
  );
}
