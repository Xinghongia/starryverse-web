/**
 * 运行时反向代理：/myuko 官方接口 + /stream 播放流。
 *
 * 开发期由 Vite 插件复用这里的 handleStream；生产容器由 server/index.ts
 * 同时挂载 /myuko 和 /stream，保证静态页面和接口同源。
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import http from 'node:http';
import https from 'node:https';
import { request as undiciRequest } from 'undici';
import {
  outboundDispatcherFor,
  outboundProxyUrlFor,
  type OutboundChannel,
} from './net/outbound.js';

const MAX_REDIRECTS = 4;
const UPSTREAM_TIMEOUT_MS = 30_000;

export const DEFAULT_MYUKO_UPSTREAM = 'https://qbfbf.zshtys888.com';

const HOP_BY_HOP = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'proxy-connection',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
]);

const STREAM_ALLOW_HOSTS = (process.env.STREAM_ALLOW_HOSTS ?? '')
  .split(',')
  .map((entry) => entry.trim().toLowerCase())
  .filter(Boolean);

function isPrivateHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (host === 'localhost' || host.endsWith('.local')) return true;
  if (host === '::1' || host === '0.0.0.0') return true;
  if (/^127\./.test(host) || /^10\./.test(host) || /^192\.168\./.test(host)) {
    return true;
  }
  if (/^169\.254\./.test(host)) return true;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(host)) return true;
  if (/^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(host)) return true;
  if (host.includes(':')) {
    if (host.startsWith('fc') || host.startsWith('fd') || host.startsWith('fe80:')) {
      return true;
    }
    if (host.startsWith('::ffff:')) return isPrivateHost(host.slice(7));
  }
  return false;
}

function streamHostAllowed(hostname: string): boolean {
  if (!STREAM_ALLOW_HOSTS.length) return true;
  const host = hostname.toLowerCase();
  return STREAM_ALLOW_HOSTS.some(
    (entry) => host === entry || host.endsWith(`.${entry}`),
  );
}

function proxyUrl(target: string): string {
  return `/stream?url=${encodeURIComponent(target)}`;
}

/** 把 m3u8 里的相对/绝对 URI 全部改写成代理地址。 */
function rewritePlaylist(text: string, base: URL): string {
  return text
    .split(/\r?\n/)
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed) return line;
      if (trimmed.startsWith('#')) {
        return line.replace(/URI="([^"]+)"/g, (match, uri: string) => {
          try {
            return `URI="${proxyUrl(new URL(uri, base).toString())}"`;
          } catch {
            return match;
          }
        });
      }
      try {
        return proxyUrl(new URL(trimmed, base).toString());
      } catch {
        return line;
      }
    })
    .join('\n');
}

function fail(res: ServerResponse, status: number, message: string): void {
  if (res.destroyed || res.writableEnded) return;
  if (res.headersSent) {
    res.destroy();
    return;
  }
  res.statusCode = status;
  res.setHeader('content-type', 'text/plain; charset=utf-8');
  res.end(message);
}

function abortOnClientClose(res: ServerResponse, request: http.ClientRequest): void {
  res.once('close', () => {
    if (!res.writableEnded) request.destroy();
  });
}

function streamHeaders(req: IncomingMessage): Record<string, string> {
  const headers: Record<string, string> = {
    'user-agent': 'okhttp/3.12.1',
    accept: '*/*',
    'accept-encoding': 'identity',
  };
  for (const [key, value] of Object.entries(req.headers)) {
    if (value === undefined) continue;
    const lower = key.toLowerCase();
    // 解析站的 X-Goepp-* 签名头必须原样转发，其余只带 accept 类头。
    if (lower === 'accept' || lower === 'accept-language' || lower.startsWith('x-')) {
      headers[lower] = Array.isArray(value) ? value.join(', ') : value;
    }
  }
  if (req.headers.range) headers.range = String(req.headers.range);
  return headers;
}

function headerText(
  headers: Record<string, string | string[] | undefined>,
  name: string,
): string {
  const value = headers[name];
  return Array.isArray(value) ? value.join(', ') : (value ?? '');
}

