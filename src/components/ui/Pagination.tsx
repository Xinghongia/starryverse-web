import clsx from 'clsx';
import {
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
} from 'lucide-react';
import { useState } from 'react';
import {
  clampPage,
  pageWindow,
} from '../../features/search/pagination';
import styles from './Pagination.module.css';

export function Pagination({
  page,
  pageSize,
  total,
  pageSizeOptions = [20, 30, 50],
  onPageChange,
  onPageSizeChange,
  disabled = false,
  unit = '条',
  className,
}: {
  page: number;
  pageSize: number;
  total: number;
  pageSizeOptions?: readonly number[];
  onPageChange: (page: number) => void;
  onPageSizeChange?: (size: number) => void;
  disabled?: boolean;
  unit?: string;
  className?: string;
}) {
  const [jump, setJump] = useState('');
  const pages = total > 0 ? Math.max(1, Math.ceil(total / pageSize)) : 0;
  const current = pages > 0 ? clampPage(page, pages) : 1;
  const tokens = pageWindow(current, pages);
  const blocked = disabled || pages <= 0;

  const go = (next: number) => {
    if (blocked) return;
    const target = clampPage(next, pages);
    if (target !== current) onPageChange(target);
  };

  const submitJump = () => {
    const parsed = Number.parseInt(jump, 10);
    if (!Number.isFinite(parsed)) {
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
      <span className={styles.summary}>
        共 {total.toLocaleString('zh-CN')} {unit}
        {pages > 0 && (
          <>
            {' · '}第 {current} / {pages} 页
          </>
        )}
      </span>

      <div className={styles.pages}>
        <button
          type="button"
          className={styles.step}
          aria-label="首页"
          disabled={blocked || current <= 1}
          onClick={() => go(1)}
        >
          <ChevronsLeft size={15} />
        </button>
        <button
          type="button"
          className={styles.step}
          aria-label="上一页"
          disabled={blocked || current <= 1}
          onClick={() => go(current - 1)}
        >
          <ChevronLeft size={15} />
        </button>

        {tokens.map((token, index) =>
          token === 'ellipsis' ? (
            <span key={`e-${index}`} className={styles.ellipsis}>
              …
            </span>
          ) : (
            <button
              key={token}
              type="button"
              className={clsx(styles.page, token === current && styles.current)}
              aria-current={token === current ? 'page' : undefined}
              disabled={blocked}
              onClick={() => go(token)}
            >
              {token}
            </button>
          ),
        )}

        <button
          type="button"
          className={styles.step}
          aria-label="下一页"
          disabled={blocked || current >= pages}
          onClick={() => go(current + 1)}
        >
          <ChevronRight size={15} />
        </button>
        <button
          type="button"
          className={styles.step}
          aria-label="末页"
          disabled={blocked || current >= pages}
          onClick={() => go(pages)}
        >
          <ChevronsRight size={15} />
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
            条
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
