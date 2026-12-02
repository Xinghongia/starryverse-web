import { Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { ShelfItem } from '../../../lib/shelf/shelf';
import styles from './NovelShelfGrid.module.css';

/** 阅读进度和听书进度都满足这个最小形状。 */
export interface ShelfProgress {
  chapterId: string;
  chapterTitle: string;
  index: number;
  updatedAt: number;
}

export interface ShelfEntry {
  item: ShelfItem;
  progress: ShelfProgress | null;
}

export function NovelShelfGrid({
  entries,
  onRemove,
  mode = 'read',
}: {
  entries: ShelfEntry[];
  onRemove: (item: ShelfItem) => void;
  mode?: 'read' | 'listen';
}) {
  return (
    <div className={styles.grid}>
      {entries.map(({ item, progress }) => (
        <ShelfCard
          key={item.id}
          item={item}
          progress={progress}
          onRemove={onRemove}
          mode={mode}
        />
      ))}
    </div>
  );
}

function ShelfCard({
  item,
  progress,
  onRemove,
  mode,
}: {
  item: ShelfItem;
  progress: ShelfProgress | null;
  onRemove: (item: ShelfItem) => void;
  mode: 'read' | 'listen';
}) {
  const [imageFailed, setImageFailed] = useState(false);
  const detailHref = `/novel/${item.id}`;
  const readerHref = progress
    ? mode === 'listen'
      ? `/novel/${item.id}/listen`
      : `/novel/${item.id}/read/${progress.chapterId}`
    : detailHref;
  const progressLabel = progress ? `第 ${progress.index + 1} 章` : '未开始';
  const continueLabel = progress
    ? mode === 'listen'
      ? '继续听'
      : '继续读'
    : mode === 'listen'
      ? '去听书'
      : '去阅读';

  return (
    <article className={styles.card}>
      <Link
        to={detailHref}
        className={styles.cover}
        title={`查看《${item.title}》详情`}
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
          <span className={styles.coverLetter}>{item.title.slice(0, 1)}</span>
        )}
        <span className={styles.progressBadge}>{progressLabel}</span>
      </Link>

      <div className={styles.body}>
        <Link
          to={detailHref}
          className={styles.title}
          title={`查看《${item.title}》详情`}
        >
          {item.title}
        </Link>
        <p className={styles.author}>
          <span>{item.author || '佚名'}</span>
          {item.category && <span>· {item.category}</span>}
        </p>
        <p className={styles.chapter}>
          {progress?.chapterTitle ||
            (mode === 'listen' ? '还没有收听进度' : '还没有阅读进度')}
        </p>
        <div className={styles.actions}>
          <Link to={readerHref} className={styles.continue}>
            {continueLabel}
          </Link>
          <button
            type="button"
            className={styles.remove}
            onClick={() => onRemove(item)}
            aria-label={`把《${item.title}》移出书架`}
            title="移出书架"
          >
            <Trash2 size={12} />
            移出
          </button>
        </div>
      </div>
    </article>
  );
}
