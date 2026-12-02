export type MangaReaderMode = 'scroll' | 'page' | 'pageReverse';
export type MangaPageFit = 'width' | 'contain';
export type MangaScrollWidth = 'narrow' | 'standard' | 'wide' | 'full';
export type MangaReaderThemeId = 'cream' | 'paper' | 'sakura' | 'mint' | 'night';

export interface MangaReaderTheme {
  id: MangaReaderThemeId;
  label: string;
  note: string;
  dark: boolean;
  bg: string;
  surface: string;
  surface2: string;
  ink: string;
  soft: string;
  line: string;
  accent: string;
  accentSoft: string;
  accentInk: string;
  shadow: string;
}

export interface MangaReaderSettings {
  theme: MangaReaderThemeId;
  mode: MangaReaderMode;
  pageFit: MangaPageFit;
  /** 0.4 - 1，1 为原始亮度。 */
  brightness: number;
  /** 0.4 - 1，漫画页相对阅读栏的宽度比例。 */
  imageScale: number;
  showPageNumber: boolean;
  keepAwake: boolean;
  /** 0 = 不自动隐藏。 */
  autoHideSeconds: number;
  /** 单页模式前后预加载页数。 */
  prefetch: number;
  scrollWidth: MangaScrollWidth;
}

export const MANGA_READER_THEMES: MangaReaderTheme[] = [
  {
    id: 'cream',
    label: '奶油',
    note: '暖暖的米色，默认',
    dark: false,
    bg: '#f7f0e3',
    surface: '#fffaf1',
    surface2: '#efe3d0',
    ink: '#3c3128',
    soft: '#7d6c5a',
    line: 'rgba(60, 49, 40, 0.18)',
    accent: '#e08a9e',
    accentSoft: 'rgba(224, 138, 158, 0.2)',
    accentInk: '#a95870',
    shadow: 'rgba(60, 49, 40, 0.22)',
  },
  {
    id: 'paper',
    label: '纸白',
    note: '干净留白',
    dark: false,
    bg: '#faf8f3',
    surface: '#ffffff',
    surface2: '#f0ebe1',
    ink: '#1c1914',
    soft: '#6b6254',
    line: 'rgba(28, 25, 20, 0.14)',
    accent: '#c95a48',
    accentSoft: 'rgba(201, 90, 72, 0.14)',
    accentInk: '#9f4031',
    shadow: 'rgba(28, 25, 20, 0.18)',
  },
  {
    id: 'sakura',
    label: '樱花',
    note: '粉粉的少女心',
    dark: false,
    bg: '#fbeef2',
    surface: '#fff8fa',
    surface2: '#f6dfe7',
    ink: '#4a3038',
    soft: '#8a6b75',
    line: 'rgba(74, 48, 56, 0.16)',
    accent: '#d96b8a',
    accentSoft: 'rgba(217, 107, 138, 0.18)',
    accentInk: '#a94c68',
    shadow: 'rgba(74, 48, 56, 0.2)',
  },
  {
    id: 'mint',
    label: '薄荷',
    note: '护眼清爽',
    dark: false,
    bg: '#e9f3ec',
    surface: '#f7fcf8',
    surface2: '#dcebe1',
    ink: '#2f4236',
    soft: '#647a6b',
    line: 'rgba(47, 66, 54, 0.18)',
    accent: '#6f9f7f',
    accentSoft: 'rgba(111, 159, 127, 0.2)',
    accentInk: '#4e765c',
    shadow: 'rgba(47, 66, 54, 0.2)',
  },
  {
    id: 'night',
    label: '夜空',
    note: '关灯看也不刺眼',
    dark: true,
    bg: '#1b171d',
    surface: '#251f29',
    surface2: '#322a37',
    ink: '#f4e9ef',
    soft: '#b5a6b0',
    line: 'rgba(244, 233, 239, 0.16)',
    accent: '#e88aa5',
    accentSoft: 'rgba(232, 138, 165, 0.18)',
    accentInk: '#f2b3c4',
    shadow: 'rgba(0, 0, 0, 0.45)',
  },
];

export const MANGA_READER_THEME_MAP: Record<MangaReaderThemeId, MangaReaderTheme> =
  Object.fromEntries(
    MANGA_READER_THEMES.map((theme) => [theme.id, theme]),
  ) as Record<MangaReaderThemeId, MangaReaderTheme>;

