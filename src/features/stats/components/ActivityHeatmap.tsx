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

export function ActivityHeatmap({
  summary,
  module,
}: {
  summary: StatsSummary;
  module: StatsModule | null;
}) {
  const palette = useStatsChartPalette();
  const label = module ? STATS_MODULE_LABELS[module] : '全部';

  const option = useMemo<EChartsCoreOption>(() => {
    const data = summary.daily
      .map((point) => [
        point.day,
        Math.round(
          (module ? (point.modules[module] ?? 0) : point.seconds) / 60,
        ),
      ])
      .filter((item) => Number(item[1]) > 0);
    const max = Math.max(
      10,
      ...data.map((item) => Number(item[1]) || 0),
    );
    const best = data.reduce<{ day: string; minutes: number } | null>(
      (top, item) => {
        const minutes = Number(item[1]) || 0;
        if (!top || minutes > top.minutes) {
          return { day: String(item[0]), minutes };
        }
        return top;
      },
      null,
    );

    return {
      tooltip: {
        backgroundColor: palette.sheet,
        borderColor: palette.line,
        textStyle: { color: palette.ink },
        formatter: (params: unknown) => {
          const value = (params as { value?: [string, number] }).value;
          if (!value) return '';
          return `${value[0]}<br/>${label} · ${formatStatsDuration(value[1] * 60)}`;
        },
      },
      visualMap: {
        min: 1,
        max,
        orient: 'horizontal',
        left: 'center',
        bottom: 0,
        itemWidth: 12,
        itemHeight: 90,
        calculable: false,
        text: ['多', '少'],
        textStyle: { color: palette.muted, fontSize: 10 },
        inRange: { color: palette.heat },
      },
      calendar: {
        top: 28,
        left: 34,
        right: 16,
        bottom: 48,
        range: [summary.from, summary.to],
        cellSize: ['auto', 13],
        splitLine: { show: false },
        itemStyle: {
          color: palette.heatEmpty,
          borderColor: palette.sheet,
          borderWidth: 2,
        },
        yearLabel: { show: false },
        dayLabel: {
          color: palette.muted,
          fontSize: 9,
          firstDay: 1,
          nameMap: 'ZH',
        },
        monthLabel: {
          color: palette.muted,
          fontSize: 10,
          nameMap: 'ZH',
        },
      },
      series: [
        {
          type: 'heatmap',
          coordinateSystem: 'calendar',
          data,
          itemStyle: { borderRadius: 2 },
        },
        {
          type: 'scatter',
          coordinateSystem: 'calendar',
          symbol: 'star',
          symbolSize: 11,
          itemStyle: {
            color: palette.gold,
            borderColor: palette.sheet,
            borderWidth: 1,
          },
          silent: true,
          z: 3,
          data: best ? [[best.day, best.minutes]] : [],
        },
      ],
    };
  }, [summary, palette, module, label]);

  return (
    <EChart
      option={option}
      height={200}
      ariaLabel={`${label}年度活跃星图`}
    />
  );
}
