export type ReaderThemeId =
  | 'paper'
  | 'sepia'
  | 'green'
  | 'blue'
  | 'dark'
  | 'black';

export type ReaderDecorId = 'plain' | 'starry' | 'sakura' | 'ticket';

export type ReaderTextAlign = 'left' | 'justify';
export type ReaderFontFamily = 'system' | 'serif' | 'kai' | 'fangsong';
/** 左右翻章按钮：auto 电脑显示、手机隐藏。 */
export type ReaderSideButtons = 'auto' | 'show' | 'hide';

export const READER_FONT_FAMILIES: {
  id: ReaderFontFamily;
  label: string;
}[] = [
  { id: 'system', label: '跟随站点' },
  { id: 'serif', label: '衬线' },
  { id: 'kai', label: '楷体' },
  { id: 'fangsong', label: '仿宋' },
];

export interface ReaderSettings {
  /** 配色：纸白/米黄/护眼绿/淡蓝/夜间/纯黑。 */
  palette: ReaderThemeId;
  /** 主题装饰：素纸/星光/樱花/票根，和配色独立。 */
  decor: ReaderDecorId;
  fontSize: number;
  lineHeight: number;
  paragraphSpacing: number;
  letterSpacing: number;
  textIndent: 0 | 1 | 2;
  textAlign: ReaderTextAlign;
  fontFamily: ReaderFontFamily;
  pageWidth: number;
  autoHideSeconds: number;
  showChapterTitle: boolean;
  sideButtons: ReaderSideButtons;
  /** 正文段评气泡；只读，默认显示。 */
  paragraphComments: boolean;
  /** 段评正文和回复的字号。 */
  commentFontSize: number;
}

export interface ReaderThemePalette {
  id: ReaderThemeId;
  label: string;
  dark: boolean;
  bg: string;
  surface: string;
  ink: string;
  soft: string;
  line: string;
  accent: string;
  accentInk: string;
  shadow: string;
  petal: string;
}

export interface ReaderDecorTheme {
  id: ReaderDecorId;
  label: string;
  note: string;
}

export interface ReaderStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export const READER_THEMES: ReaderThemePalette[] = [
  {
    id: 'paper',
    label: '纸白',
    dark: false,
    bg: '#faf8f3',
    surface: '#ffffff',
    ink: '#1c1914',
    soft: '#6b6254',
    line: 'rgba(28, 25, 20, 0.14)',
    accent: '#c95a48',
    accentInk: '#9f4031',
    shadow: '#1c1914',
    petal: '#e88aa5',
  },
  {
    id: 'sepia',
    label: '米黄',
    dark: false,
    bg: '#faf7ef',
    surface: '#fffdf8',
    ink: '#3f3528',
    soft: '#7a6a56',
    line: 'rgba(63, 53, 40, 0.14)',
    accent: '#b08345',
    accentInk: '#86602f',
    shadow: '#3f3528',
    petal: '#d98f9b',
  },
  {
    id: 'green',
    label: '护眼绿',
    dark: false,
    bg: '#e3ede3',
    surface: '#eef5ee',
    ink: '#2b3a2b',
    soft: '#5c6e5c',
    line: 'rgba(43, 58, 43, 0.2)',
    accent: '#3f6b47',
    accentInk: '#2e5235',
    shadow: '#2b3a2b',
    petal: '#d98fa3',
  },
  {
    id: 'blue',
    label: '淡蓝',
    dark: false,
    bg: '#e6eef5',
    surface: '#f2f7fb',
    ink: '#25313b',
    soft: '#5b6b78',
    line: 'rgba(37, 49, 59, 0.2)',
    accent: '#3a6485',
    accentInk: '#2c4c66',
    shadow: '#25313b',
    petal: '#d49ab8',
  },
  {
    id: 'dark',
    label: '夜间',
    dark: true,
    bg: '#131211',
    surface: '#1d1b18',
    ink: '#f4eddf',
    soft: '#a79d8c',
    line: 'rgba(244, 237, 223, 0.16)',
    accent: '#d98a76',
    accentInk: '#f0b3a4',
    shadow: '#000000',
    petal: '#e88aa5',
  },
  {
    id: 'black',
    label: '纯黑',
    dark: true,
    bg: '#000000',
    surface: '#101010',
    ink: '#b8b8b8',
    soft: '#7a7a7a',
    line: 'rgba(184, 184, 184, 0.18)',
    accent: '#b79a6b',
    accentInk: '#d9b98a',
    shadow: '#000000',
    petal: '#b78a9a',
  },
];

