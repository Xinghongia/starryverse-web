/**
 * 生产运行时：静态站点 + 同源 /myuko、/stream 代理与 /backgrounds 图库。
 *
 * 容器启动命令：node server-dist/index.js
 * 环境变量：
 *   PORT                 监听端口，默认 3000
 *   HOST                 监听地址，默认 0.0.0.0
 *   MYUKO_UPSTREAM       官方接口地址，默认 https://qbfbf.zshtys888.com
 *   STREAM_ALLOW_HOSTS   /stream 允许的域名，逗号分隔；留空允许所有公网域名
 *   IMGBED_BASE          图床地址，例如 https://img.example.com；不填时背景图和头像上传不可用
 *   IMGBED_BG_DIR        背景图目录，默认 背景图
 *   IMGBED_LANDSCAPE_DIR 横屏子目录，默认 横屏
 *   IMGBED_PORTRAIT_DIR  竖屏子目录，默认 竖屏
 *   IMGBED_TOKEN         可选，图床 API Token（list 权限即可）；不填走公开浏览接口
 *   IMGBED_UPLOAD_TOKEN  可选，头像上传 Token（upload 权限，最好含 delete）；不填禁用上传
 *   IMGBED_AVATAR_DIR    头像目录，默认 头像
 *   FANQIE_ENABLED       番茄小说模块开关，默认 1；设 0 关闭
 *   FANQIE_DATA_DIR      设备池和听书缓存目录，默认 <项目根>/data/fanqie
 *   FANQIE_DEVICE_COUNT  首次注册设备数，默认 1，最大 5
 *   FANQIE_AUDIO_CACHE_MB 听书解密缓存上限，默认 512MB
 *   JM_ENABLED           漫画（JM）模块开关，默认 1；设 0 整站关闭
 *   JM_API_BASE          可选，JM API 线路，逗号分隔
 *   JM_UA / JM_TIMEOUT / JM_TOTAL_TIMEOUT  上游 UA 与超时
 *   JM_IMAGE_CONCURRENCY / JM_IMAGE_CONCURRENCY_PER_IP  图片代理并发
 *   JM_COVER_CACHE_BYTES 封面内存缓存上限，默认 64MB
 *   JM_WEB_ENABLED       JM 官网注册/找回代理开关，默认 1；设 0 关闭
 *   JM_WEB_BASE          JM 官网地址，默认 https://comic18j-fufi.com
 *   JM_WEB_UA            JM 官网请求 UA；默认桌面 Chrome
 *   JM_WEB_TIMEOUT       JM 官网请求超时，默认 20000 毫秒
 *   GALLERY_ENABLED      美图频道开关，默认 1；设 0 整站关闭
 *   GALLERY_BASE         美图上游，默认 https://cosplaytele.com
 *   GALLERY_CACHE_MB     缩略图磁盘缓存上限，默认 1536
 *   GALLERY_CACHE_DIR    缩略图缓存目录，默认 <数据库目录>/../gallery
 *   GALLERY_IMAGE_CONCURRENCY 图片代理并发，默认 4
 *   WENKU8_ENABLED       轻小说（文库8）频道开关，默认 1；设 0 整站关闭
 *   WENKU8_BASE          文库8 地址，默认 https://www.wenku8.cc
 *   WENKU8_UA / WENKU8_TIMEOUT  上游 UA 与超时
 *   WENKU8_COOKIE        可选，首次部署用的服务账号 Cookie；后台保存后优先
 *   WENKU8_USERNAME      可选，配合 WENKU8_COOKIE 显示账号名
 *   OUTBOUND_PROXY_URL   出站代理默认值；后台「设置 → 网络」优先，留空直连
 */
