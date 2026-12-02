import { createDecipheriv } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { Readable } from 'node:stream';
import { sendApiError } from '../http/respond.js';
import {
  GALLERY_BASE,
  GALLERY_SEGMENT_HOST,
  GALLERY_TIMEOUT_MS,
  GALLERY_UA,
  GALLERY_VIDEO_CONCURRENCY,
  GALLERY_VIDEO_HOST,
} from './config.js';
import { GalleryError, postDetail } from './client.js';
import { upstreamFetch } from '../net/outbound.js';

const MASTER_TTL_MS = 30 * 60 * 1000;
const MAX_PLAYLIST_BYTES = 512 * 1024;
const MAX_SEGMENT_BYTES = 64 * 1024 * 1024;
const SEGMENT_TIMEOUT_MS = 60_000;

const masterCache = new Map<number, { url: string; at: number }>();
const masterInflight = new Map<number, Promise<string>>();

let activeSegments = 0;
const segmentQueue: (() => void)[] = [];

function releaseSegment(): void {
  activeSegments = Math.max(0, activeSegments - 1);
  const next = segmentQueue.shift();
  if (next) {
    activeSegments += 1;
    next();
  }
}

function acquireSegment(): Promise<() => void> | null {
  if (activeSegments < GALLERY_VIDEO_CONCURRENCY) {
    activeSegments += 1;
    return Promise.resolve(releaseSegment);
  }
  if (segmentQueue.length >= 12) return null;
  return new Promise((resolve) => {
    segmentQueue.push(() => resolve(releaseSegment));
  });
}

async function readLimited(
  response: Response,
  limit: number,
): Promise<string> {
  if (!response.body) return '';
  const reader = response.body.getReader();
  const chunks: Buffer[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const chunk = Buffer.from(value);
      total += chunk.length;
      if (total > limit) throw new GalleryError('视频响应过大', 502, 'video_too_large');
      chunks.push(chunk);
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // 忽略。
    }
  }
  return Buffer.concat(chunks, total).toString('utf8');
}

function isExpiredError(error: unknown): boolean {
  return (
    error instanceof GalleryError &&
    (error.status === 401 || error.status === 403 || error.status === 410)
  );
}

export function decryptVideoUrl(html: string): string {
  const encoded = /const\s+videoURL\s*=\s*'([^']+)'/.exec(html)?.[1] ?? '';
  const keyText =
    /decryptLink\(videoURL,\s*'([0-9a-fA-F]{32})'\)/.exec(html)?.[1] ?? '';
  if (!encoded || !keyText) return '';
  let raw: Buffer;
  try {
    raw = Buffer.from(encoded, 'base64');
  } catch {
    return '';
  }
  if (raw.length < 32 || (raw.length - 16) % 16 !== 0) return '';
  try {
    const decipher = createDecipheriv(
      'aes-256-cbc',
      Buffer.from(keyText, 'utf8'),
      raw.subarray(0, 16),
    );
    const url = Buffer.concat([
      decipher.update(raw.subarray(16)),
      decipher.final(),
    ]).toString('utf8');
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' || parsed.hostname !== GALLERY_VIDEO_HOST) {
      return '';
    }
    return url;
  } catch {
    return '';
  }
}

async function fetchEmbedHtml(uuid: string, slug: string): Promise<string> {
  const url = `https://${GALLERY_VIDEO_HOST}/embed/${uuid}`;
  let response: Response;
  try {
    response = await upstreamFetch(url, {
      headers: {
        'user-agent': GALLERY_UA,
        referer: `${GALLERY_BASE}/${slug}/`,
        accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      },
      signal: AbortSignal.timeout(GALLERY_TIMEOUT_MS),
      redirect: 'follow',
    }, 'gallery');
  } catch {
    throw new GalleryError('视频上游连接失败', 502, 'video_unavailable');
  }
  if (!response.ok) {
    try {
      await response.body?.cancel();
    } catch {
      // 忽略。
    }
    throw new GalleryError(
      `视频上游返回 ${response.status}`,
      response.status,
      'video_unavailable',
    );
  }
  return readLimited(response, MAX_PLAYLIST_BYTES);
}

