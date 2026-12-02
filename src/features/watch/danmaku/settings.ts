export interface DanmakuSettings {
  enabled: boolean;
  opacity: number;
  fontSize: number;
  /** 显示范围，0.2 - 1。 */
  area: number;
  /** 滚动速度，像素/秒。 */
  speed: number;
  /** 上次发送弹幕用的颜色。 */
  color: string;
}

export const DANMAKU_OPACITY_OPTIONS = [0.2, 0.4, 0.6, 0.8, 1] as const;
export const DANMAKU_FONT_SIZE_OPTIONS = [12, 14, 18, 22, 26] as const;
export const DANMAKU_AREA_OPTIONS = [0.2, 0.4, 0.6, 0.8, 1] as const;
export const DANMAKU_SPEED_OPTIONS = [30, 50, 88, 130, 180] as const;
export const DANMAKU_SEND_COLORS = [
  '#FFFFFF',
  '#FF3B30',
  '#FF9500',
  '#FFCC00',
  '#34C759',
  '#00C7BE',
  '#32ADE6',
  '#007AFF',
  '#5856D6',
  '#AF52DE',
  '#FF2D55',
  '#A2845E',
] as const;

export const DEFAULT_DANMAKU_SETTINGS: DanmakuSettings = {
  enabled: true,
  opacity: 0.8,
  fontSize: 18,
  area: 1,
  speed: 88,
  color: '#FFFFFF',
};

const STORAGE_KEY = 'anime-republic:danmaku-settings';

export function normalizeDanmakuSettings(value: unknown): DanmakuSettings {
  const map =
    typeof value === 'object' && value !== null
      ? (value as Record<string, unknown>)
      : {};
  const color = typeof map.color === 'string' ? map.color.toUpperCase() : '';
  return {
    enabled:
      typeof map.enabled === 'boolean'
        ? map.enabled
        : DEFAULT_DANMAKU_SETTINGS.enabled,
    opacity: closestOption(
      map.opacity,
      DANMAKU_OPACITY_OPTIONS,
      DEFAULT_DANMAKU_SETTINGS.opacity,
    ),
    fontSize: closestOption(
      map.fontSize,
      DANMAKU_FONT_SIZE_OPTIONS,
      DEFAULT_DANMAKU_SETTINGS.fontSize,
    ),
    area: closestOption(
      map.area,
      DANMAKU_AREA_OPTIONS,
      DEFAULT_DANMAKU_SETTINGS.area,
    ),
    speed: closestOption(
      map.speed,
      DANMAKU_SPEED_OPTIONS,
      DEFAULT_DANMAKU_SETTINGS.speed,
    ),
    color: DANMAKU_SEND_COLORS.includes(
      color as (typeof DANMAKU_SEND_COLORS)[number],
    )
      ? color
      : DEFAULT_DANMAKU_SETTINGS.color,
  };
}

export function closestOption(
  value: unknown,
  options: readonly number[],
  fallback: number = options[0],
): number {
  const target =
    typeof value === 'number' && Number.isFinite(value)
      ? value
      : typeof value === 'string' && value.trim() !== ''
        ? Number.parseFloat(value)
        : Number.NaN;
  if (!Number.isFinite(target)) return fallback;
  let best = options[0];
  let distance = Math.abs(target - best);
  for (const option of options) {
    const current = Math.abs(target - option);
    if (current < distance) {
      best = option;
      distance = current;
    }
  }
  return best;
}

export function closestOptionIndex(
  value: number,
  options: readonly number[],
): number {
  let best = 0;
  let distance = Math.abs(value - options[0]);
  for (let index = 1; index < options.length; index += 1) {
    const current = Math.abs(value - options[index]);
    if (current < distance) {
      best = index;
      distance = current;
    }
  }
  return best;
}

export function loadDanmakuSettings(): DanmakuSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_DANMAKU_SETTINGS;
    return normalizeDanmakuSettings(JSON.parse(raw));
  } catch {
    return DEFAULT_DANMAKU_SETTINGS;
  }
}

export function saveDanmakuSettings(settings: DanmakuSettings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // 隐私模式或存储已满时只影响下次打开，不影响本次播放。
  }
}
