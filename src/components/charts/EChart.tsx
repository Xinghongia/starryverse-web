import type { EChartsCoreOption } from 'echarts/core';
import { useEffect, useRef } from 'react';
import { echarts } from '../../lib/charts/echarts';

type ChartInstance = ReturnType<typeof echarts.init>;

export function EChart({
  option,
  height = 300,
  ariaLabel,
  onClick,
}: {
  option: EChartsCoreOption;
  height?: number | string;
  ariaLabel?: string;
  onClick?: (params: unknown) => void;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<ChartInstance | null>(null);
  const clickRef = useRef(onClick);

  useEffect(() => {
    clickRef.current = onClick;
  }, [onClick]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const chart = echarts.init(host, undefined, { renderer: 'canvas' });
    chartRef.current = chart;
    const handleClick = (params: unknown) => clickRef.current?.(params);
    chart.on('click', handleClick);
    const observer = new ResizeObserver(() => chart.resize());
    observer.observe(host);
    return () => {
      chart.off('click', handleClick);
      observer.disconnect();
      chart.dispose();
      chartRef.current = null;
    };
  }, []);

  useEffect(() => {
    chartRef.current?.setOption(option, { notMerge: true });
  }, [option]);

  return (
    <div
      ref={hostRef}
      style={{ width: '100%', height }}
      role="img"
      aria-label={ariaLabel}
    />
  );
}