async function masterUrlFor(postId: number, force = false): Promise<string> {
  const cached = masterCache.get(postId);
  if (!force && cached && Date.now() - cached.at < MASTER_TTL_MS) {
    return cached.url;
  }
  const pending = masterInflight.get(postId);
  if (!force && pending) return pending;
  const task = (async () => {
    const detail = await postDetail(postId);
    if (!detail.videoId) {
      throw new GalleryError('这个帖子没有视频', 404, 'no_video');
    }
    const html = await fetchEmbedHtml(detail.videoId, detail.slug);
    const url = decryptVideoUrl(html);
    if (!url) {
      throw new GalleryError('视频地址解析失败', 502, 'video_unavailable');
    }
    masterCache.set(postId, { url, at: Date.now() });
    return url;
  })().finally(() => {
    masterInflight.delete(postId);
  });
  masterInflight.set(postId, task);
  return task;
}

async function fetchPlaylist(url: string): Promise<string> {
  let response: Response;
  try {
    response = await upstreamFetch(url, {
      headers: {
        'user-agent': GALLERY_UA,
        referer: `${GALLERY_BASE}/`,
        accept: 'application/vnd.apple.mpegurl, application/x-mpegURL, */*',
      },
      signal: AbortSignal.timeout(GALLERY_TIMEOUT_MS),
      redirect: 'follow',
    }, 'gallery');
  } catch {
    throw new GalleryError('视频播放列表连接失败', 502, 'video_unavailable');
  }
  if (!response.ok) {
    try {
      await response.body?.cancel();
    } catch {
      // 忽略。
    }
    throw new GalleryError(
      `视频播放列表返回 ${response.status}`,
      response.status,
      'video_unavailable',
    );
  }
  return readLimited(response, MAX_PLAYLIST_BYTES);
}

function absoluteUrl(value: string, base: string): string {
  try {
    return new URL(value, base).href;
  } catch {
    return '';
  }
}

export function isAllowedVariantUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (
      url.protocol === 'https:' &&
      url.hostname === GALLERY_VIDEO_HOST &&
      url.pathname.startsWith('/api-embed/') &&
      /\.m3u8$/i.test(url.pathname)
    );
  } catch {
    return false;
  }
}

export function isAllowedSegmentUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (
      url.protocol === 'https:' &&
      url.hostname === GALLERY_SEGMENT_HOST &&
      /^\/[0-9a-f-]{36}\//i.test(url.pathname) &&
      /\.(?:ts|m4s|mp4|aac|key|vtt)$/i.test(url.pathname)
    );
  } catch {
    return false;
  }
}

function encodeUrlParam(value: string): string {
  return Buffer.from(value, 'utf8').toString('base64url');
}

function decodeUrlParam(value: string): string {
  try {
    return Buffer.from(value, 'base64url').toString('utf8');
  } catch {
    return '';
  }
}

function rewritePlaylist(
  text: string,
  baseUrl: string,
  mapUrl: (url: string) => string,
  allowed: (url: string) => boolean,
): string {
  const lines = text.split(/\r?\n/);
  const out: string[] = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      out.push(line);
      continue;
    }
    if (trimmed.startsWith('#')) {
      out.push(
        line.replace(/URI="([^"]+)"/g, (match, uri: string) => {
          const absolute = absoluteUrl(uri, baseUrl);
          return absolute && allowed(absolute)
            ? `URI="${mapUrl(absolute)}"`
            : match;
        }),
      );
      continue;
    }
    const absolute = absoluteUrl(trimmed, baseUrl);
    out.push(absolute && allowed(absolute) ? mapUrl(absolute) : line);
  }
  return out.join('\n');
}

function playlistUrl(postId: number, url: string): string {
  return `/api/gallery/video/${postId}/playlist?u=${encodeUrlParam(url)}`;
}

function segmentUrl(postId: number, url: string): string {
  return `/api/gallery/video/${postId}/segment?u=${encodeUrlParam(url)}`;
}

function sendPlaylist(res: ServerResponse, body: string): void {
  res.writeHead(200, {
    'content-type': 'application/vnd.apple.mpegurl; charset=utf-8',
    'content-length': Buffer.byteLength(body),
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  });
  res.end(body);
}

