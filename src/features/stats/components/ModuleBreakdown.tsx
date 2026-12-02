import { useStatsChartPalette } from '../../../lib/charts/stats-palette';
import { formatStatsDuration } from '../../../lib/stats/format';
import {
  STATS_MODULES,
  STATS_MODULE_LABELS,
  type StatsModule,
  type StatsSummary,
} from '../../../lib/stats/types';
import styles from '../StatsPage.module.css';

export function ModuleBreakdown({
  summary,
  activeModule,
  onSelect,
}: {
  summary: StatsSummary;
  activeModule: StatsModule | 'all';
  onSelect: (module: StatsModule | 'all') => void;
}) {
  const palette = useStatsChartPalette();
  const totals = STATS_MODULES.map((module) => {
    const item = summary.modules.find((entry) => entry.module === module);
    const activeDays = summary.daily.filter(
      (point) => (point.modules[module] ?? 0) >= 60,
    ).length;
    return {
      module,
      seconds: item?.seconds ?? 0,
      works: item?.works ?? 0,
      activeDays,
    };
  });

  return (
    <div className={styles.moduleTable}>
      <div className={styles.moduleHeader} aria-hidden="true">
        <span>模块</span>
        <span>时长</span>
        <span>作品</span>
        <span>活跃日</span>
      </div>

      <button
        type="button"
        className={styles.moduleRow}
        data-active={activeModule === 'all'}
        onClick={() => onSelect('all')}
      >
        <span className={styles.moduleName}>
          <i
            className={styles.moduleDot}
            style={{ background: palette.accent }}
          />
          全部模块
        </span>
        <span className={styles.moduleValue}>
          {formatStatsDuration(summary.totalSeconds)}
        </span>
        <span className={styles.moduleValue}>{summary.workCount}</span>
        <span className={styles.moduleValue}>{summary.activeDays}</span>
      </button>

      {totals.map((item) => (
        <button
          key={item.module}
          type="button"
          className={styles.moduleRow}
          data-active={activeModule === item.module}
          onClick={() => onSelect(item.module)}
        >
          <span className={styles.moduleName}>
            <i
              className={styles.moduleDot}
              style={{ background: palette.modules[item.module] }}
            />
            {STATS_MODULE_LABELS[item.module]}
          </span>
          <span className={styles.moduleValue}>
            {formatStatsDuration(item.seconds)}
          </span>
          <span className={styles.moduleValue}>{item.works}</span>
          <span className={styles.moduleValue}>{item.activeDays}</span>
        </button>
      ))}
    </div>
  );
}
