/**
 * 计算网格还需要补几本，才能让最后一行排满。
 * minRows 用于首页区块：PC 一行 8 本时至少 3 行（24 本）。
 */
export function missingSlots(
  loaded: number,
  columns: number,
  minRows = 0,
): number {
  if (loaded <= 0 || columns <= 0) return 0;
  const align = (columns - (loaded % columns)) % columns;
  const minimum = minRows > 0 ? Math.max(minRows * columns - loaded, 0) : 0;
  return Math.max(align, minimum);
}
