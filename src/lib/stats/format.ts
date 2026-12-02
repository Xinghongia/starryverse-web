/** 统计时长：不到 1 分钟、x 分钟、x 小时 y 分。 */
export function formatStatsDuration(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  if (total <= 0) return '0 分钟';
  if (total < 60) return '不到 1 分钟';
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  if (hours > 0) {
    return minutes > 0 ? `${hours} 小时 ${minutes} 分` : `${hours} 小时`;
  }
  return `${minutes} 分钟`;
}

/** 图表用分钟数。 */
export function toStatsMinutes(seconds: number): number {
  return Math.max(0, Math.round(seconds / 60));
}

export function formatStatsComparison(
  current: number,
  previous: number,
): string {
  if (previous <= 0) return current > 0 ? '新记录' : '—';
  const percent = Math.round(((current - previous) / previous) * 100);
  return `${percent >= 0 ? '+' : ''}${percent}%`;
}

export function formatStatsCount(value: number): string {
  return value.toLocaleString('zh-CN');
}
