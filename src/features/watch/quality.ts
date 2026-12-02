import type { QualityOption } from '../../lib/myuko';

function qualityRank(quality: QualityOption): number {
  const text = `${quality.code} ${quality.label}`.toLowerCase();
  if (text.includes('4k') || text.includes('2160')) return 2160;
  if (text.includes('2k') || text.includes('1440')) return 1440;
  if (text.includes('1080') || text.includes('蓝光') || text.includes('超清')) return 1080;
  if (text.includes('720') || text.includes('高清')) return 720;
  if (text.includes('480') || text.includes('标清')) return 480;
  if (text.includes('360') || text.includes('流畅')) return 360;
  return 0;
}

/**
 * 默认清晰度：优先用户上次选的；否则用接口默认档；
 * 再否则取最高画质的非会员档，避免游客直接撞上 4K 会员限制。
 */
export function pickQuality(
  list: QualityOption[],
  preferred: string,
): QualityOption | null {
  if (!list.length) return null;
  if (preferred) {
    const exact = list.find((quality) => quality.code === preferred);
    if (exact) return exact;
  }
  const fallback =
    list.find((quality) => quality.isDefault && !quality.vipOnly) ??
    list.find((quality) => quality.isDefault);
  if (fallback) return fallback;
  const free = list.filter((quality) => !quality.vipOnly);
  const pool = free.length ? free : list;
  return [...pool].sort((a, b) => qualityRank(b) - qualityRank(a))[0] ?? null;
}
