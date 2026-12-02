import { Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { ShelfItem } from '../../../lib/shelf/shelf';
import type { LightNovelProgress } from '../../lightnovel/progress';
import styles from './NovelShelfGrid.module.css';

export interface LightNovelShelfEntry {
  item: ShelfItem;
  progress: LightNovelProgress | null;
}

export function LightNovelShelfGrid({
  entries,
  onRemove,
  removeLabel = '移出',
}: {
  entries: LightNovelShelfEntry[];
  onRemove: (item: ShelfItem) => void;
  removeLabel?: string;
}) {
  return (
    <div className={styles.grid}>
      {entries.map(({ item, progress }) => (
        <LightNovelShelfCard
          key={item.id}
          item={item}
          progress={progress}
          onRemove={onRemove}
          removeLabel={removeLabel}
        />
      ))}
    </div>
  );
}

function LightNovelShelfCard({
  item,
  progress,
  onRemove,
  removeLabel,
}: {
  item: ShelfItem;
  progress: LightNovelProgress | null;
  onRemove: (item: ShelfItem) => void;
  removeLabel: string;
}) {
  const [imageFailed, setImageFailed] = useState(false);
  const detailHref = `/lightnovel/${item.id}`;
  const readerHref = progress
    ? `/lightnovel/${item.id}/read/${progress.chapterId}`
    : detailHref;
  const progressLabel = progress
    ? `第 ${progress.index + 1} 章 · ${Math.round(progress.fraction * 100)}%`
    : '未开始';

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
          {progress?.chapterTitle || '还没有阅读进度'}
        </p>
        <div className={styles.actions}>
          <Link to={readerHref} className={styles.continue}>
            {progress ? '继续读' : '去阅读'}
          </Link>
          <button
            type="button"
            className={styles.remove}
            onClick={() => onRemove(item)}
            aria-label={`把《${item.title}》移出书架`}
            title="移出书架"
          >
            <Trash2 size={12} />
            {removeLabel}
          </button>
        </div>
      </div>
    </article>
  );
}
