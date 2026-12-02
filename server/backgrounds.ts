/**
 * 图床背景图接口。
 *
 * 需要 IMGBED_BASE；没配置时接口返回 503，前端会提示去 .env 里填写。
 * 图片直链本身公开，但“列出文件夹里有哪些图”有两个上游：
 * - 配了 IMGBED_TOKEN：走管理列表，元数据带宽高，新增图片立即可见；
 * - 没配 Token：走图床的公开列表（需要在图床开启公开浏览），
 *   元数据没有宽高，靠 背景图/横屏、背景图/竖屏 目录判断方向。
 * 浏览器只拿到图片直链，Token 不会下发。
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  groupItems,
  normalizeFolder,
  toBackgroundItem,
  type BackgroundPool,
  type ImageBedFile,
} from './backgrounds-utils.js';
import { upstreamFetch } from './net/outbound.js';
import { currentImagebedSettings } from './imagebed-settings.js';

const DEFAULT_ROOT = '背景图';
const DEFAULT_LANDSCAPE_DIR = '横屏';
const DEFAULT_PORTRAIT_DIR = '竖屏';
const PAGE_SIZE = 500;
const MAX_PAGES = 10;
const CACHE_TTL_MS = 5 * 60 * 1000;
const UPSTREAM_TIMEOUT_MS = 20_000;

interface ImageBedListResponse {
  files?: ImageBedFile[];
  totalCount?: number;
  returnedCount?: number;
  error?: string;
  message?: string;
}

interface CacheEntry {
  at: number;
  payload: BackgroundPool;
}

let cache: CacheEntry | null = null;
let inflight: Promise<BackgroundPool> | null = null;

function sendJson(
  res: ServerResponse,
  status: number,
  body: unknown,
  cacheSeconds = 0,
): void {
  if (res.destroyed || res.writableEnded) return;
  res.statusCode = status;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('x-content-type-options', 'nosniff');
  res.setHeader(
    'cache-control',
    cacheSeconds > 0
      ? `public, max-age=${cacheSeconds}`
      : 'no-store, max-age=0',
  );
  res.end(JSON.stringify(body));
}

function config() {
  const imagebed = currentImagebedSettings();
  return {
    base: imagebed.base,
    root: normalizeFolder(process.env.IMGBED_BG_DIR?.trim() || DEFAULT_ROOT),
    landscapeDir:
      process.env.IMGBED_LANDSCAPE_DIR?.trim() || DEFAULT_LANDSCAPE_DIR,
    portraitDir:
      process.env.IMGBED_PORTRAIT_DIR?.trim() || DEFAULT_PORTRAIT_DIR,
    token: imagebed.listToken,
  };
}

/** 后台改图床设置后清掉 5 分钟缓存，下一次请求立即按新配置拉取。 */
export function resetBackgroundsCache(): void {
  cache = null;
}

function parseBaseUrl(base: string): URL {
  let baseUrl: URL;
  try {
    baseUrl = new URL(base.endsWith('/') ? base : `${base}/`);
  } catch {
    throw new Error('图床地址格式不对');
  }
  if (baseUrl.protocol !== 'http:' && baseUrl.protocol !== 'https:') {
    throw new Error('图床地址必须是 http/https');
  }
  return baseUrl;
}

async function fetchImageBedFiles(
  base: string,
  token: string,
): Promise<ImageBedFile[]> {
  const baseUrl = parseBaseUrl(base);

  const files: ImageBedFile[] = [];
  let start = 0;

  for (let page = 0; page < MAX_PAGES; page++) {
    const url = new URL('api/manage/list', baseUrl);
    url.searchParams.set('dir', '');
    url.searchParams.set('recursive', 'true');
    url.searchParams.set('start', String(start));
    url.searchParams.set('count', String(PAGE_SIZE));

    const response = await upstreamFetch(
      url,
      {
        headers: {
          Authorization: `Bearer ${token}`,
          'user-agent': 'starryverse-web/0.11',
          accept: 'application/json',
        },
        signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
      },
      'imagebed',
    );

    if (response.status === 401 || response.status === 403) {
      throw new Error('图床 Token 无效，或没有列表权限');
    }
    if (!response.ok) {
      throw new Error(`图床列表请求失败（HTTP ${response.status}）`);
    }

    const data = (await response.json()) as ImageBedListResponse;
    if (data.error) {
      throw new Error(data.message || data.error);
    }
    if (!Array.isArray(data.files)) {
      throw new Error('图床列表返回格式不对');
    }

    files.push(...data.files);
    const total = Number(data.totalCount) || files.length;
    const returned = Number(data.returnedCount) || data.files.length;
    start += data.files.length;

    if (data.files.length === 0 || start >= total || returned < PAGE_SIZE) {
      break;
    }
  }

  return files;
}