/** 代理线路：用 undici 的 ProxyAgent 走隧道，播放列表仍然在本站改写。 */
async function proxiedRequestTarget(
  target: URL,
  req: IncomingMessage,
  res: ServerResponse,
  depth: number,
  channel: OutboundChannel,
): Promise<void> {
  const controller = new AbortController();
  const onClose = () => {
    if (!res.writableEnded) controller.abort();
  };
  res.once('close', onClose);
  try {
    const response = await undiciRequest(target, {
      method: 'GET',
      headers: streamHeaders(req),
      dispatcher: outboundDispatcherFor(channel),
      headersTimeout: UPSTREAM_TIMEOUT_MS,
      bodyTimeout: 120_000,
      signal: controller.signal,
    });
    const status = response.statusCode;
    const location = headerText(response.headers, 'location');
    if (location && status >= 300 && status < 400) {
      response.body.destroy();
      res.off('close', onClose);
      if (depth >= MAX_REDIRECTS) {
        fail(res, 502, 'too many redirects');
        return;
      }
      try {
        const next = new URL(location, target);
        if (next.protocol !== 'http:' && next.protocol !== 'https:') {
          fail(res, 502, 'bad redirect');
          return;
        }
        if (isPrivateHost(next.hostname) || !streamHostAllowed(next.hostname)) {
          fail(res, 403, 'blocked host');
          return;
        }
        requestTarget(next, req, res, depth + 1, channel);
      } catch {
        fail(res, 502, 'bad redirect');
      }
      return;
    }

    const contentType = headerText(response.headers, 'content-type');
    const isPlaylist =
      contentType.includes('mpegurl') ||
      target.pathname.toLowerCase().endsWith('.m3u8');

    if (isPlaylist) {
      const text = await response.body.text();
      const body = text.startsWith('#EXTM3U')
        ? rewritePlaylist(text, target)
        : text;
      res.statusCode = 200;
      res.setHeader(
        'content-type',
        'application/vnd.apple.mpegurl; charset=utf-8',
      );
      res.setHeader('cache-control', 'no-store');
      res.end(body);
      return;
    }

    res.statusCode = status;
    for (const key of [
      'content-type',
      'content-length',
      'content-range',
      'accept-ranges',
      'cache-control',
    ]) {
      const value = response.headers[key];
      if (value !== undefined) res.setHeader(key, value);
    }
    response.body.pipe(res);
    response.body.on('error', () => res.destroy());
  } catch {
    fail(res, 502, 'upstream unreachable');
  }
}

function requestTarget(
  target: URL,
  req: IncomingMessage,
  res: ServerResponse,
  depth: number,
  channel: OutboundChannel,
): void {
  if (outboundProxyUrlFor(channel)) {
    void proxiedRequestTarget(target, req, res, depth, channel);
    return;
  }
  const transport = target.protocol === 'https:' ? https : http;
  const headers = streamHeaders(req);

  const upstream = transport.request(
    target,
    { method: 'GET', headers, timeout: UPSTREAM_TIMEOUT_MS },
    (upstreamRes) => {
      const status = upstreamRes.statusCode ?? 502;
      const location = upstreamRes.headers.location;
      if (location && status >= 300 && status < 400) {
        upstreamRes.resume();
        if (depth >= MAX_REDIRECTS) {
          fail(res, 502, 'too many redirects');
          return;
        }
        try {
          const next = new URL(location, target);
          if (next.protocol !== 'http:' && next.protocol !== 'https:') {
            fail(res, 502, 'bad redirect');
            return;
          }
          if (isPrivateHost(next.hostname) || !streamHostAllowed(next.hostname)) {
            fail(res, 403, 'blocked host');
            return;
          }
          requestTarget(next, req, res, depth + 1, channel);
        } catch {
          fail(res, 502, 'bad redirect');
        }
        return;
      }

      const contentType = String(upstreamRes.headers['content-type'] ?? '');
      const isPlaylist =
        contentType.includes('mpegurl') ||
        target.pathname.toLowerCase().endsWith('.m3u8');

      if (isPlaylist) {
        const chunks: Buffer[] = [];
        upstreamRes.on('data', (chunk: Buffer) => chunks.push(chunk));
        upstreamRes.on('error', () => fail(res, 502, 'upstream error'));
        upstreamRes.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          const body = text.startsWith('#EXTM3U')
            ? rewritePlaylist(text, target)
            : text;
          res.statusCode = 200;
          res.setHeader('content-type', 'application/vnd.apple.mpegurl; charset=utf-8');
          res.setHeader('cache-control', 'no-store');
          res.end(body);
        });
        return;
      }

      res.statusCode = status;
      for (const key of [
        'content-type',
        'content-length',
        'content-range',
        'accept-ranges',
        'cache-control',
      ]) {
        const value = upstreamRes.headers[key];
        if (value !== undefined) res.setHeader(key, value);
      }
      upstreamRes.pipe(res);
      upstreamRes.on('error', () => res.destroy());
    },
  );

  abortOnClientClose(res, upstream);
  upstream.on('timeout', () => upstream.destroy(new Error('upstream timeout')));
  upstream.on('error', () => fail(res, 502, 'upstream unreachable'));
  upstream.end();
}