import { createReadStream } from 'node:fs';
import { promises as fs } from 'node:fs';
import http from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';
import { handleApi } from './api/routes.js';
import { handleBackgrounds } from './backgrounds.js';
import { ensureAdminUser } from './db/bootstrap.js';
import {
  readOutboundChannels,
  readOutboundProxyUrl,
} from './db/repositories/app-settings.js';
import { applyOutboundSettings } from './net/outbound.js';
import {
  applyImagebedSettings,
  readImagebedSettings,
} from './imagebed-settings.js';
import { getDatabase } from './db/database.js';
import { handleFanqie } from './fanqie/routes.js';
import { handleJm } from './jm/routes.js';
import { handleWenku8 } from './wenku8/routes.js';
import { bootstrapWenku8ServiceFromEnv } from './wenku8/service-account.js';
import {
  DEFAULT_MYUKO_UPSTREAM,
  handleMyuko,
  handleStream,
} from './proxy.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP_ROOT = path.resolve(HERE, '..');
const DIST = path.join(APP_ROOT, 'dist');
const PORT = parsePort(process.env.PORT);
const HOST = process.env.HOST || '0.0.0.0';

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
};

const COMPRESSIBLE = new Set([
  '.html',
  '.js',
  '.mjs',
  '.css',
  '.json',
  '.webmanifest',
  '.svg',
  '.txt',
  '.map',
]);

const gzipCache = new Map<string, { mtimeMs: number; body: Buffer }>();

function parsePort(value: string | undefined): number {
  const port = Number.parseInt(value ?? '', 10);
  return Number.isInteger(port) && port > 0 && port < 65_536 ? port : 3000;
}

function acceptsGzip(req: IncomingMessage): boolean {
  return String(req.headers['accept-encoding'] ?? '').includes('gzip');
}

function safePath(pathname: string): string | null {
  const resolved = path.resolve(DIST, `.${pathname}`);
  if (resolved !== DIST && !resolved.startsWith(`${DIST}${path.sep}`)) {
    return null;
  }
  return resolved;
}

async function serveFile(
  filePath: string,
  req: IncomingMessage,
  res: ServerResponse,
  stat: import('node:fs').Stats,
  cachePath: string,
): Promise<void> {
  const ext = path.extname(filePath).toLowerCase();
  const etag = `W/"${stat.size.toString(16)}-${Math.floor(stat.mtimeMs).toString(16)}"`;
  const cacheControl =
    cachePath.startsWith('/assets/')
      ? 'public, max-age=31536000, immutable'
      : ext === '.html'
        ? 'no-cache'
        : 'public, max-age=3600';
  const headers: Record<string, string> = {
    'content-type': MIME_TYPES[ext] ?? 'application/octet-stream',
    'cache-control': cacheControl,
    etag,
    'last-modified': stat.mtime.toUTCString(),
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'strict-origin-when-cross-origin',
    'x-frame-options': 'SAMEORIGIN',
  };
  if (COMPRESSIBLE.has(ext)) headers.vary = 'Accept-Encoding';

  if (req.headers['if-none-match'] === etag) {
    res.writeHead(304, headers);
    res.end();
    return;
  }

  let compressed: Buffer | null = null;
  if (COMPRESSIBLE.has(ext) && stat.size >= 1024 && acceptsGzip(req)) {
    const cached = gzipCache.get(filePath);
    if (cached && cached.mtimeMs === stat.mtimeMs) {
      compressed = cached.body;
    } else {
      compressed = zlib.gzipSync(await fs.readFile(filePath));
      if (gzipCache.size > 200) gzipCache.clear();
      gzipCache.set(filePath, { mtimeMs: stat.mtimeMs, body: compressed });
    }
    headers['content-encoding'] = 'gzip';
    headers['content-length'] = String(compressed.length);
  } else {
    headers['content-length'] = String(stat.size);
  }

  res.writeHead(200, headers);
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  if (compressed) {
    res.end(compressed);
    return;
  }
  createReadStream(filePath)
    .on('error', () => res.destroy())
    .pipe(res);
}

