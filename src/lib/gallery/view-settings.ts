export type GalleryColumns = 1 | 2 | 3 | 4;
export type GalleryQuality = 'thumb' | 'original';
export type GalleryImageSize = 'small' | 'medium' | 'large';

export interface GalleryViewSettings {
  columns: GalleryColumns;
  quality: GalleryQuality;
  size: GalleryImageSize;
}

interface GalleryStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export const GALLERY_VIEW_KEY = 'anime-republic:gallery-view';

export const DEFAULT_GALLERY_VIEW: GalleryViewSettings = {
  columns: 1,
  quality: 'original',
  size: 'medium',
};

function defaultStorage(): GalleryStorage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function readGalleryViewSettings(
  storage: GalleryStorage | null = defaultStorage(),
): GalleryViewSettings {
  if (!storage) return { ...DEFAULT_GALLERY_VIEW };
  try {
    const raw = storage.getItem(GALLERY_VIEW_KEY);
    if (!raw) return { ...DEFAULT_GALLERY_VIEW };
    const parsed = JSON.parse(raw) as Partial<GalleryViewSettings>;
    const columns = [1, 2, 3, 4].includes(Number(parsed.columns))
      ? (Number(parsed.columns) as GalleryColumns)
      : DEFAULT_GALLERY_VIEW.columns;
    const quality =
      parsed.quality === 'thumb' || parsed.quality === 'original'
        ? parsed.quality
        : DEFAULT_GALLERY_VIEW.quality;
    const size =
      parsed.size === 'small' ||
      parsed.size === 'medium' ||
      parsed.size === 'large'
        ? parsed.size
        : DEFAULT_GALLERY_VIEW.size;
    return { columns, quality, size };
  } catch {
    return { ...DEFAULT_GALLERY_VIEW };
  }
}

export function writeGalleryViewSettings(
  settings: GalleryViewSettings,
  storage: GalleryStorage | null = defaultStorage(),
): void {
  if (!storage) return;
  try {
    storage.setItem(GALLERY_VIEW_KEY, JSON.stringify(settings));
  } catch {
    // 隐私模式或配额满时忽略。
  }
}
