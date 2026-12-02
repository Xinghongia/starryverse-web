import clsx from 'clsx';
import { ChevronLeft, ChevronRight, RotateCcw } from 'lucide-react';
import { useState } from 'react';
import styles from './CursorPagination.module.css';

export function CursorPagination({
  page,
  pageSize,
  loadedCount,
  hasMore,
  pageSizeOptions = [10, 20, 30],
  onPageChange,
  onPageSizeChange,
  disabled = false,
  note = '番茄不提供总数，页码按每页条数估算；排序只作用于当前页。',
  unit = '本',
  className,
}: {
  page: number;
  pageSize: number;
  loadedCount: number;
  hasMore: boolean;
  pageSizeOptions?: readonly number[];
  onPageChange: (page: number) => void;
  onPageSizeChange?: (size: number) => void;
  disabled?: boolean;
  note?: string;
  unit?: string;
  className?: string;
}) {
  const [jump, setJump] = useState('');
  const blocked = disabled;

  const go = (next: number) => {
    if (blocked || next < 1) return;
    if (next !== page) onPageChange(next);
  };

  const submitJump = () => {
    const parsed = Number.parseInt(jump, 10);
    if (!Number.isFinite(parsed) || parsed < 1) {
      setJump('');
      return;
    }
    go(parsed);
    setJump('');
  };

  return (
    <nav
      className={clsx(styles.pagination, className)}
      aria-label="分页"
      data-disabled={blocked || undefined}
    >
      <div className={styles.summaryBlock}>
        <span className={styles.summary}>
          第 {page} 页 · 本页 {loadedCount} {unit}
        </span>
        <span className={styles.note}>{note}</span>
      </div>

      <div className={styles.pages}>
        <button
          type="button"
          className={styles.step}
          aria-label="回到第一页"
          disabled={blocked || page <= 1}
          onClick={() => go(1)}
        >
          <RotateCcw size={14} />
        </button>
        <button
          type="button"
          className={styles.step}
          aria-label="上一页"
          disabled={blocked || page <= 1}
          onClick={() => go(page - 1)}
        >
          <ChevronLeft size={15} />
          上一页
        </button>
        <span className={styles.current}>{page}</span>
        <button
          type="button"
          className={styles.step}
          aria-label="下一页"
          disabled={blocked || !hasMore}
          onClick={() => go(page + 1)}
        >
          下一页
          <ChevronRight size={15} />
        </button>
      </div>

      <div className={styles.controls}>
        {onPageSizeChange && (
          <label className={styles.size}>
            每页
            <select
              value={pageSize}
              disabled={blocked}
              onChange={(event) => onPageSizeChange(Number(event.target.value))}
            >
              {pageSizeOptions.map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </select>
            {unit}
          </label>
        )}
        <label className={styles.jump}>
          跳至
          <input
            value={jump}
            inputMode="numeric"
            aria-label="跳至页码"
            disabled={blocked}
            onChange={(event) => setJump(event.target.value.replace(/\D/g, ''))}
            onKeyDown={(event) => {
              if (event.key === 'Enter') submitJump();
            }}
          />
          页
        </label>
        <button
          type="button"
          className={styles.go}
          disabled={blocked}
          onClick={submitJump}
        >
          GO
        </button>
      </div>
    </nav>
  );
}
