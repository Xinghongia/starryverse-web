import { createHash } from 'node:crypto';
import { promises as fs, mkdirSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';
import sharp from 'sharp';
import { sendApiError } from '../http/respond.js';
import {
  GALLERY_BASE,
  GALLERY_CACHE_DIR,
  GALLERY_CACHE_MAX_BYTES,
  GALLERY_IMAGE_CONCURRENCY,
  GALLERY_IMAGE_QUEUE_LIMIT,
  GALLERY_IMAGE_TIMEOUT_MS,
  GALLERY_MAX_IMAGE_BYTES,
  GALLERY_THUMB_WIDTHS,
  GALLERY_UA,
} from './config.js';
import { isGalleryImageUrl } from './client.js';
import { upstreamFetch } from '../net/outbound.js';

const THUMB_DIR = path.join(GALLERY_CACHE_DIR, 'thumbs');
const CACHE_VERSION = 'v1';
const PRUNE_INTERVAL_MS = 10 * 60 * 1000;

mkdirSync(THUMB_DIR, { recursive: true });

type Width = (typeof GALLERY_THUMB_WIDTHS)[number] | 'full';

let active = 0;
const waiting: (() => void)[] = [];

function releaseSlot(): void {
  active = Math.max(0, active - 1);
  const next = waiting.shift();
  if (next) {
    active += 1;
    next();
  }
}

function acquireSlot(): Promise<() => void> | null {
  if (active < GALLERY_IMAGE_CONCURRENCY) {
    active += 1;
    return Promise.resolve(releaseSlot);
  }
  if (waiting.length >= GALLERY_IMAGE_QUEUE_LIMIT) return null;
  return new Promise((resolve) => {
    waiting.push(() => resolve(releaseSlot));
  });
}

function parseWidth(value: string | null): Width {
  if (value === 'full') return 'full';
  const parsed = Number.parseInt(value ?? '', 10);
  return GALLERY_THUMB_WIDTHS.includes(parsed as never)
    ? (parsed as Width)
    : 480;
}

function cacheFile(url: string, width: Width): string {
  const hash = createHash('sha256')
    .update(`${CACHE_VERSION}:${width}:${url}`)
    .digest('hex');
  return path.join(THUMB_DIR, hash.slice(0, 2), `${hash}.webp`);
}

async function fetchOriginal(url: string): Promise<Response> {
  let response: Response;
  try {
    response = await upstreamFetch(url, {
      headers: {
        'user-agent': GALLERY_UA,
        accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
        referer: `${GALLERY_BASE}/`,
      },
      signal: AbortSignal.timeout(GALLERY_IMAGE_TIMEOUT_MS),
      redirect: 'follow',
    }, 'gallery');
  } catch {
    throw new Error('image fetch failed');
  }
  if (!response.ok) {
    try {
      await response.body?.cancel();
    } catch {
      // 忽略。
    }
    throw new Error(`image status ${response.status}`);
  }
  const mime = (response.headers.get('content-type') ?? '')
    .split(';', 1)[0]!
    .trim()
    .toLowerCase();
  if (!mime.startsWith('image/')) {
    try {
      await response.body?.cancel();
    } catch {
      // 忽略。
    }
    throw new Error('not an image');
  }
  const declared = Number(response.headers.get('content-length') ?? '');
  if (Number.isFinite(declared) && declared > GALLERY_MAX_IMAGE_BYTES) {
    try {
      await response.body?.cancel();
    } catch {
      // 忽略。
    }
    throw new Error('image too large');
  }
  return response;
}

async function readImage(response: Response): Promise<Buffer> {
  if (!response.body) return Buffer.alloc(0);
  const reader = response.body.getReader();
  const chunks: Buffer[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const chunk = Buffer.from(value);
      total += chunk.length;
      if (total > GALLERY_MAX_IMAGE_BYTES) throw new Error('image too large');
      chunks.push(chunk);
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // 忽略。
    }
  }
  return Buffer.concat(chunks, total);
}

async function makeThumb(buffer: Buffer, width: number): Promise<Buffer> {
  return sharp(buffer, { failOn: 'none', limitInputPixels: 120_000_000 })
    .rotate()
    .resize({ width, withoutEnlargement: true })
    .webp({ quality: 78, effort: 4 })
    .toBuffer();
}

