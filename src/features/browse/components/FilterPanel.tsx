import { RotateCcw, SlidersHorizontal } from 'lucide-react';
import { useState } from 'react';
import { Button } from '../../../components/ui/Button';
import { Chip } from '../../../components/ui/Chip';
import type { FilterDimension } from '../../../lib/myuko';
import { FILTER_OPTION_LIMIT, SORT_OPTIONS } from '../constants';
import styles from './FilterPanel.module.css';

interface FilterPanelProps {
  dimensions: FilterDimension[];
  selected: Record<string, string>;
  sort: string;
  activeCount: number;
  loading: boolean;
  open: boolean;
  onToggleOpen: () => void;
  onSort: (sort: string) => void;
  onToggleFilter: (code: string, optionId: string) => void;
  onReset: () => void;
}

export function FilterPanel({
  dimensions,
  selected,
  sort,
  activeCount,
  loading,
  open,
  onToggleOpen,
  onSort,
  onToggleFilter,
  onReset,
}: FilterPanelProps) {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  return (
    <section className={styles.panel} aria-label="筛选与排序">
      <header className={styles.head}>
        <div>
          <span className={styles.eyebrow}>FILTER</span>
          <h2 className={styles.title}>筛选</h2>
        </div>
        <div className={styles.headActions}>
          {activeCount > 0 && (
            <Button
              variant="ghost"
              size="sm"
              icon={<RotateCcw size={14} />}
              onClick={onReset}
            >
              重置 {activeCount}
            </Button>
          )}
          <button
            type="button"
            className={styles.toggle}
            aria-expanded={open}
            onClick={onToggleOpen}
          >
            <SlidersHorizontal size={15} />
            筛选
            {activeCount > 0 && <span className={styles.badge}>{activeCount}</span>}
          </button>
        </div>
      </header>

      <div className={styles.body} data-open={open}>
        <div className={styles.row}>
          <span className={styles.label}>排序</span>
          <div className={styles.options}>
            {SORT_OPTIONS.map((option) => (
              <Chip
                key={option.id || 'default'}
                active={sort === option.id}
                onClick={() => onSort(option.id)}
              >
                {option.label}
              </Chip>
            ))}
          </div>
        </div>

        {loading && <div className={styles.note}>筛选项加载中…</div>}

        {!loading && dimensions.length === 0 && (
          <div className={styles.note}>当前分区没有更多筛选项</div>
        )}

        {!loading &&
          dimensions.map((dimension) => {
            const isExpanded = expanded[dimension.code] ?? false;
            const selectedId = selected[dimension.code];
            let options = isExpanded
              ? dimension.options
              : dimension.options.slice(0, FILTER_OPTION_LIMIT);
            const selectedOption = dimension.options.find(
              (option) => option.id === selectedId,
            );
            if (selectedOption && !options.some((option) => option.id === selectedId)) {
              options = [...options, selectedOption];
            }

            return (
              <div key={dimension.code} className={styles.row}>
                <span className={styles.label}>{dimension.name}</span>
                <div className={styles.options}>
                  {options.map((option) => (
                    <Chip
                      key={option.id}
                      active={selectedId === option.id}
                      onClick={() => onToggleFilter(dimension.code, option.id)}
                    >
                      {option.name}
                    </Chip>
                  ))}
                  {dimension.options.length > FILTER_OPTION_LIMIT && (
                    <button
                      type="button"
                      className={styles.more}
                      onClick={() =>
                        setExpanded((current) => ({
                          ...current,
                          [dimension.code]: !isExpanded,
                        }))
                      }
                    >
                      {isExpanded
                        ? '收起'
                        : `更多 (${dimension.options.length - FILTER_OPTION_LIMIT})`}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
      </div>
    </section>
  );
}
