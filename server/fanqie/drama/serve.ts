/**
 * 短剧视频输出：解密（必要时转码）后的 MP4 按 Range 返回。
 * 不向上游暴露地址、spade_a 或设备身份。
 */

import { createReadStream } from 'node:fs';
import fs from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { sendApiError } from '../../http/respond.js';
import { FanqieError, errorMessage } from '../errors.js';
import { getDramaMedia, type DramaFormat } from './playback.js';

interface ByteRange {
  start: number;
  end: number;
}

function parseRange(
  header: string | undefined,
  size: number,
): ByteRange | 'invalid' | null {
  if (!header) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match) return 'invalid';
  const rawStart = match[1] ?? '';
  const rawEnd = match[2] ?? '';
  if (!rawStart && !rawEnd) return 'invalid';
  let start: number;
  let end: number;
  if (!rawStart) {
    const suffix = Number.parseInt(rawEnd, 10);
    if (!Number.isFinite(suffix) || suffix <= 0) return 'invalid';
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else {
    start = Number.parseInt(rawStart, 10);
    end = rawEnd ? Number.parseInt(rawEnd, 10) : size - 1;
  }
  if (!Number.isFinite(start) || !Number.isFinite(end)) return 'invalid';
  if (start < 0 || start >= size) return 'invalid';
  if (end < start) return 'invalid';
  return { start, end: Math.min(end, size - 1) };
}

const CACHE_CONTROL = 'private, max-age=604800, immutable';

function commonHeaders(
  res: ServerResponse,
  size: number,
  codec: string,
  definition: string,
  etag: string,
): void {
  res.setHeader('content-type', 'video/mp4');
  res.setHeader('accept-ranges', 'bytes');
  res.setHeader('cache-control', CACHE_CONTROL);
  res.setHeader('etag', etag);
  res.setHeader('x-content-type-options', 'nosniff');
  res.setHeader('x-drama-codec', codec);
  res.setHeader('x-drama-quality', definition);
  res.setHeader('content-length', String(size));
}

export async function serveDramaStream(
  req: IncomingMessage,
  res: ServerResponse,
  vid: string,
  quality: string,
  format: DramaFormat,
): Promise<void> {
  try {
    const media = await getDramaMedia(vid, quality, format);
    const stat = await fs.stat(media.file);
    const size = stat.size;
    // 同一 vid + 清晰度 + 格式的内容不会变；让浏览器自己缓存整段视频，
    // 回刷/重看不再打服务器。
    const etag = `"${vid}-${quality}-${format}-${size}"`;
    const ifNoneMatch = req.headers['if-none-match'];
    if (
      typeof ifNoneMatch === 'string' &&
      ifNoneMatch
        .split(',')
        .map((value) => value.trim())
        .includes(etag)
    ) {
      res.statusCode = 304;
      res.setHeader('cache-control', CACHE_CONTROL);
      res.setHeader('etag', etag);
      res.end();
      return;
    }
    const range = parseRange(req.headers.range, size);
    if (range === 'invalid') {
      res.statusCode = 416;
      res.setHeader('content-range', `bytes */${size}`);
      res.end();
      return;
    }
    if (!range) {
      commonHeaders(res, size, media.codec, media.definition, etag);
      res.statusCode = 200;
      if (req.method === 'HEAD') {
        res.end();
        return;
      }
      const stream = createReadStream(media.file);
      stream.on('error', () => {
        if (!res.headersSent) {
          sendApiError(res, 500, 'drama_read_failed', '视频读取失败');
        } else {
          res.destroy();
        }
      });
      stream.pipe(res);
      return;
    }
    const length = range.end - range.start + 1;
    commonHeaders(res, length, media.codec, media.definition, etag);
    res.statusCode = 206;
    res.setHeader(
      'content-range',
      `bytes ${range.start}-${range.end}/${size}`,
    );
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    const stream = createReadStream(media.file, {
      start: range.start,
      end: range.end,
    });
    stream.on('error', () => {
      if (!res.headersSent) {
        sendApiError(res, 500, 'drama_read_failed', '视频读取失败');
      } else {
        res.destroy();
      }
    });
    stream.pipe(res);
  } catch (error) {
    if (res.headersSent || res.writableEnded) {
      res.destroy();
      return;
    }
    if (error instanceof FanqieError) {
      sendApiError(res, error.status, error.code, error.message);
      return;
    }
    console.warn(`fanqie drama stream failed: ${errorMessage(error)}`);
    sendApiError(res, 502, 'drama_unavailable', '短剧视频暂时取不到');
  }
}
