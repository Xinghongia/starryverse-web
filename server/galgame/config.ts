function envInt(
  name: string,
  fallback: number,
  min: number,
  max: number,
): number {
  const parsed = Number.parseInt(process.env[name] ?? '', 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

function normalizeBase(value: string): string {
  try {
    return new URL(value).origin + new URL(value).pathname.replace(/\/+$/, '');
  } catch {
    return 'https://www.kungal.com/api/v1';
  }
}

/** 频道默认开启；GALGAME_ENABLED=0 可整体关闭。 */
export const GALGAME_ENABLED = process.env.GALGAME_ENABLED?.trim() !== '0';
export const GALGAME_BASE = normalizeBase(
  process.env.GALGAME_BASE?.trim() || 'https://www.kungal.com/api/v1',
);
export const GALGAME_UA =
  process.env.GALGAME_UA?.trim() ||
  'StarryVerse/0.48.1 (Web; +https://github.com/Xinghongia/starryverse-web)';
export const GALGAME_TIMEOUT_MS = envInt(
  'GALGAME_TIMEOUT',
  20_000,
  3_000,
  60_000,
);

/** 上游要求低频访问，缓存是硬约束。 */
export const GALGAME_TTL = {
  list: 5 * 60_000,
  detail: 30 * 60_000,
  resources: 5 * 60_000,
  resource: 10 * 60_000,
  entity: 60 * 60_000,
  search: 3 * 60_000,
  discover: 10 * 60_000,
  comments: 2 * 60_000,
  ratings: 5 * 60_000,
  download: 60_000,
} as const;
