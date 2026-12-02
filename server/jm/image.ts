// SPDX-License-Identifier: GPL-3.0-only
/**
 * JM 图片代理：只接受 /media 路径，由服务端选择图片线路并带 Referer。
 * 章节正文图不落服务端内存缓存；封面做有界 LRU。
 */
import { Readable } from 'node:stream';
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  JM_COVER_CACHE_BYTES,
  JM_IMAGE_CONCURRENCY,
  JM_IMAGE_CONCURRENCY_PER_IP,
  JM_IMAGE_QUEUE_LIMIT,
  JM_IMAGE_QUEUE_TIMEOUT_MS,
  JM_MAX_IMAGE_BYTES,
  JM_UA,
  isKnownJmImageHost,
  normalizeJmOrigin,
} from './config.js';
import {
  jmImageHosts,
  noteJmImageFailure,
  noteJmImageSuccess,
} from './api.js';
import { sendApiError } from '../http/respond.js';
import { getClientIp } from '../api/http.js';
import { upstreamFetch } from '../net/outbound.js';

const MAX_REDIRECTS = 3;
const MAX_HOST_ATTEMPTS = 4;
const IMAGE_TIMEOUT_MS = 15_000;
const SAFE_IMAGE_PATH = /^\/media\/(?:albums|photos|users|library\/album|novels)\//i;
const COVER_PATH = /^\/media\/(?:albums|library\/album|novels)\//i;
const COVER_ENTRY_LIMIT = 2 * 1024 * 1024;
const COVER_TTL_MS = 24 * 60 * 60 * 1000;

interface CoverEntry {
  body: Buffer;
  mime: string;
  at: number;
}

const coverCache = new Map<string, CoverEntry>();
let coverCacheBytes = 0;

function pruneCovers(): void {
  const now = Date.now();
  for (const [key, entry] of coverCache) {
    if (now - entry.at > COVER_TTL_MS) {
      coverCache.delete(key);
      coverCacheBytes -= entry.body.length;
    }
  }
  while (coverCacheBytes > JM_COVER_CACHE_BYTES) {
    const first = coverCache.keys().next().value;
    if (first === undefined) break;
    const entry = coverCache.get(first);
    coverCache.delete(first);
    if (entry) coverCacheBytes -= entry.body.length;
  }
}

function getCover(key: string): CoverEntry | null {
  const entry = coverCache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.at > COVER_TTL_MS) {
    coverCache.delete(key);
    coverCacheBytes -= entry.body.length;
    return null;
  }
  // 刷新 LRU 顺序。
  coverCache.delete(key);
  coverCache.set(key, entry);
  return entry;
}

function putCover(key: string, body: Buffer, mime: string): void {
  if (body.length > COVER_ENTRY_LIMIT) return;
  const existing = coverCache.get(key);
  if (existing) coverCacheBytes -= existing.body.length;
  coverCache.set(key, { body, mime, at: Date.now() });
  coverCacheBytes += body.length;
  pruneCovers();
}

function validImagePath(value: string): string | null {
  if (!value || value.length > 2048) return null;
  if (!value.startsWith('/media/')) return null;
  if (value.includes('\\') || value.includes('\0')) return null;
  const pathname = value.split('?', 1)[0] ?? '';
  if (!SAFE_IMAGE_PATH.test(pathname)) return null;
  for (const segment of pathname.split('/')) {
    let decoded = '';
    try {
      decoded = decodeURIComponent(segment);
    } catch {
      return null;
    }
    if (decoded === '.' || decoded === '..' || decoded.includes('/') || decoded.includes('\\')) {
      return null;
    }
  }
  return value;
}

interface Slot {
  release: () => void;
}

let activeImages = 0;
const waiting: {
  ip: string;
  resolve: (slot: Slot | null) => void;
  timer: ReturnType<typeof setTimeout>;
}[] = [];
const activeByIp = new Map<string, number>();