function sendImage(
  req: IncomingMessage,
  res: ServerResponse,
  body: Buffer,
  mime: string,
  maxAge: number,
): void {
  res.writeHead(200, {
    'content-type': mime,
    'content-length': body.length,
    'cache-control': `private, max-age=${maxAge}`,
    'x-content-type-options': 'nosniff',
  });
  res.end(req.method === 'HEAD' ? undefined : body);
}

let cacheBytes = 0;
let lastPrune = 0;
let pruning = false;

async function scanCacheSize(): Promise<void> {
  let total = 0;
  const walk = async (dir: string): Promise<void> => {
    const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) await walk(full);
      else if (entry.isFile()) {
        const stat = await fs.stat(full).catch(() => null);
        if (stat) total += stat.size;
      }
    }
  };
  await walk(THUMB_DIR);
  cacheBytes = total;
}

async function pruneCache(): Promise<void> {
  if (pruning || Date.now() - lastPrune < PRUNE_INTERVAL_MS) return;
  pruning = true;
  lastPrune = Date.now();
  try {
    if (cacheBytes <= GALLERY_CACHE_MAX_BYTES) return;
    const files: { path: string; size: number; atime: number }[] = [];
    const walk = async (dir: string): Promise<void> => {
      const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
      for (const entry of entries) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) await walk(full);
        else if (entry.isFile()) {
          const stat = await fs.stat(full).catch(() => null);
          if (stat) files.push({ path: full, size: stat.size, atime: stat.mtimeMs });
        }
      }
    };
    await walk(THUMB_DIR);
    files.sort((a, b) => a.atime - b.atime);
    let total = files.reduce((sum, file) => sum + file.size, 0);
    for (const file of files) {
      if (total <= GALLERY_CACHE_MAX_BYTES * 0.8) break;
      await fs.unlink(file.path).catch(() => undefined);
      total -= file.size;
    }
    cacheBytes = Math.max(0, total);
  } finally {
    pruning = false;
  }
}

void scanCacheSize().catch(() => undefined);
const pruneTimer = setInterval(() => {
  void pruneCache().catch(() => undefined);
}, PRUNE_INTERVAL_MS);
pruneTimer.unref?.();

export async function handleGalleryImage(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
): Promise<void> {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('allow', 'GET, HEAD');
    sendApiError(res, 405, 'method_not_allowed', 'method not allowed');
    return;
  }
  const source = (url.searchParams.get('u') ?? '').trim();
  if (!source || source.length > 2048 || !isGalleryImageUrl(source)) {
    sendApiError(res, 400, 'invalid_image', '图片地址不正确');
    return;
  }
  const width = parseWidth(url.searchParams.get('w'));

  if (width === 'full') {
    try {
      const response = await fetchOriginal(source);
      const mime = (response.headers.get('content-type') ?? 'image/webp')
        .split(';', 1)[0]!
        .trim()
        .toLowerCase();
      const body = await readImage(response);
      sendImage(req, res, body, mime, 86_400);
    } catch {
      sendApiError(res, 502, 'image_failed', '图片获取失败');
    }
    return;
  }

  const file = cacheFile(source, width);
  const cached = await fs.readFile(file).catch(() => null);
  if (cached) {
    sendImage(req, res, cached, 'image/webp', 604_800);
    return;
  }

  const release = await acquireSlot();
  if (!release) {
    res.setHeader('retry-after', '1');
    sendApiError(res, 503, 'image_busy', '图片加载繁忙，请稍后再试');
    return;
  }
  try {
    const again = await fs.readFile(file).catch(() => null);
    if (again) {
      sendImage(req, res, again, 'image/webp', 604_800);
      return;
    }
    const response = await fetchOriginal(source);
    const original = await readImage(response);
    const thumb = await makeThumb(original, width);
    await fs.mkdir(path.dirname(file), { recursive: true }).catch(() => undefined);
    await fs.writeFile(file, thumb).catch(() => undefined);
    cacheBytes += thumb.length;
    void pruneCache().catch(() => undefined);
    sendImage(req, res, thumb, 'image/webp', 604_800);
  } catch {
    if (!res.headersSent) {
      sendApiError(res, 502, 'image_failed', '图片获取失败');
    }
  } finally {
    release();
  }
}