async function freshVariantUrl(
  postId: number,
  pathname: string,
): Promise<string> {
  const master = await masterUrlFor(postId, true);
  const text = await fetchPlaylist(master);
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const absolute = absoluteUrl(trimmed, master);
    if (!absolute) continue;
    try {
      if (new URL(absolute).pathname === pathname) return absolute;
    } catch {
      // 忽略。
    }
  }
  throw new GalleryError('视频线路已过期', 502, 'video_unavailable');
}

export async function handleVideoMaster(
  res: ServerResponse,
  postId: number,
): Promise<void> {
  const master = await masterUrlFor(postId);
  let text: string;
  try {
    text = await fetchPlaylist(master);
  } catch (error) {
    if (!isExpiredError(error)) throw error;
    const fresh = await masterUrlFor(postId, true);
    text = await fetchPlaylist(fresh);
  }
  const body = rewritePlaylist(
    text,
    master,
    (url) => playlistUrl(postId, url),
    isAllowedVariantUrl,
  );
  sendPlaylist(res, body);
}

export async function handleVideoPlaylist(
  res: ServerResponse,
  postId: number,
  encoded: string,
): Promise<void> {
  const target = decodeUrlParam(encoded);
  if (!isAllowedVariantUrl(target)) {
    sendApiError(res, 400, 'invalid_video_url', '视频地址不正确');
    return;
  }
  let base = target;
  let text: string;
  try {
    text = await fetchPlaylist(target);
  } catch (error) {
    if (!isExpiredError(error)) throw error;
    base = await freshVariantUrl(postId, new URL(target).pathname);
    text = await fetchPlaylist(base);
  }
  const body = rewritePlaylist(
    text,
    base,
    (url) => segmentUrl(postId, url),
    isAllowedSegmentUrl,
  );
  sendPlaylist(res, body);
}

export async function handleVideoSegment(
  req: IncomingMessage,
  res: ServerResponse,
  encoded: string,
): Promise<void> {
  const target = decodeUrlParam(encoded);
  if (!isAllowedSegmentUrl(target)) {
    sendApiError(res, 400, 'invalid_video_url', '视频分片地址不正确');
    return;
  }
  const release = await acquireSegment();
  if (!release) {
    res.setHeader('retry-after', '1');
    sendApiError(res, 503, 'video_busy', '视频加载繁忙，请稍后再试');
    return;
  }
  const controller = new AbortController();
  const onClose = () => {
    if (!res.writableEnded) controller.abort(new Error('客户端已断开'));
  };
  res.on('close', onClose);
  try {
    const headers: Record<string, string> = {
      'user-agent': GALLERY_UA,
      referer: `${GALLERY_BASE}/`,
      accept: '*/*',
    };
    const range = req.headers.range;
    if (range) headers.range = range;
    let response: Response;
    try {
      response = await upstreamFetch(target, {
        headers,
        signal: AbortSignal.timeout(SEGMENT_TIMEOUT_MS),
        redirect: 'follow',
      }, 'gallery');
    } catch {
      sendApiError(res, 502, 'video_unavailable', '视频分片获取失败');
      return;
    }
    if (!response.ok && response.status !== 206) {
      try {
        await response.body?.cancel();
      } catch {
        // 忽略。
      }
      sendApiError(res, 502, 'video_unavailable', '视频分片获取失败');
      return;
    }
    const contentType =
      response.headers.get('content-type') ?? 'application/octet-stream';
    const contentLength = response.headers.get('content-length');
    const contentRange = response.headers.get('content-range');
    res.writeHead(response.status, {
      'content-type': contentType,
      ...(contentLength ? { 'content-length': contentLength } : {}),
      ...(contentRange ? { 'content-range': contentRange } : {}),
      'accept-ranges': 'bytes',
      'cache-control': 'private, max-age=3600',
      'x-content-type-options': 'nosniff',
    });
    if (req.method === 'HEAD' || !response.body) {
      try {
        await response.body?.cancel();
      } catch {
        // 忽略。
      }
      res.end();
      return;
    }
    const stream = Readable.fromWeb(response.body as never);
    let total = 0;
    stream.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total > MAX_SEGMENT_BYTES) {
        stream.destroy(new Error('视频分片过大'));
        res.destroy();
      }
    });
    stream.on('error', () => res.destroy());
    stream.pipe(res);
  } finally {
    res.off('close', onClose);
    release();
  }
}