async function handleStatic(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
): Promise<void> {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('method not allowed');
    return;
  }

  let pathname: string;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    res.writeHead(400, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('bad path');
    return;
  }
  if (pathname === '/') pathname = '/index.html';

  const filePath = safePath(pathname);
  if (!filePath) {
    res.writeHead(403, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('forbidden');
    return;
  }

  try {
    const stat = await fs.stat(filePath);
    if (!stat.isFile()) throw new Error('not a file');
    await serveFile(filePath, req, res, stat, pathname);
  } catch {
    if (!path.extname(pathname)) {
      // SPA 路由回退到 index.html。
      const indexPath = path.join(DIST, 'index.html');
      const stat = await fs.stat(indexPath).catch(() => null);
      if (stat) {
        await serveFile(indexPath, req, res, stat, '/index.html');
        return;
      }
    }
    if (res.headersSent) {
      res.destroy();
      return;
    }
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('not found');
  }
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');

  if (url.pathname === '/healthz') {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('method not allowed');
      return;
    }
    res.writeHead(200, {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    });
    if (req.method === 'HEAD') res.end();
    else res.end(JSON.stringify({ ok: true, uptime: process.uptime() }));
    return;
  }

  if (url.pathname === '/backgrounds') {
    handleBackgrounds(req, res);
    return;
  }

  if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
    void handleApi(req, res);
    return;
  }

  if (url.pathname === '/fanqie' || url.pathname.startsWith('/fanqie/')) {
    void handleFanqie(req, res);
    return;
  }

  if (url.pathname === '/jm' || url.pathname.startsWith('/jm/')) {
    void handleJm(req, res);
    return;
  }

  if (
    url.pathname === '/wenku8' ||
    url.pathname.startsWith('/wenku8/')
  ) {
    void handleWenku8(req, res, getDatabase());
    return;
  }

  if (url.pathname === '/stream') {
    handleStream(req, res);
    return;
  }

  if (url.pathname === '/myuko' || url.pathname.startsWith('/myuko/')) {
    handleMyuko(req, res);
    return;
  }

  void handleStatic(req, res, url).catch((error: unknown) => {
    console.error('static request failed', error);
    if (!res.headersSent) {
      res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('internal error');
    } else {
      res.destroy();
    }
  });
});

server.on('clientError', (_error, socket) => {
  if (socket.writable) {
    socket.end('HTTP/1.1 400 Bad Request\r\n\r\n');
  }
});

async function start(): Promise<void> {
  const nodeMajor = Number.parseInt(
    process.versions.node.split('.')[0] ?? '0',
    10,
  );
  if (nodeMajor < 24) {
    console.error(
      `[db] 当前 Node ${process.versions.node}；内置 node:sqlite 需要 Node 24+，请升级运行时`,
    );
  }
  try {
    await ensureAdminUser(getDatabase());
    bootstrapWenku8ServiceFromEnv(getDatabase());
  } catch (error) {
    console.error('database bootstrap failed', error);
  }
  try {
    const db = getDatabase();
    const outbound = applyOutboundSettings({
      proxyUrl: readOutboundProxyUrl(db),
      channels: readOutboundChannels(db),
    });
    applyImagebedSettings(readImagebedSettings(db));
    if (outbound.proxyUrl) {
      console.log(
        `outbound proxy: ${outbound.proxyUrl} (${Object.entries(outbound.channels)
          .map(([channel, mode]) => `${channel}:${mode}`)
          .join(', ')})`,
      );
    }
  } catch (error) {
    console.error('outbound proxy config invalid', error);
  }

  server.listen(PORT, HOST, () => {
    console.log(`starryverse-web listening on http://${HOST}:${PORT}`);
    console.log(
      `myuko upstream: ${process.env.MYUKO_UPSTREAM ?? DEFAULT_MYUKO_UPSTREAM}`,
    );
    const allowHosts = process.env.STREAM_ALLOW_HOSTS?.trim();
    console.log(
      `stream allow hosts: ${allowHosts ? allowHosts : 'all public hosts'}`,
    );
    void fs.access(DIST).catch(() => {
      console.warn(`dist not found: ${DIST}（请先运行 npm run build）`);
    });
  });
}

void start();

const shutdown = (signal: string) => {
  console.log(`received ${signal}, shutting down`);
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 10_000).unref();
};

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
