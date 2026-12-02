/**
 * JM 图片解扰：与 jm-web / 安卓客户端一致的纵向切片倒序。
 * 章节图在浏览器 Canvas 里还原，封面不需要解扰。
 */
import { md5 } from '@noble/hashes/legacy.js';

const SEED_MAP = [2, 4, 6, 8, 10, 12, 14, 16, 18, 20];
const LEFT = 268850;
const RIGHT = 421925;
const MAX_DECODE_PIXELS = 48_000_000;

function hexOf(value: Uint8Array): string {
  let out = '';
  for (const byte of value) out += byte.toString(16).padStart(2, '0');
  return out;
}

export function calcSeed(photoId: number, page: string): number {
  const digest = hexOf(md5(new TextEncoder().encode(`${photoId}${page}`)));
  let code = digest.charCodeAt(digest.length - 1);
  if (photoId >= LEFT && photoId <= RIGHT) code %= 10;
  else if (photoId >= RIGHT + 1) code %= 8;
  return SEED_MAP[code] ?? 10;
}

export function needsScramble({
  photoId,
  scrambleId,
  speed,
  name,
}: {
  photoId: number;
  scrambleId: number;
  speed: string;
  name: string;
}): boolean {
  if (/\.gif$/i.test(name)) return false;
  if (photoId <= scrambleId) return false;
  if (speed === '1') return false;
  return true;
}

export function drawDescrambled(
  ctx: CanvasRenderingContext2D,
  bitmap: CanvasImageSource,
  photoId: number,
  page: string,
  width: number,
  height: number,
): void {
  const seed = calcSeed(photoId, page);
  const remainder = height % seed;
  for (let index = 0; index < seed; index += 1) {
    let sliceHeight = Math.floor(height / seed);
    let dy = sliceHeight * index;
    const sy = height - sliceHeight * (index + 1) - remainder;
    if (index === 0) sliceHeight += remainder;
    else dy += remainder;
    if (sliceHeight <= 0) continue;
    ctx.drawImage(bitmap, 0, sy, width, sliceHeight, 0, dy, width, sliceHeight);
  }
}

export function decodeMangaImage(
  image: HTMLImageElement,
  options: {
    photoId: number;
    scrambleId: number;
    speed: string;
    name: string;
    page: string;
  },
): HTMLCanvasElement | null {
  const width = image.naturalWidth;
  const height = image.naturalHeight;
  if (!width || !height) throw new Error('图片尺寸无效');
  if (width * height > MAX_DECODE_PIXELS) {
    throw new Error('图片过大，已停止解码以保护设备');
  }
  if (
    !needsScramble({
      photoId: options.photoId,
      scrambleId: options.scrambleId,
      speed: options.speed,
      name: options.name,
    })
  ) {
    return null;
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('浏览器不支持 Canvas 解码');
  drawDescrambled(ctx, image, options.photoId, options.page, width, height);
  return canvas;
}
