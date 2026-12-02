import path from 'node:path';
import { resolveDbPath } from '../db/database.js';

function envInt(name: string, fallback: number, min: number, max: number): number {
  const parsed = Number.parseInt(process.env[name] ?? '', 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

function normalizeBase(value: string): string {
  try {
    return new URL(value).origin;
  } catch {
    return 'https://cosplaytele.com';
  }
}

export const GALLERY_ENABLED = process.env.GALLERY_ENABLED?.trim() !== '0';
export const GALLERY_BASE = normalizeBase(
  process.env.GALLERY_BASE?.trim() || 'https://cosplaytele.com',
);
export const GALLERY_UA =
  process.env.GALLERY_UA?.trim() ||
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
export const GALLERY_TIMEOUT_MS = envInt('GALLERY_TIMEOUT', 20_000, 3_000, 60_000);
export const GALLERY_IMAGE_TIMEOUT_MS = envInt(
  'GALLERY_IMAGE_TIMEOUT',
  30_000,
  5_000,
  120_000,
);
export const GALLERY_MAX_HTML_BYTES = 512 * 1024;
export const GALLERY_MAX_IMAGE_BYTES =
  envInt('GALLERY_MAX_IMAGE_MB', 12, 1, 40) * 1024 * 1024;
export const GALLERY_CACHE_DIR =
  process.env.GALLERY_CACHE_DIR?.trim() ||
  path.join(path.dirname(resolveDbPath()), '..', 'gallery');
export const GALLERY_CACHE_MAX_BYTES =
  envInt('GALLERY_CACHE_MB', 1536, 64, 10_240) * 1024 * 1024;
export const GALLERY_IMAGE_CONCURRENCY = envInt(
  'GALLERY_IMAGE_CONCURRENCY',
  4,
  1,
  16,
);
export const GALLERY_IMAGE_QUEUE_LIMIT = 80;
export const GALLERY_VIDEO_CONCURRENCY = 3;
export const GALLERY_THUMB_WIDTHS = [320, 480, 960, 1440] as const;
export type GalleryThumbWidth = (typeof GALLERY_THUMB_WIDTHS)[number];

export const GALLERY_VIDEO_HOST = 'cossora.stream';
export const GALLERY_SEGMENT_HOST = 'hls-cdn.cossora.stream';