export function handleStream(req: IncomingMessage, res: ServerResponse): void {
  if (req.method !== 'GET') {
    fail(res, 405, 'method not allowed');
    return;
  }
  const requestUrl = new URL(req.url ?? '/', 'http://localhost');
  const raw = requestUrl.searchParams.get('url');
  if (!raw) {
    fail(res, 400, 'missing url');
    return;
  }
  let target: URL;
  try {
    target = new URL(raw);
  } catch {
    fail(res, 400, 'bad url');
    return;
  }
  if (target.protocol !== 'http:' && target.protocol !== 'https:') {
    fail(res, 400, 'bad protocol');
    return;
  }
  if (isPrivateHost(target.hostname) || !streamHostAllowed(target.hostname)) {
    fail(res, 403, 'blocked host');
    return;
  }
  requestTarget(target, req, res, 0, 'myuko');
}

/** 代理线路的 /myuko：保留原始方法、请求体和响应头。 */
async function proxiedMyuko(
  req: IncomingMessage,
  res: ServerResponse,
  target: URL,
  headers: Record<string, string>,
): Promise<void> {
  const controller = new AbortController();
  res.once('close', () => {
    if (!res.writableEnded) controller.abort();
  });
  const method = req.method ?? 'GET';
  try {
    const response = await undiciRequest(target, {
      method,
      headers,
      body: method === 'GET' || method === 'HEAD' ? undefined : req,
      dispatcher: outboundDispatcherFor('myuko'),
      headersTimeout: UPSTREAM_TIMEOUT_MS,
      bodyTimeout: 120_000,
      signal: controller.signal,
    });
    res.statusCode = response.statusCode;
    for (const [key, value] of Object.entries(response.headers)) {
      if (value === undefined) continue;
      if (HOP_BY_HOP.has(key.toLowerCase())) continue;
      res.setHeader(key, value);
    }
    response.body.pipe(res);
    response.body.on('error', () => res.destroy());
  } catch {
    fail(res, 502, 'upstream unreachable');
  }
}

/**
 * 官方接口同源转发。请求体和响应体都按原始字节透传，不解析 ESDK，
 * 因此加密请求、指纹头、Authorization 和 x-encrypted 响应都能保持原样。
 */
export function handleMyuko(
  req: IncomingMessage,
  res: ServerResponse,
  upstream = process.env.MYUKO_UPSTREAM ?? DEFAULT_MYUKO_UPSTREAM,
): void {
  let base: URL;
  try {
    base = new URL(upstream);
  } catch {
    fail(res, 500, 'bad upstream');
    return;
  }
  if (base.protocol !== 'http:' && base.protocol !== 'https:') {
    fail(res, 500, 'bad upstream protocol');
    return;
  }

  const requestUrl = new URL(req.url ?? '/', 'http://localhost');
  const targetPath = requestUrl.pathname.replace(/^\/myuko/, '') || '/';
  // 直接改 pathname，避免 /myuko//evil.com 被当成协议相对地址换掉主机。
  const target = new URL(base.origin);
  target.pathname = targetPath;
  target.search = requestUrl.search;
  const transport = target.protocol === 'https:' ? https : http;

  const headers: Record<string, string> = {};
  for (const [key, value] of Object.entries(req.headers)) {
    if (value === undefined) continue;
    const lower = key.toLowerCase();
    if (lower === 'host' || HOP_BY_HOP.has(lower)) continue;
    headers[lower] = Array.isArray(value) ? value.join(', ') : value;
  }

  if (outboundProxyUrlFor('myuko')) {
    void proxiedMyuko(req, res, target, headers);
    return;
  }

  const upstreamReq = transport.request(
    target,
    {
      method: req.method ?? 'GET',
      headers,
      timeout: UPSTREAM_TIMEOUT_MS,
    },
    (upstreamRes) => {
      res.statusCode = upstreamRes.statusCode ?? 502;
      for (const [key, value] of Object.entries(upstreamRes.headers)) {
        if (value === undefined) continue;
        if (HOP_BY_HOP.has(key.toLowerCase())) continue;
        res.setHeader(key, value);
      }
      upstreamRes.pipe(res);
      upstreamRes.on('error', () => res.destroy());
    },
  );

  abortOnClientClose(res, upstreamReq);
  upstreamReq.on('timeout', () =>
    upstreamReq.destroy(new Error('upstream timeout')),
  );
  upstreamReq.on('error', () => fail(res, 502, 'upstream unreachable'));
  req.pipe(upstreamReq);
}