export const READER_THEME_MAP: Record<ReaderThemeId, ReaderThemePalette> =
  Object.fromEntries(
    READER_THEMES.map((theme) => [theme.id, theme]),
  ) as Record<ReaderThemeId, ReaderThemePalette>;

export const READER_DECOR_THEMES: ReaderDecorTheme[] = [
  { id: 'plain', label: '素纸', note: '干净留白，只看文字' },
  { id: 'starry', label: '星光', note: '小星星和星线点缀' },
  { id: 'sakura', label: '樱花', note: '粉色花瓣落在纸角' },
  { id: 'ticket', label: '票根', note: '虚线内框和章节票章' },
];

export const READER_LIMITS = {
  fontSize: { min: 14, max: 30, step: 1 },
  lineHeight: { min: 1.4, max: 2.4, step: 0.05 },
  paragraphSpacing: { min: 0, max: 32, step: 2 },
  letterSpacing: { min: 0, max: 2, step: 0.1 },
  pageWidth: { min: 640, max: 1040, step: 20 },
  commentFontSize: { min: 12, max: 20, step: 1 },
  autoHideOptions: [0, 3, 5, 8],
} as const;

export const DEFAULT_READER_SETTINGS: ReaderSettings = {
  palette: 'paper',
  decor: 'plain',
  fontSize: 18,
  lineHeight: 1.95,
  paragraphSpacing: 14,
  letterSpacing: 0.2,
  textIndent: 2,
  textAlign: 'justify',
  fontFamily: 'system',
  pageWidth: 860,
  autoHideSeconds: 5,
  showChapterTitle: true,
  sideButtons: 'auto',
  paragraphComments: true,
  commentFontSize: 15,
};

const SETTINGS_KEY = 'fanqie:reader-settings';
const LEGACY_FONT_SIZE_KEY = 'fanqie:reader-font-size';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function numberInRange(
  value: unknown,
  min: number,
  max: number,
  fallback: number,
  digits = 0,
): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  const clamped = Math.min(max, Math.max(min, value));
  const factor = 10 ** digits;
  return Math.round(clamped * factor) / factor;
}

function paletteId(value: unknown): ReaderThemeId | null {
  return typeof value === 'string' &&
    READER_THEMES.some((theme) => theme.id === value)
    ? (value as ReaderThemeId)
    : null;
}

function decorId(value: unknown): ReaderDecorId {
  return typeof value === 'string' &&
    READER_DECOR_THEMES.some((theme) => theme.id === value)
    ? (value as ReaderDecorId)
    : DEFAULT_READER_SETTINGS.decor;
}