/**
 * 没配 Token 时的兜底：图床公开浏览接口。
 * 需要在图床后台开启“公开浏览”，并且允许背景图目录。
 * 该接口的列表有 24 小时缓存，新加图片可能要等缓存过期才出现。
 */
async function fetchPublicImageBedFiles(
  base: string,
): Promise<ImageBedFile[]> {
  const baseUrl = parseBaseUrl(base);
  const files: ImageBedFile[] = [];
  let start = 0;

  for (let page = 0; page < MAX_PAGES; page++) {
    const url = new URL('api/public/list', baseUrl);
    url.searchParams.set('dir', '');
    url.searchParams.set('recursive', 'true');
    url.searchParams.set('type', 'image');
    url.searchParams.set('start', String(start));
    url.searchParams.set('count', String(PAGE_SIZE));

    const response = await upstreamFetch(
      url,
      {
        headers: {
          'user-agent': 'starryverse-web/0.11',
          accept: 'application/json',
        },
        signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
      },
      'imagebed',
    );
    const data = (await response.json().catch(() => null)) as
      | ImageBedListResponse
      | null;

    if (response.status === 403) {
      throw new Error(
        data?.error === 'Public browse is disabled'
          ? '图床没有开启公开浏览，服务端也没有配置 IMGBED_TOKEN'
          : '图床公开列表拒绝访问，检查公开浏览允许的目录',
      );
    }
    if (!response.ok) {
      throw new Error(`图床公开列表请求失败（HTTP ${response.status}）`);
    }
    if (!data || data.error) {
      throw new Error(
        data?.message || data?.error || '图床公开列表返回格式不对',
      );
    }
    if (!Array.isArray(data.files)) {
      throw new Error('图床公开列表返回格式不对');
    }

    files.push(...data.files);
    const total = Number(data.totalCount) || files.length;
    const returned = Number(data.returnedCount) || data.files.length;
    start += data.files.length;

    if (data.files.length === 0 || start >= total || returned < PAGE_SIZE) {
      break;
    }
  }

  return files;
}

async function loadPool(): Promise<BackgroundPool> {
  const { base, root, landscapeDir, portraitDir, token } = config();
  if (!base) {
    throw new Error('还没有配置图床地址（后台「设置 → 图床」或 IMGBED_BASE）');
  }
  if (!root) {
    throw new Error('背景图目录不能为空');
  }

  const files = token
    ? await fetchImageBedFiles(base, token)
    : await fetchPublicImageBedFiles(base);
  const items = files
    .map((file) =>
      toBackgroundItem(file, { base, root, landscapeDir, portraitDir }),
    )
    .filter((item) => item !== null);

  return groupItems(items);
}

async function serveBackgrounds(
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    sendJson(res, 405, { error: 'method_not_allowed' });
    return;
  }

  const url = new URL(req.url ?? '/', 'http://localhost');
  const refresh = url.searchParams.get('refresh') === '1';
  const isHead = req.method === 'HEAD';

  if (!refresh && cache && Date.now() - cache.at < CACHE_TTL_MS) {
    if (isHead) {
      res.statusCode = 200;
      res.setHeader('content-type', 'application/json; charset=utf-8');
      res.setHeader('cache-control', 'public, max-age=60');
      res.end();
      return;
    }
    sendJson(res, 200, cache.payload, 60);
    return;
  }

  if (inflight) {
    try {
      const payload = await inflight;
      if (isHead) {
        res.statusCode = 200;
        res.end();
        return;
      }
      sendJson(res, 200, payload, 60);
    } catch {
      sendJson(res, 502, {
        error: 'backgrounds_unavailable',
        message: '背景图库暂时取不到，请稍后再试',
      });
    }
    return;
  }

  inflight = loadPool();
  try {
    const payload = await inflight;
    cache = { at: Date.now(), payload };
    if (isHead) {
      res.statusCode = 200;
      res.setHeader('content-type', 'application/json; charset=utf-8');
      res.setHeader('cache-control', 'public, max-age=60');
      res.end();
      return;
    }
    sendJson(res, 200, payload, 60);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : '背景图库暂时取不到';
    console.warn(`backgrounds: ${message}`);
    if (cache) {
      res.setHeader('x-backgrounds-stale', '1');
      sendJson(res, 200, cache.payload, 30);
      return;
    }
    const needsConfig =
      message.includes('Token') ||
      message.includes('IMGBED_TOKEN') ||
      message.includes('IMGBED_BASE') ||
      message.includes('公开浏览');
    const status = needsConfig ? 503 : 502;
    sendJson(res, status, {
      error: needsConfig ? 'backgrounds_not_configured' : 'backgrounds_unavailable',
      message,
    });
  } finally {
    inflight = null;
  }
}

export function handleBackgrounds(
  req: IncomingMessage,
  res: ServerResponse,
): void {
  void serveBackgrounds(req, res).catch((error: unknown) => {
    console.error('backgrounds handler failed', error);
    sendJson(res, 500, { error: 'internal_error' });
  });
}
