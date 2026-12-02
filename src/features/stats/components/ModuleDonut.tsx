import type { EChartsCoreOption } from 'echarts/core';
import { useMemo } from 'react';
import { EChart } from '../../../components/charts/EChart';
import { useStatsChartPalette } from '../../../lib/charts/stats-palette';
import { formatStatsDuration } from '../../../lib/stats/format';
import {
  STATS_MODULE_LABELS,
  type StatsModule,
  type StatsSummary,
} from '../../../lib/stats/types';
import styles from '../StatsPage.module.css';

export function ModuleDonut({
  summary,
  activeModule,
  onSelectModule,
}: {
  summary: StatsSummary;
  activeModule: StatsModule | null;
  onSelectModule?: (module: StatsModule | null) => void;
}) {
  const palette = useStatsChartPalette();
  const totalSeconds = activeModule
    ? (summary.modules.find((item) => item.module === activeModule)
        ?.seconds ?? 0)
    : summary.totalSeconds;
  const centerLabel = activeModule
    ? STATS_MODULE_LABELS[activeModule]
    : '总时长';

  const option = useMemo<EChartsCoreOption>(() => {
    const data = summary.modules.map((item) => ({
      module: item.module,
      name: STATS_MODULE_LABELS[item.module],
      value: Math.max(1, Math.round(item.seconds / 60)),
      itemStyle: { color: palette.modules[item.module] },
      selected: item.module === activeModule,
    }));

    return {
      tooltip: {
        trigger: 'item',
        backgroundColor: palette.sheet,
        borderColor: palette.line,
        textStyle: { color: palette.ink },
        formatter: '{b}: {c} 分钟（{d}%）',
      },
      legend: {
        bottom: 0,
        icon: 'circle',
        itemWidth: 7,
        itemHeight: 7,
        textStyle: { color: palette.muted, fontSize: 11 },
      },
      series: [
        {
          type: 'pie',
          radius: ['56%', '74%'],
          center: ['50%', '43%'],
          selectedMode: activeModule ? 'single' : false,
          selectedOffset: 5,
          itemStyle: {
            borderColor: palette.sheet,
            borderWidth: 2,
            borderRadius: 4,
          },
          label: { show: false },
          labelLine: { show: false },
          emphasis: { scale: true, scaleSize: 4 },
          data,
        },
      ],
    };
  }, [summary, palette, activeModule]);

  return (
    <div className={styles.donutWrap}>
      <EChart
        option={option}
        height={300}
        ariaLabel="模块时长占比"
        onClick={(params) => {
          const data = (params as { data?: { module?: StatsModule } }).data;
          if (!data?.module) return;
          onSelectModule?.(
            data.module === activeModule ? null : data.module,
          );
        }}
      />
      <div className={styles.donutCenter} aria-hidden="true">
        <strong>{formatStatsDuration(totalSeconds)}</strong>
        <span>{centerLabel}</span>
      </div>
    </div>
  );
}
