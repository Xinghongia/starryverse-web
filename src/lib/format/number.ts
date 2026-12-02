export function formatPlayCount(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return '';
  if (value >= 100_000_000) return `${(value / 100_000_000).toFixed(1)}亿`;
  if (value >= 10_000) return `${(value / 10_000).toFixed(1)}万`;
  return String(value);
}

export function formatScore(value: number): string {
  return Number.isFinite(value) && value > 0 ? value.toFixed(1) : '';
}

export function formatEpisode(value: number): string {
  return Number.isFinite(value) && value > 0 ? `更新至 ${value} 话` : '';
}
