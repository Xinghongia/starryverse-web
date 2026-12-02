export type BackgroundMode = 'random' | 'sequential';
export type CursorStyle = 'system' | 'sakura' | 'star' | 'tv';
export type EffectKind = 'none' | 'sparkle' | 'sakura';
export type HeaderMode = 'fixed' | 'auto' | 'static';
export type MobileNavMode = 'tabbar' | 'drawer';
export type SiteFont =
  | 'cute'
  | 'system'
  | 'kai'
  | 'hand'
  | 'serif'
  | 'fangsong';

export interface AppearanceSettings {
  /** 站点字体；默认可爱圆体，手机和电脑一致。 */
  font: SiteFont;
  background: {
    enabled: boolean;
    opacity: number;
    autoSwitch: boolean;
    mode: BackgroundMode;
    intervalMinutes: number;
  };
  cursor: {
    style: CursorStyle;
    clickEffect: EffectKind;
    trailEffect: EffectKind;
  };
  layout: {
    ticker: boolean;
    header: HeaderMode;
    /** 仅 ≤900px 生效：底部导航栏或侧边汉堡抽屉。 */
    mobileNav: MobileNavMode;
  };
}

export const APPEARANCE_STORAGE_KEY = 'anime-republic:appearance';

export const DEFAULT_SETTINGS: AppearanceSettings = {
  font: 'cute',
  background: {
    enabled: false,
    opacity: 22,
    autoSwitch: false,
    mode: 'random',
    intervalMinutes: 10,
  },
  cursor: {
    style: 'sakura',
    clickEffect: 'sparkle',
    trailEffect: 'sparkle',
  },
  layout: {
    ticker: false,
    header: 'fixed',
    mobileNav: 'tabbar',
  },
};

export const INTERVAL_PRESETS = [5, 10, 30, 60] as const;
export const MIN_INTERVAL_MINUTES = 1;
export const MAX_INTERVAL_MINUTES = 1440;

const CURSOR_STYLES: CursorStyle[] = ['system', 'sakura', 'star', 'tv'];
const EFFECTS: EffectKind[] = ['none', 'sparkle', 'sakura'];
const SITE_FONTS: SiteFont[] = [
  'cute',
  'system',
  'kai',
  'hand',
  'serif',
  'fangsong',
];

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function clampNumber(
  value: unknown,
  fallback: number,
  min: number,
  max: number,
): number {
  const number = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, Math.round(number)));
}

function asBoolean(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function asEnum<T extends string>(value: unknown, options: T[], fallback: T): T {
  return typeof value === 'string' && options.includes(value as T)
    ? (value as T)
    : fallback;
}

export function normalizeSettings(value: unknown): AppearanceSettings {
  const root = asRecord(value) ?? {};
  const background = asRecord(root.background) ?? {};
  const cursor = asRecord(root.cursor) ?? {};
  const layout = asRecord(root.layout) ?? {};
  // 旧版本只有 fixedHeader 布尔值：false 迁移到「下滑隐藏」。
  const legacyHeader: HeaderMode =
    layout.fixedHeader === false ? 'auto' : 'fixed';

  return {
    // 旧版本的 auto 已经取消，统一迁移到默认的可爱圆体。
    font:
      root.font === 'auto'
        ? 'cute'
        : asEnum(root.font, SITE_FONTS, DEFAULT_SETTINGS.font),
    background: {
      enabled: asBoolean(
        background.enabled,
        DEFAULT_SETTINGS.background.enabled,
      ),
      opacity: clampNumber(
        background.opacity,
        DEFAULT_SETTINGS.background.opacity,
        0,
        100,
      ),
      autoSwitch: asBoolean(
        background.autoSwitch,
        DEFAULT_SETTINGS.background.autoSwitch,
      ),
      mode: asEnum(
        background.mode,
        ['random', 'sequential'],
        DEFAULT_SETTINGS.background.mode,
      ),
      intervalMinutes: clampNumber(
        background.intervalMinutes,
        DEFAULT_SETTINGS.background.intervalMinutes,
        MIN_INTERVAL_MINUTES,
        MAX_INTERVAL_MINUTES,
      ),
    },
    cursor: {
      style: asEnum(
        cursor.style,
        CURSOR_STYLES,
        DEFAULT_SETTINGS.cursor.style,
      ),
      clickEffect: asEnum(
        cursor.clickEffect,
        EFFECTS,
        DEFAULT_SETTINGS.cursor.clickEffect,
      ),
      trailEffect: asEnum(
        cursor.trailEffect,
        EFFECTS,
        DEFAULT_SETTINGS.cursor.trailEffect,
      ),
    },
    layout: {
      ticker: asBoolean(layout.ticker, DEFAULT_SETTINGS.layout.ticker),
      header: asEnum(
        layout.header,
        ['fixed', 'auto', 'static'],
        legacyHeader,
      ),
      mobileNav: asEnum(
        layout.mobileNav,
        ['tabbar', 'drawer'],
        DEFAULT_SETTINGS.layout.mobileNav,
      ),
    },
  };
}

export function parseStoredSettings(raw: string | null): AppearanceSettings {
  if (!raw) return DEFAULT_SETTINGS;
  try {
    return normalizeSettings(JSON.parse(raw));
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function readStoredSettings(): AppearanceSettings {
  try {
    return parseStoredSettings(localStorage.getItem(APPEARANCE_STORAGE_KEY));
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveStoredSettings(settings: AppearanceSettings): void {
  try {
    localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // 隐私模式写不进去也不影响本次使用。
  }
}

export function pickIndex(
  length: number,
  currentIndex: number,
  mode: BackgroundMode,
  random: () => number = Math.random,
): number {
  if (length <= 0) return -1;
  if (mode === 'sequential') {
    if (currentIndex < 0 || currentIndex >= length) return 0;
    return (currentIndex + 1) % length;
  }
  if (length === 1) return 0;
  let next = Math.floor(random() * length);
  if (next === currentIndex) next = (next + 1) % length;
  return next;
}

export function intervalLabel(minutes: number): string {
  if (minutes >= 60 && minutes % 60 === 0) return `${minutes / 60} 小时`;
  return `${minutes} 分钟`;
}
