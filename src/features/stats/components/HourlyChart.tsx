import type { EChartsCoreOption } from 'echarts/core';
import { useMemo } from 'react';
import { EChart } from '../../../components/charts/EChart';
import { useStatsChartPalette } from '../../../lib/charts/stats-palette';

export function HourlyChart({
  hours,
  moduleLabel,
}: {
  hours: number[];
  moduleLabel: string;
}) {
  const palette = useStatsChartPalette();

  const option = useMemo<EChartsCoreOption>(
    () => ({
      tooltip: {
        trigger: 'axis',
        backgroundColor: palette.sheet,
        borderColor: palette.line,
        textStyle: { color: palette.ink },
        valueFormatter: (value: unknown) => `${String(value)} 分钟`,
      },
      grid: { left: 4, right: 10, top: 12, bottom: 20, containLabel: true },
      xAxis: {
        type: 'category',
        data: Array.from({ length: 24 }, (_, hour) => `${hour}时`),
        axisLine: { lineStyle: { color: palette.line } },
        axisTick: { show: false },
        axisLabel: {
          color: palette.muted,
          fontSize: 10,
          interval: 3,
        },
      },
      yAxis: {
        type: 'value',
        splitLine: { lineStyle: { color: palette.line, type: 'dashed' } },
        axisLabel: { color: palette.muted, fontSize: 10 },
      },
      series: [
        {
          type: 'bar',
          data: hours.map((seconds) => Math.round(seconds / 60)),
          itemStyle: {
            color: palette.accent,
            borderRadius: [2, 2, 0, 0],
          },
          barMaxWidth: 12,
        },
      ],
    }),
    [hours, palette],
  );

  return (
    <EChart
      option={option}
      height={240}
      ariaLabel={`${moduleLabel} 24 小时时段分布`}
    />
  );
}
