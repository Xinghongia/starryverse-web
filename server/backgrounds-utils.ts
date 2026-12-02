/**
 * 图床背景图的纯函数工具，方便单测，不依赖网络和 http。
 */

export type BackgroundOrientation =
  | 'landscape'
  | 'portrait'
  | 'square'
  | 'unknown';

export interface BackgroundItem {
  name: string;
  url: string;
  width: number;
  height: number;
  orientation: BackgroundOrientation;
  timestamp: number;
}

export interface BackgroundPool {
  landscape: BackgroundItem[];
  portrait: BackgroundItem[];
  square: BackgroundItem[];
  unknown: BackgroundItem[];
  total: number;
  updatedAt: string;
}

export interface ImageBedFile {
  name: string;
  metadata?: {
    Width?: number | string;
    Height?: number | string;
    FileType?: string;
    TimeStamp?: number | string;
  };
}

export function normalizeFolder(value: string): string {
  return value.trim().replace(/^\/+|\/+$/g, '');
}

export function encodeFilePath(name: string): string {
  return name.split('/').map(encodeURIComponent).join('/');
}

export function buildFileUrl(base: string, name: string): string {
  const normalized = base.endsWith('/') ? base : `${base}/`;
  return new URL(`file/${encodeFilePath(name)}`, normalized).toString();
}

export function classifyDimensions(
  width: number,
  height: number,
): BackgroundOrientation {
  if (
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0
  ) {
    return 'unknown';
  }
  if (width >= height * 1.05) return 'landscape';
  if (height >= width * 1.05) return 'portrait';
  return 'square';
}

/**
 * 目录优先：横屏/竖屏子目录直接决定方向，避免依赖元数据。
 * 不在两个子目录里的图返回 null，再按宽高判断。
 */
export function folderOrientation(
  name: string,
  root: string,
  landscapeDir: string,
  portraitDir: string,
): BackgroundOrientation | null {
  const folder = normalizeFolder(root);
  if (!folder) return null;
  const landscapePrefix = `${folder}/${normalizeFolder(landscapeDir)}/`;
  const portraitPrefix = `${folder}/${normalizeFolder(portraitDir)}/`;
  if (name.startsWith(landscapePrefix)) return 'landscape';
  if (name.startsWith(portraitPrefix)) return 'portrait';
  return null;
}

export function isImageFile(name: string, mime?: string): boolean {
  if (mime?.toLowerCase().startsWith('image/')) return true;
  return /\.(?:avif|bmp|gif|jpe?g|png|svg|webp)$/i.test(name);
}

export function toBackgroundItem(
  file: ImageBedFile,
  options: {
    base: string;
    root: string;
    landscapeDir: string;
    portraitDir: string;
  },
): BackgroundItem | null {
  const folder = normalizeFolder(options.root);
  if (!folder) return null;
  if (!file.name.startsWith(`${folder}/`)) return null;
  if (!isImageFile(file.name, file.metadata?.FileType)) return null;

  const width = Number(file.metadata?.Width) || 0;
  const height = Number(file.metadata?.Height) || 0;
  const orientation =
    folderOrientation(
      file.name,
      folder,
      options.landscapeDir,
      options.portraitDir,
    ) ?? classifyDimensions(width, height);

  return {
    name: file.name,
    url: buildFileUrl(options.base, file.name),
    width,
    height,
    orientation,
    timestamp: Number(file.metadata?.TimeStamp) || 0,
  };
}

export function sortItems(items: BackgroundItem[]): BackgroundItem[] {
  return [...items].sort((a, b) =>
    a.name.localeCompare(b.name, 'zh-CN', { numeric: true }),
  );
}

export function groupItems(items: BackgroundItem[]): BackgroundPool {
  const pool: BackgroundPool = {
    landscape: [],
    portrait: [],
    square: [],
    unknown: [],
    total: items.length,
    updatedAt: new Date().toISOString(),
  };
  for (const item of items) {
    if (item.orientation === 'landscape') pool.landscape.push(item);
    else if (item.orientation === 'portrait') pool.portrait.push(item);
    else if (item.orientation === 'square') pool.square.push(item);
    else pool.unknown.push(item);
  }
  pool.landscape = sortItems(pool.landscape);
  pool.portrait = sortItems(pool.portrait);
  pool.square = sortItems(pool.square);
  pool.unknown = sortItems(pool.unknown);
  return pool;
}
