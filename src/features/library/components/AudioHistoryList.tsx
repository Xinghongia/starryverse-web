import { Headphones, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { formatDateTime } from '../../../lib/format/date';
import type { AudioProgress } from '../../audio/progress';
import styles from './NovelHistoryList.module.css';

function percentLabel(item: AudioProgress): string {
  if (!item.duration) return '';
  const percent = Math.round((item.position / item.duration) * 100);
  return percent > 0 ? ` · 已听 ${Math.min(percent, 100)}%` : '';
}

export function AudioHistoryList({
  items,
  onRemove,
}: {
  items: AudioProgress[];
  onRemove: (item: AudioProgress) => void;
}) {
  return (
    <div className={styles.list}>
      {items.map((item) => (
        <AudioHistoryRow key={item.bookId} item={item} onRemove={onRemove} />
      ))}
    </div>
  );
}

function AudioHistoryRow({
  item,
  onRemove,
}: {
  item: AudioProgress;
  onRemove: (item: AudioProgress) => void;
}) {
  const [imageFailed, setImageFailed] = useState(false);
  const chapterLabel = `第 ${item.index + 1} 章`;
  const meta = `听到 ${chapterLabel}${
    item.chapterTitle ? ` · ${item.chapterTitle}` : ''
  }${percentLabel(item)}`;

  return (
    <article className={styles.row}>
      <Link
        to={`/novel/${item.bookId}`}
        className={styles.cover}
        title={`查看《${item.title || '未命名听书'}》详情`}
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
          <span>{(item.title || '听').slice(0, 1)}</span>
        )}
      </Link>

      <div className={styles.info}>
        <div className={styles.head}>
          <Link
            to={`/novel/${item.bookId}`}
            className={styles.name}
            title={`查看《${item.title || '未命名听书'}》详情`}
          >
            {item.title || '未命名听书'}
          </Link>
        </div>
        <p className={styles.meta}>{meta}</p>
      </div>

      <span className={styles.time}>{formatDateTime(item.updatedAt)}</span>

      <Link
        to={`/novel/${item.bookId}/listen`}
        className={styles.continue}
        aria-label={`继续收听《${item.title || '未命名听书'}》`}
      >
        <Headphones size={15} />
        <span>继续听</span>
      </Link>

      <button
        type="button"
        className={styles.remove}
        onClick={() => onRemove(item)}
        aria-label={`删除《${item.title || '未命名听书'}》的收听记录`}
        title="删除这条记录"
      >
        <Trash2 size={14} />
      </button>
    </article>
  );
}
