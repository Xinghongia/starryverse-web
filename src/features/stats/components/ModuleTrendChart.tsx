import type { EChartsCoreOption } from 'echarts/core';
import { useMemo } from 'react';
import { EChart } from '../../../components/charts/EChart';
import { useStatsChartPalette } from '../../../lib/charts/stats-palette';
import {
  STATS_MODULES,
  STATS_MODULE_LABELS,
  type StatsModule,
  type StatsSummary,
} from '../../../lib/stats/types';

export function ModuleTrendChart({
  summary,
  module,
}: {
  summary: StatsSummary;
  module: StatsModule | null;
}) {
  const palette = useStatsChartPalette();

  const option = useMemo<EChartsCoreOption>(() => {
    const days = summary.daily.map((point) => point.day.slice(5));
    const series = module
      ? [
          {
            name: STATS_MODULE_LABELS[module],
            type: 'line' as const,
            smooth: true,
            symbol: 'none',
            areaStyle: {
              color: {
                type: 'linear' as const,
                x: 0,
                y: 0,
                x2: 0,
                y2: 1,
                colorStops: [
                  {
                    offset: 0,
                    color: `${palette.modules[module]}2e`,
                  },
                  {
                    offset: 1,
                    color: `${palette.modules[module]}00`,
                  },
                ],
              },
            },
            lineStyle: { width: 2, color: palette.modules[module] },
            itemStyle: { color: palette.modules[module] },
            data: summary.daily.map((point) =>
              Math.round((point.modules[module] ?? 0) / 60),
            ),
          },
        ]
      : STATS_MODULES.flatMap((item) => {
          const data = summary.daily.map((point) =>
            Math.round((point.modules[item] ?? 0) / 60),
          );
          if (!data.some((value) => value > 0)) return [];
          return [
            {
              name: STATS_MODULE_LABELS[item],
              type: 'line' as const,
              stack: 'total',
              smooth: true,
              symbol: 'none',
              areaStyle: { opacity: 0.12 },
              lineStyle: { width: 1.3 },
              itemStyle: { color: palette.modules[item] },
              emphasis: { focus: 'series' as const },
              data,
            },
          ];
        });

    return {
      color: STATS_MODULES.map((item) => palette.modules[item]),
      tooltip: {
        trigger: 'axis',
        backgroundColor: palette.sheet,
        borderColor: palette.line,
        textStyle: { color: palette.ink },
        valueFormatter: (value: unknown) => `${String(value)} 分钟`,
      },
      legend: module
        ? { show: false }
        : {
            type: 'scroll',
            bottom: 0,
            icon: 'circle',
            itemWidth: 8,
            itemHeight: 8,
            textStyle: { color: palette.muted, fontSize: 11 },
          },
      grid: {
        left: 4,
        right: 12,
        top: 16,
        bottom: module ? 20 : 42,
        containLabel: true,
      },
      xAxis: {
        type: 'category',
        boundaryGap: false,
        data: days,
        axisLine: { lineStyle: { color: palette.line } },
        axisTick: { show: false },
        axisLabel: {
          color: palette.muted,
          fontSize: 10,
          hideOverlap: true,
        },
      },
      yAxis: {
        type: 'value',
        name: '分钟',
        nameTextStyle: { color: palette.muted, fontSize: 10 },
        splitLine: {
          lineStyle: { color: palette.line, type: 'dashed' },
        },
        axisLabel: { color: palette.muted, fontSize: 10 },
      },
      series,
    };
  }, [summary, palette, module]);

  return (
    <EChart
      option={option}
      height={300}
      ariaLabel={
        module
          ? `${STATS_MODULE_LABELS[module]}时长趋势`
          : '各模块时长趋势'
      }
    />
  );
}
