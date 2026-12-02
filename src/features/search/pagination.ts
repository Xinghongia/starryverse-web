export type PageToken = number | 'ellipsis';

export function clampPage(page: number, pages: number): number {
  if (!Number.isFinite(page)) return 1;
  const max = Math.max(1, Math.trunc(pages) || 1);
  return Math.min(max, Math.max(1, Math.trunc(page)));
}

/**
 * 生成分页器中间的页码窗口，最多 7 项（含省略号）。
 * 页码不足 7 页时全部展示；靠近两端时保留一段连续页码。
 */
export function pageWindow(current: number, pages: number): PageToken[] {
  const total = Math.max(0, Math.trunc(pages));
  if (total <= 0) return [];
  if (total <= 7) {
    return Array.from({ length: total }, (_, index) => index + 1);
  }
  const page = clampPage(current, total);
  if (page <= 4) {
    return [1, 2, 3, 4, 5, 'ellipsis', total];
  }
  if (page >= total - 3) {
    return [1, 'ellipsis', total - 4, total - 3, total - 2, total - 1, total];
  }
  return [1, 'ellipsis', page - 1, page, page + 1, 'ellipsis', total];
}

export function parsePageParam(
  value: string | null,
  fallback = 1,
): number {
  const parsed = Number.parseInt(value ?? '', 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export function parsePageSize(
  value: string | null,
  allowed: readonly number[],
  fallback: number,
): number {
  const parsed = Number.parseInt(value ?? '', 10);
  return allowed.includes(parsed) ? parsed : fallback;
}