export function normalizeReaderSettings(value: unknown): ReaderSettings {
  if (!isRecord(value)) return { ...DEFAULT_READER_SETTINGS };
  const limits = READER_LIMITS;
  const indent = Number(value.textIndent);
  const autoHide = Number(value.autoHideSeconds);
  // 旧版本把配色直接存成 theme；新版本 theme 是装饰，配色是 palette。
  const palette =
    paletteId(value.palette) ??
    paletteId(value.theme) ??
    DEFAULT_READER_SETTINGS.palette;
  return {
    palette,
    decor: decorId(value.decor),
    fontSize: numberInRange(
      value.fontSize,
      limits.fontSize.min,
      limits.fontSize.max,
      DEFAULT_READER_SETTINGS.fontSize,
    ),
    lineHeight: numberInRange(
      value.lineHeight,
      limits.lineHeight.min,
      limits.lineHeight.max,
      DEFAULT_READER_SETTINGS.lineHeight,
      2,
    ),
    paragraphSpacing: numberInRange(
      value.paragraphSpacing,
      limits.paragraphSpacing.min,
      limits.paragraphSpacing.max,
      DEFAULT_READER_SETTINGS.paragraphSpacing,
    ),
    letterSpacing: numberInRange(
      value.letterSpacing,
      limits.letterSpacing.min,
      limits.letterSpacing.max,
      DEFAULT_READER_SETTINGS.letterSpacing,
      1,
    ),
    textIndent:
      indent === 0 || indent === 1 || indent === 2
        ? indent
        : DEFAULT_READER_SETTINGS.textIndent,
    textAlign:
      value.textAlign === 'left' || value.textAlign === 'justify'
        ? value.textAlign
        : DEFAULT_READER_SETTINGS.textAlign,
    fontFamily: READER_FONT_FAMILIES.some(
      (family) => family.id === value.fontFamily,
    )
      ? (value.fontFamily as ReaderFontFamily)
      : DEFAULT_READER_SETTINGS.fontFamily,
    pageWidth: numberInRange(
      value.pageWidth,
      limits.pageWidth.min,
      limits.pageWidth.max,
      DEFAULT_READER_SETTINGS.pageWidth,
    ),
    autoHideSeconds: (limits.autoHideOptions as readonly number[]).includes(
      autoHide,
    )
      ? autoHide
      : DEFAULT_READER_SETTINGS.autoHideSeconds,
    showChapterTitle:
      typeof value.showChapterTitle === 'boolean'
        ? value.showChapterTitle
        : DEFAULT_READER_SETTINGS.showChapterTitle,
    sideButtons:
      value.sideButtons === 'show' || value.sideButtons === 'hide'
        ? value.sideButtons
        : DEFAULT_READER_SETTINGS.sideButtons,
    paragraphComments:
      typeof value.paragraphComments === 'boolean'
        ? value.paragraphComments
        : DEFAULT_READER_SETTINGS.paragraphComments,
    commentFontSize: numberInRange(
      value.commentFontSize,
      limits.commentFontSize.min,
      limits.commentFontSize.max,
      DEFAULT_READER_SETTINGS.commentFontSize,
    ),
  };
}

export function parseReaderSettings(raw: string | null): ReaderSettings {
  if (!raw) return { ...DEFAULT_READER_SETTINGS };
  try {
    return normalizeReaderSettings(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_READER_SETTINGS };
  }
}

export function readReaderSettings(
  storage: ReaderStorage | null = typeof localStorage === 'undefined'
    ? null
    : localStorage,
): ReaderSettings {
  if (!storage) return { ...DEFAULT_READER_SETTINGS };
  try {
    const raw = storage.getItem(SETTINGS_KEY);
    if (raw) return parseReaderSettings(raw);
    const legacy = Number(storage.getItem(LEGACY_FONT_SIZE_KEY));
    if (Number.isFinite(legacy) && legacy > 0) {
      return normalizeReaderSettings({
        ...DEFAULT_READER_SETTINGS,
        fontSize: legacy,
      });
    }
  } catch {
    // 隐私模式下读不到就回默认值。
  }
  return { ...DEFAULT_READER_SETTINGS };
}

export function saveReaderSettings(
  settings: ReaderSettings,
  storage: ReaderStorage | null = typeof localStorage === 'undefined'
    ? null
    : localStorage,
): ReaderSettings {
  const next = normalizeReaderSettings(settings);
  if (storage) {
    try {
      storage.setItem(SETTINGS_KEY, JSON.stringify(next));
    } catch {
      // 写不进去不影响当前阅读。
    }
  }
  return next;
}
