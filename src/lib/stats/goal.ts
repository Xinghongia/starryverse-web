export const STATS_GOAL_EVENT = 'starryverse:stats-goal-changed';
export const STATS_GOAL_OPTIONS = [30, 60, 90, 120] as const;

const STATS_GOAL_KEY = 'starryverse:stats:goal-minutes';
const DEFAULT_GOAL_MINUTES = 60;

export function readStatsGoal(): number {
  if (typeof window === 'undefined') return DEFAULT_GOAL_MINUTES;
  try {
    const value = Number(window.localStorage.getItem(STATS_GOAL_KEY));
    return Number.isFinite(value) && value >= 10 && value <= 480
      ? Math.round(value)
      : DEFAULT_GOAL_MINUTES;
  } catch {
    return DEFAULT_GOAL_MINUTES;
  }
}

export function writeStatsGoal(minutes: number): number {
  const clamped = Math.min(480, Math.max(10, Math.round(minutes)));
  if (typeof window === 'undefined') return clamped;
  try {
    window.localStorage.setItem(STATS_GOAL_KEY, String(clamped));
  } catch {
    // 存不进去也不影响页面显示。
  }
  window.dispatchEvent(
    new CustomEvent(STATS_GOAL_EVENT, { detail: { minutes: clamped } }),
  );
  return clamped;
}
