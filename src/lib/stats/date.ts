const pad = (value: number): string => String(value).padStart(2, '0');

/** 本地日期 yyyy-MM-dd。统计日桶按用户本地日期切分。 */
export function statsDayKey(date: Date = new Date()): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function statsToday(): string {
  return statsDayKey();
}

/** 用 UTC 只做日期加减，避开夏令时导致的小时差。 */
function dayToUtc(day: string): number {
  const [year, month, date] = day.split('-').map((part) => Number(part));
  return Date.UTC(year, month - 1, date);
}

export function statsAddDays(day: string, delta: number): string {
  const date = new Date(dayToUtc(day) + delta * 86_400_000);
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(
    date.getUTCDate(),
  )}`;
}

/** to - from 的天数差。 */
export function statsDayDiff(from: string, to: string): number {
  return Math.round((dayToUtc(to) - dayToUtc(from)) / 86_400_000);
}

export function isStatsDay(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const [year, month, date] = value.split('-').map((part) => Number(part));
  const time = Date.UTC(year, month - 1, date);
  const check = new Date(time);
  return (
    check.getUTCFullYear() === year &&
    check.getUTCMonth() === month - 1 &&
    check.getUTCDate() === date
  );
}
