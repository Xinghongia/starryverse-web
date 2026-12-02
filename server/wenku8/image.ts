import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  WENKU8_IMAGE_CACHE_BYTES,
  WENKU8_IMAGE_CONCURRENCY,
  WENKU8_IMAGE_CONCURRENCY_PER_IP,
  WENKU8_IMAGE_QUEUE_LIMIT,
  WENKU8_IMAGE_QUEUE_TIMEOUT_MS,
  isKnownWenku8ImageHost,
} from './config.js';
import { Wenku8Error, wenku8Image } from './client.js';
import { getClientIp } from '../api/http.js';
import { sendApiError } from '../http/respond.js';

const IMAGE_TTL_MS = 24 * 60 * 60 * 1000;
const IMAGE_ENTRY_LIMIT = 4 * 1024 * 1024;

interface CacheEntry {
  body: Buffer;
  mime: string;
  at: number;
}

const cache = new Map<string, CacheEntry>();
let cacheBytes = 0;

function prune(now = Date.now()): void {
  for (const [key, entry] of cache) {
    if (now - entry.at > IMAGE_TTL_MS) {
      cache.delete(key);
      cacheBytes -= entry.body.length;
    }
  }
  while (cacheBytes > WENKU8_IMAGE_CACHE_BYTES) {
    const first = cache.keys().next().value;
    if (first === undefined) break;
    const entry = cache.get(first);
    cache.delete(first);
    if (entry) cacheBytes -= entry.body.length;
  }
}

function getCached(key: string): CacheEntry | null {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.at > IMAGE_TTL_MS) {
    cache.delete(key);
    cacheBytes -= entry.body.length;
    return null;
  }
  cache.delete(key);
  cache.set(key, entry);
  return entry;
}

function putCached(key: string, body: Buffer, mime: string): void {
  if (body.length > IMAGE_ENTRY_LIMIT) return;
  const existing = cache.get(key);
  if (existing) cacheBytes -= existing.body.length;
  cache.set(key, { body, mime, at: Date.now() });
  cacheBytes += body.length;
  prune();
}

let active = 0;
const waiting: {
  ip: string;
  resolve: (release: (() => void) | null) => void;
  timer: ReturnType<typeof setTimeout>;
}[] = [];
const activeByIp = new Map<string, number>();

function canStart(ip: string): boolean {
  return (
    active < WENKU8_IMAGE_CONCURRENCY &&
    (activeByIp.get(ip) ?? 0) < WENKU8_IMAGE_CONCURRENCY_PER_IP
  );
}

function start(ip: string): () => void {
  active += 1;
  activeByIp.set(ip, (activeByIp.get(ip) ?? 0) + 1);
  let released = false;
  return () => {
    if (released) return;
    released = true;
    active = Math.max(0, active - 1);
    const next = (activeByIp.get(ip) ?? 1) - 1;
    if (next <= 0) activeByIp.delete(ip);
    else activeByIp.set(ip, next);
    drain();
  };
}

function drain(): void {
  while (waiting.length) {
    const index = waiting.findIndex((entry) => canStart(entry.ip));
    if (index < 0) return;
    const [entry] = waiting.splice(index, 1);
    if (!entry) return;
    clearTimeout(entry.timer);
    entry.resolve(start(entry.ip));
  }
}

function acquire(ip: string): Promise<(() => void) | null> {
  if (canStart(ip)) return Promise.resolve(start(ip));
  if (waiting.length >= WENKU8_IMAGE_QUEUE_LIMIT) return Promise.resolve(null);
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      const index = waiting.findIndex((entry) => entry.resolve === resolve);
      if (index >= 0) waiting.splice(index, 1);
      resolve(null);
    }, WENKU8_IMAGE_QUEUE_TIMEOUT_MS);
    timer.unref?.();
    waiting.push({ ip, resolve, timer });
  });
}

function validImageUrl(value: string): string | null {
  if (!value || value.length > 2048) return null;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  if (!isKnownWenku8ImageHost(url.origin)) return null;
  if (!/\.(?:jpe?g|png|webp|gif)(?:$|\?)/i.test(url.pathname)) return null;
  if (url.hostname === 'img.wenku8.com' && !url.pathname.startsWith('/image/')) {
    return null;
  }
  return url.toString();
}

export function wenku8ImageProxyUrl(value: string): string {
  return `/api/wenku8/img?u=${encodeURIComponent(value)}`;
}

export async function handleWenku8Image(
  req: IncomingMessage,
  res: ServerResponse,
  imageUrl: string,
): Promise<void> {
  const url = validImageUrl(imageUrl);
  if (!url) {
    sendApiError(res, 400, 'invalid_image', '图片地址无效');
    return;
  }
  const cached = getCached(url);
  if (cached) {
    res.writeHead(200, {
      'content-type': cached.mime,
      'content-length': cached.body.length,
      'cache-control': 'public, max-age=86400',
      'x-content-type-options': 'nosniff',
    });
    res.end(cached.body);
    return;
  }
  const ip = getClientIp(req);
  const release = await acquire(ip);
  if (!release) {
    sendApiError(res, 429, 'too_many_requests', '图片请求过多，请稍后再试');
    return;
  }
  try {
    const image = await wenku8Image(url, 'https://www.wenku8.cc/');
    putCached(url, image.body, image.mime);
    res.writeHead(200, {
      'content-type': image.mime,
      'content-length': image.body.length,
      'cache-control': 'public, max-age=86400',
      'x-content-type-options': 'nosniff',
    });
    res.end(image.body);
  } catch (error) {
    if (error instanceof Wenku8Error) {
      sendApiError(res, error.status, error.code, error.message);
      return;
    }
    sendApiError(res, 502, 'upstream_unavailable', '图片加载失败');
  } finally {
    release();
  }
}

export function resetWenku8ImageForTests(): void {
  cache.clear();
  cacheBytes = 0;
  active = 0;
  waiting.length = 0;
  activeByIp.clear();
}
