/**
 * 听书音频输出：解密后的 m4a 按 Range 返回给浏览器 <audio>。
 *
 * 音频内容对同一章是稳定的，所以允许客户端缓存；但接口本身不暴露上游
 * 地址和密钥。
 */

import { createReadStream } from 'node:fs';
import fs from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { sendApiError } from '../../http/respond.js';
import { FanqieError, errorMessage } from '../errors.js';
import { getFanqieClient } from '../service.js';
import { getDecryptedAudio } from '../endpoints/audio.js';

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

function commonHeaders(res: ServerResponse, size: number): void {
  res.setHeader('content-type', 'audio/mp4');
  res.setHeader('accept-ranges', 'bytes');
  res.setHeader('cache-control', 'private, max-age=3600');
  res.setHeader('x-content-type-options', 'nosniff');
  res.setHeader('content-length', String(size));
}

function sendBuffer(
  req: IncomingMessage,
  res: ServerResponse,
  data: Buffer,
): void {
  const range = parseRange(req.headers.range, data.length);
  if (range === 'invalid') {
    res.statusCode = 416;
    res.setHeader('content-range', `bytes */${data.length}`);
    res.end();
    return;
  }
  if (!range) {
    commonHeaders(res, data.length);
    res.statusCode = 200;
    if (req.method === 'HEAD') res.end();
    else res.end(data);
    return;
  }
  const length = range.end - range.start + 1;
  commonHeaders(res, length);
  res.statusCode = 206;
  res.setHeader(
    'content-range',
    `bytes ${range.start}-${range.end}/${data.length}`,
  );
  if (req.method === 'HEAD') res.end();
  else res.end(data.subarray(range.start, range.end + 1));
}

async function sendFile(
  req: IncomingMessage,
  res: ServerResponse,
  file: string,
): Promise<void> {
  const stat = await fs.stat(file);
  const size = stat.size;
  const range = parseRange(req.headers.range, size);
  if (range === 'invalid') {
    res.statusCode = 416;
    res.setHeader('content-range', `bytes */${size}`);
    res.end();
    return;
  }
  if (!range) {
    commonHeaders(res, size);
    res.statusCode = 200;
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    const stream = createReadStream(file);
    stream.on('error', () => {
      if (!res.headersSent) {
        sendApiError(res, 500, 'audio_read_failed', '音频读取失败');
      } else {
        res.destroy();
      }
    });
    stream.pipe(res);
    return;
  }
  const length = range.end - range.start + 1;
  commonHeaders(res, length);
  res.statusCode = 206;
  res.setHeader('content-range', `bytes ${range.start}-${range.end}/${size}`);
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  const stream = createReadStream(file, {
    start: range.start,
    end: range.end,
  });
  stream.on('error', () => {
    if (!res.headersSent) {
      sendApiError(res, 500, 'audio_read_failed', '音频读取失败');
    } else {
      res.destroy();
    }
  });
  stream.pipe(res);
}

export async function serveAudio(
  req: IncomingMessage,
  res: ServerResponse,
  bookId: string,
  itemId: string,
  toneId: string,
): Promise<void> {
  try {
    const cached = await getDecryptedAudio(
      getFanqieClient(),
      bookId,
      itemId,
      toneId,
    );
    if (cached.file) {
      await sendFile(req, res, cached.file);
      return;
    }
    if (cached.data) {
      sendBuffer(req, res, cached.data);
      return;
    }
    sendApiError(res, 502, 'audio_unavailable', '音频暂时取不到');
  } catch (error) {
    if (res.headersSent || res.writableEnded) {
      res.destroy();
      return;
    }
    if (error instanceof FanqieError) {
      sendApiError(res, error.status, error.code, error.message);
      return;
    }
    console.warn(`fanqie audio stream failed: ${errorMessage(error)}`);
    sendApiError(res, 502, 'audio_unavailable', '音频暂时取不到');
  }
}
