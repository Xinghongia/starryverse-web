const STORAGE_KEY = 'anime-republic:search-history';
const MAX_ITEMS = 8;

/** 最近搜索的去重与截断；抽成纯函数方便测试。 */
export function pushHistory(current: string[], term: string): string[] {
  const value = term.trim();
  if (!value) return current;
  return [value, ...current.filter((item) => item !== value)].slice(0, MAX_ITEMS);
}

export function readSearchHistory(): string[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
      .slice(0, MAX_ITEMS);
  } catch {
    return [];
  }
}

function writeSearchHistory(items: string[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  } catch {
    // 隐私模式下写不进去，不影响本次搜索。
  }
}

export function addSearchHistory(term: string): string[] {
  const next = pushHistory(readSearchHistory(), term);
  writeSearchHistory(next);
  return next;
}

export function clearSearchHistory(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // 忽略隐私模式写入失败。
  }
}