export const DEFAULT_MANGA_READER_SETTINGS: MangaReaderSettings = {
  theme: 'cream',
  mode: 'scroll',
  pageFit: 'width',
  brightness: 1,
  imageScale: 1,
  showPageNumber: true,
  keepAwake: false,
  autoHideSeconds: 4,
  prefetch: 3,
  scrollWidth: 'standard',
};

const SETTINGS_KEY = 'starryverse:manga-reader-settings';

export const MANGA_SCROLL_WIDTHS: Record<MangaScrollWidth, string> = {
  narrow: '720px',
  standard: '880px',
  wide: '1100px',
  full: '100%',
};

export const MANGA_AUTO_HIDE_OPTIONS = [0, 3, 4, 6, 8] as const;
export const MANGA_PREFETCH_OPTIONS = [1, 3, 5] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function mode(value: unknown): MangaReaderMode {
  return value === 'page' || value === 'pageReverse' || value === 'scroll'
    ? value
    : DEFAULT_MANGA_READER_SETTINGS.mode;
}

function themeId(value: unknown): MangaReaderThemeId {
  return typeof value === 'string' &&
    MANGA_READER_THEMES.some((theme) => theme.id === value)
    ? (value as MangaReaderThemeId)
    : DEFAULT_MANGA_READER_SETTINGS.theme;
}

export function normalizeMangaReaderSettings(value: unknown): MangaReaderSettings {
  if (!isRecord(value)) return { ...DEFAULT_MANGA_READER_SETTINGS };
  const brightness = Number(value.brightness);
  const imageScale = Number(value.imageScale);
  const autoHide = Number(value.autoHideSeconds);
  const prefetch = Number(value.prefetch);
  return {
    theme: themeId(value.theme),
    mode: mode(value.mode),
    pageFit: value.pageFit === 'contain' ? 'contain' : 'width',
    brightness: Number.isFinite(brightness)
      ? Math.min(1, Math.max(0.4, Math.round(brightness * 20) / 20))
      : DEFAULT_MANGA_READER_SETTINGS.brightness,
    imageScale: Number.isFinite(imageScale)
      ? Math.min(1, Math.max(0.4, Math.round(imageScale * 20) / 20))
      : DEFAULT_MANGA_READER_SETTINGS.imageScale,
    showPageNumber:
      typeof value.showPageNumber === 'boolean'
        ? value.showPageNumber
        : DEFAULT_MANGA_READER_SETTINGS.showPageNumber,
    keepAwake:
      typeof value.keepAwake === 'boolean'
        ? value.keepAwake
        : DEFAULT_MANGA_READER_SETTINGS.keepAwake,
    autoHideSeconds: (MANGA_AUTO_HIDE_OPTIONS as readonly number[]).includes(autoHide)
      ? autoHide
      : DEFAULT_MANGA_READER_SETTINGS.autoHideSeconds,
    prefetch: (MANGA_PREFETCH_OPTIONS as readonly number[]).includes(prefetch)
      ? prefetch
      : DEFAULT_MANGA_READER_SETTINGS.prefetch,
    scrollWidth:
      value.scrollWidth === 'narrow' ||
      value.scrollWidth === 'wide' ||
      value.scrollWidth === 'full'
        ? value.scrollWidth
        : value.scrollWidth === 'standard'
          ? 'standard'
          : DEFAULT_MANGA_READER_SETTINGS.scrollWidth,
  };
}

export function readMangaReaderSettings(
  storage: Storage | null = typeof localStorage === 'undefined' ? null : localStorage,
): MangaReaderSettings {
  if (!storage) return { ...DEFAULT_MANGA_READER_SETTINGS };
  try {
    const raw = storage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_MANGA_READER_SETTINGS };
    return normalizeMangaReaderSettings(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_MANGA_READER_SETTINGS };
  }
}

export function saveMangaReaderSettings(
  settings: MangaReaderSettings,
  storage: Storage | null = typeof localStorage === 'undefined' ? null : localStorage,
): MangaReaderSettings {
  const next = normalizeMangaReaderSettings(settings);
  if (storage) {
    try {
      storage.setItem(SETTINGS_KEY, JSON.stringify(next));
    } catch {
      // 隐私模式写不进去不影响阅读。
    }
  }
  return next;
}