function canStart(ip: string): boolean {
  return (
    activeImages < JM_IMAGE_CONCURRENCY &&
    (activeByIp.get(ip) ?? 0) < JM_IMAGE_CONCURRENCY_PER_IP
  );
}

function start(ip: string): Slot {
  activeImages += 1;
  activeByIp.set(ip, (activeByIp.get(ip) ?? 0) + 1);
  let released = false;
  return {
    release: () => {
      if (released) return;
      released = true;
      activeImages = Math.max(0, activeImages - 1);
      const nextIpCount = (activeByIp.get(ip) ?? 1) - 1;
      if (nextIpCount <= 0) activeByIp.delete(ip);
      else activeByIp.set(ip, nextIpCount);
      drainQueue();
    },
  };
}

function drainQueue(): void {
  while (waiting.length) {
    const index = waiting.findIndex((entry) => canStart(entry.ip));
    if (index < 0) return;
    const [entry] = waiting.splice(index, 1);
    if (!entry) return;
    clearTimeout(entry.timer);
    entry.resolve(start(entry.ip));
  }
}

function acquireSlot(ip: string): Promise<Slot | null> {
  if (canStart(ip)) return Promise.resolve(start(ip));
  if (waiting.length >= JM_IMAGE_QUEUE_LIMIT) return Promise.resolve(null);
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      const index = waiting.findIndex((entry) => entry.resolve === resolve);
      if (index >= 0) waiting.splice(index, 1);
      resolve(null);
    }, JM_IMAGE_QUEUE_TIMEOUT_MS);
    timer.unref?.();
    waiting.push({ ip, resolve, timer });
  });
}

async function fetchImage(
  path: string,
  signal: AbortSignal,
  chapterHost = '',
): Promise<{ response: Response; host: string } | null> {
  const hosts = jmImageHosts(chapterHost);
  let attempts = 0;
  for (const host of hosts) {
    if (attempts >= MAX_HOST_ATTEMPTS) break;
    attempts += 1;
    let current = new URL(host + path);
    let response: Response | null = null;
    try {
      for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
        const controller = new AbortController();
        const onAbort = () => controller.abort(signal.reason);
        if (signal.aborted) throw signal.reason ?? new Error('aborted');
        signal.addEventListener('abort', onAbort, { once: true });
        const timer = setTimeout(() => controller.abort(new Error('图片请求超时')), IMAGE_TIMEOUT_MS);
        try {
          response = await upstreamFetch(
            current.href,
            {
              headers: {
                'user-agent': JM_UA,
                referer: `${current.origin}/`,
              },
              redirect: 'manual',
              signal: controller.signal,
            },
            'jm',
          );
        } finally {
          clearTimeout(timer);
          signal.removeEventListener('abort', onAbort);
        }
        if (response.status >= 300 && response.status < 400) {
          const location = response.headers.get('location');
          try {
            await response.body?.cancel();
          } catch {
            // 忽略。
          }
          if (!location) break;
          const next = new URL(location, current);
          if (
            next.protocol !== 'https:' ||
            !isKnownJmImageHost(next.origin) ||
            !validImagePath(next.pathname + next.search)
          ) {
            break;
          }
          current = next;
          response = null;
          continue;
        }
        break;
      }
      if (!response || !response.ok) {
        if (response) {
          try {
            await response.body?.cancel();
          } catch {
            // 忽略。
          }
        }
        noteJmImageFailure(host);
        continue;
      }
      const mime = (response.headers.get('content-type') ?? '').split(';', 1)[0]!.trim().toLowerCase();
      if (!mime.startsWith('image/')) {
        try {
          await response.body?.cancel();
        } catch {
          // 忽略。
        }
        noteJmImageFailure(host);
        continue;
      }
      const declared = Number(response.headers.get('content-length') ?? '');
      if (Number.isFinite(declared) && declared > JM_MAX_IMAGE_BYTES) {
        try {
          await response.body?.cancel();
        } catch {
          // 忽略。
        }
        continue;
      }
      noteJmImageSuccess(host);
      return { response, host };
    } catch {
      if (signal.aborted) throw signal.reason ?? new Error('aborted');
      noteJmImageFailure(host);
    }
  }
  return null;
}

