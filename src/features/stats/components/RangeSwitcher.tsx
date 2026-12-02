import clsx from 'clsx';
import { Check } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  isStatsDay,
  statsAddDays,
  statsDayDiff,
  statsToday,
} from '../../../lib/stats/date';
import {
  STATS_RANGE_OPTIONS,
  type StatsRangeKey,
} from '../hooks/useStatsData';
import styles from '../StatsPage.module.css';

export function RangeSwitcher({
  value,
  from,
  to,
  onSelect,
  onApplyCustom,
}: {
  value: StatsRangeKey;
  from: string;
  to: string;
  onSelect: (value: StatsRangeKey) => void;
  onApplyCustom: (from: string, to: string) => void;
}) {
  const [draftFrom, setDraftFrom] = useState(from);
  const [draftTo, setDraftTo] = useState(to);

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect
    setDraftFrom(from);
    // oxlint-disable-next-line react/set-state-in-effect
    setDraftTo(to);
  }, [from, to]);

  const today = statsToday();
  const min = statsAddDays(today, -399);
  const span =
    isStatsDay(draftFrom) && isStatsDay(draftTo)
      ? statsDayDiff(draftFrom, draftTo)
      : -1;
  const valid = span >= 0 && span <= 399;

  return (
    <div className={styles.rangeWrap}>
      <div className={styles.tabs} role="tablist" aria-label="统计时间范围">
        {STATS_RANGE_OPTIONS.map((option) => (
          <button
            key={option.key}
            type="button"
            role="tab"
            aria-selected={option.key === value}
            className={clsx(
              styles.tab,
              option.key === value && styles.tabActive,
            )}
            onClick={() => onSelect(option.key)}
          >
            {option.label}
          </button>
        ))}
      </div>

      {value === 'custom' && (
        <div className={styles.customRange}>
          <label>
            <span>从</span>
            <input
              type="date"
              value={draftFrom}
              min={min}
              max={today}
              onChange={(event) => setDraftFrom(event.target.value)}
            />
          </label>
          <span className={styles.customDash}>—</span>
          <label>
            <span>到</span>
            <input
              type="date"
              value={draftTo}
              min={min}
              max={today}
              onChange={(event) => setDraftTo(event.target.value)}
            />
          </label>
          <button
            type="button"
            className={styles.applyButton}
            disabled={!valid}
            onClick={() => onApplyCustom(draftFrom, draftTo)}
          >
            <Check size={13} />
            应用
          </button>
          {!valid && (
            <span className={styles.customHint}>最多 400 天</span>
          )}
        </div>
      )}
    </div>
  );
}