async function readLimited(
  response: Response,
  limit: number,
): Promise<Buffer> {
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
      if (total > limit) throw new Error('图片过大');
      chunks.push(chunk);
    }
    return Buffer.concat(chunks, total);
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // 忽略。
    }
  }
}

export async function handleJmImage(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
): Promise<void> {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('allow', 'GET, HEAD');
    sendApiError(res, 405, 'method_not_allowed', 'method not allowed');
    return;
  }
  const path = validImagePath(url.searchParams.get('path') ?? '');
  if (!path) {
    sendApiError(res, 400, 'invalid_path', '图片路径不正确');
    return;
  }
  const requestedHost = normalizeJmOrigin(url.searchParams.get('host') ?? '');
  const chapterHost =
    requestedHost && isKnownJmImageHost(requestedHost) ? requestedHost : '';
  const isCover = COVER_PATH.test(path.split('?', 1)[0] ?? '');
  if (isCover) {
    const cached = getCover(path);
    if (cached) {
      sendImage(res, cached.body, cached.mime, true, req.method === 'HEAD');
      return;
    }
  }

  const ip = getClientIp(req);
  const slot = await acquireSlot(ip);
  if (!slot) {
    res.setHeader('retry-after', '1');
    sendApiError(res, 503, 'image_busy', '图片加载繁忙，请稍后再试');
    return;
  }
  const controller = new AbortController();
  const onClose = () => {
    if (!res.writableEnded) controller.abort(new Error('客户端已断开'));
  };
  res.on('close', onClose);
  try {
    const fetched = await fetchImage(path, controller.signal, chapterHost);
    if (!fetched) {
      sendApiError(res, 502, 'image_failed', '图片获取失败');
      return;
    }
    const mime = (fetched.response.headers.get('content-type') ?? 'image/jpeg')
      .split(';', 1)[0]!
      .trim()
      .toLowerCase();
    if (isCover) {
      const body = await readLimited(fetched.response, JM_MAX_IMAGE_BYTES);
      putCover(path, body, mime);
      sendImage(res, body, mime, true, req.method === 'HEAD');
      return;
    }
    if (req.method === 'HEAD') {
      try {
        await fetched.response.body?.cancel();
      } catch {
        // 忽略。
      }
      const length = fetched.response.headers.get('content-length');
      res.writeHead(200, {
        'content-type': mime,
        ...(length ? { 'content-length': length } : {}),
        'cache-control': 'private, max-age=604800',
        'x-content-type-options': 'nosniff',
      });
      res.end();
      return;
    }
    res.writeHead(200, {
      'content-type': mime,
      'cache-control': 'private, max-age=604800',
      'x-content-type-options': 'nosniff',
    });
    if (!fetched.response.body) {
      res.end();
      return;
    }
    const stream = Readable.fromWeb(fetched.response.body as never);
    let total = 0;
    stream.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total > JM_MAX_IMAGE_BYTES) {
        stream.destroy(new Error('图片过大'));
        res.destroy();
      }
    });
    stream.on('error', () => res.destroy());
    stream.pipe(res);
  } catch (error) {
    if (!res.headersSent && !res.destroyed) {
      sendApiError(res, 502, 'image_failed', '图片获取失败');
    } else {
      res.destroy();
    }
    if (!(error instanceof Error)) return;
  } finally {
    res.off('close', onClose);
    slot.release();
  }
}

function sendImage(
  res: ServerResponse,
  body: Buffer,
  mime: string,
  cover: boolean,
  headOnly: boolean,
): void {
  res.writeHead(200, {
    'content-type': mime,
    'content-length': body.length,
    'cache-control': `private, max-age=${cover ? 86400 : 604800}`,
    'x-content-type-options': 'nosniff',
  });
  res.end(headOnly ? undefined : body);
}
