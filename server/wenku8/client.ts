import {
  WENKU8_BASE,
  WENKU8_CONCURRENCY,
  WENKU8_MAX_BYTES,
  WENKU8_MAX_IMAGE_BYTES,
  WENKU8_TIMEOUT_MS,
  WENKU8_UA,
  isKnownWenku8ImageHost,
} from './config.js';
import { upstreamFetch } from '../net/outbound.js';

export type Wenku8CookieJar = Record<string, string>;

export class Wenku8Error extends Error {
  code: string;
  status: number;

  constructor(code: string, message: string, status = 502) {
    super(message);
    this.name = 'Wenku8Error';
    this.code = code;
    this.status = status;
  }
}

export function cookieHeader(cookies: Wenku8CookieJar): string {
  return Object.entries(cookies)
    .filter(([name, value]) => Boolean(name) && typeof value === 'string')
    .map(([name, value]) => `${name}=${value}`)
    .join('; ');
}

export function mergeSetCookies(
  cookies: Wenku8CookieJar,
  setCookies: string[],
): void {
  for (const raw of setCookies) {
    const first = raw.split(';', 1)[0] ?? '';
    const separator = first.indexOf('=');
    if (separator <= 0) continue;
    const name = first.slice(0, separator).trim();
    const value = first.slice(separator + 1).trim();
    if (!name || name.length > 64) continue;
    const lower = raw.toLowerCase();
    if (
      lower.includes('max-age=0') ||
      lower.includes('expires=thu, 01 jan 1970')
    ) {
      delete cookies[name];
      continue;
    }
    if (value.length > 8192) continue;
    cookies[name] = value;
  }
}

export function parseCookieString(value: string): Wenku8CookieJar {
  const cookies: Wenku8CookieJar = {};
  for (const part of value.split(';')) {
    const separator = part.indexOf('=');
    if (separator <= 0) continue;
    const name = part.slice(0, separator).trim();
    const cookieValue = part.slice(separator + 1).trim();
    if (name) cookies[name] = cookieValue;
  }
  return cookies;
}

let activeRequests = 0;
const waiting: (() => void)[] = [];
const MAX_QUEUE = 100;

function release(): void {
  activeRequests = Math.max(0, activeRequests - 1);
  const next = waiting.shift();
  if (next) next();
}

async function acquire(): Promise<() => void> {
  if (activeRequests < WENKU8_CONCURRENCY) {
    activeRequests += 1;
    return release;
  }
  if (waiting.length >= MAX_QUEUE) {
    throw new Wenku8Error(
      'upstream_busy',
      '文库8 请求排队过多，请稍后再试',
      503,
    );
  }
  return new Promise((resolve) => {
    waiting.push(() => {
      activeRequests += 1;
      resolve(release);
    });
  });
}

export interface Wenku8RequestOptions {
  method?: string;
  cookies?: Wenku8CookieJar;
  headers?: Record<string, string>;
  body?: string | URLSearchParams;
  referer?: string;
  redirect?: 'follow' | 'manual';
  maxBytes?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
}

export interface Wenku8Response {
  status: number;
  headers: Headers;
  body: Buffer;
  text: string;
  cookies: Wenku8CookieJar;
  url: string;
}

function absoluteUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  return `${WENKU8_BASE}${path.startsWith('/') ? path : `/${path}`}`;
}

function isCloudflareChallenge(
  status: number,
  headers: Headers,
  body: Buffer,
): boolean {
  if (status !== 403 && status !== 503) return false;
  if (headers.get('cf-mitigated')?.toLowerCase() === 'challenge') return true;
  const text = body.toString('latin1');
  return (
    text.includes('challenge-platform') ||
    text.includes('cf-chl') ||
    text.includes('Just a moment')
  );
}

function decodeHtml(body: Buffer, contentType: string): string {
  const charset = /charset=([\w-]+)/i.exec(contentType)?.[1]?.toLowerCase();
  if (charset === 'utf-8' || charset === 'utf8') {
    return body.toString('utf8');
  }
  try {
    return new TextDecoder('gbk').decode(body);
  } catch {
    return body.toString('utf8');
  }
}

export async function wenku8Request(
  path: string,
  options: Wenku8RequestOptions = {},
): Promise<Wenku8Response> {
  const releaseSlot = await acquire();
  try {
    const url = absoluteUrl(path);
    const cookies: Wenku8CookieJar = { ...(options.cookies ?? {}) };
    const headers: Record<string, string> = {
      'user-agent': WENKU8_UA,
      accept:
        'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
      'accept-language': 'zh-CN,zh;q=0.9,en;q=0.6',
      ...(options.headers ?? {}),
    };
    const cookie = cookieHeader(cookies);
    if (cookie) headers.cookie = cookie;
    if (options.referer) headers.referer = options.referer;

    const controller = new AbortController();
    const timeout = setTimeout(
      () => controller.abort(),
      options.timeoutMs ?? WENKU8_TIMEOUT_MS,
    );
    timeout.unref?.();
    const signal = options.signal
      ? AbortSignal.any([options.signal, controller.signal])
      : controller.signal;

    let response: Response;
    try {
      response = await upstreamFetch(
        url,
        {
          method: options.method ?? 'GET',
          headers,
          body: options.body,
          redirect: options.redirect ?? 'manual',
          signal,
        },
        'wenku8',
      );
    } catch (error) {
      throw new Wenku8Error(
        'upstream_unavailable',
        `连接文库8失败：${error instanceof Error ? error.message : '网络错误'}`,
      );
    } finally {
      clearTimeout(timeout);
    }

    const maxBytes = options.maxBytes ?? WENKU8_MAX_BYTES;
    const length = Number(response.headers.get('content-length') ?? 0);
    if (length > maxBytes) {
      throw new Wenku8Error('upstream_too_large', '文库8 返回内容过大');
    }
    const body = Buffer.from(await response.arrayBuffer());
    if (body.length > maxBytes) {
      throw new Wenku8Error('upstream_too_large', '文库8 返回内容过大');
    }
    const setCookies =
      typeof response.headers.getSetCookie === 'function'
        ? response.headers.getSetCookie()
        : [];
    mergeSetCookies(cookies, setCookies);

    if (isCloudflareChallenge(response.status, response.headers, body)) {
      throw new Wenku8Error(
        'cloudflare_challenge',
        '文库8 当前线路被 Cloudflare 拦截，请更换 WENKU8_BASE 或走代理',
      );
    }

    return {
      status: response.status,
      headers: response.headers,
      body,
      text: decodeHtml(body, response.headers.get('content-type') ?? ''),
      cookies,
      url: response.url || url,
    };
  } finally {
    releaseSlot();
  }
}

export interface Wenku8HtmlOptions extends Wenku8RequestOptions {
  requireLogin?: boolean;
}

export interface Wenku8HtmlResult {
  text: string;
  cookies: Wenku8CookieJar;
  url: string;
}

function looksLikeLoginPage(text: string): boolean {
  return (
    text.includes('frmlogin') ||
    (text.includes('用户登录') && text.includes('checkcode'))
  );
}

export async function wenku8Html(
  path: string,
  options: Wenku8HtmlOptions = {},
): Promise<Wenku8HtmlResult> {
  const response = await wenku8Request(path, {
    ...options,
    redirect: 'manual',
  });
  const location = response.headers.get('location') ?? '';
  if (
    (response.status === 301 ||
      response.status === 302 ||
      response.status === 303 ||
      response.status === 307) &&
    (location.includes('login.php') || location.includes('/login'))
  ) {
    throw new Wenku8Error(
      'relogin_required',
      '文库8 登录状态已失效，请重新登录',
      409,
    );
  }
  if (response.status >= 400) {
    throw new Wenku8Error(
      'upstream_unavailable',
      `文库8 返回 ${response.status}`,
    );
  }
  if (options.requireLogin && looksLikeLoginPage(response.text)) {
    throw new Wenku8Error(
      'relogin_required',
      '文库8 登录状态已失效，请重新登录',
      409,
    );
  }
  return {
    text: response.text,
    cookies: response.cookies,
    url: response.url,
  };
}

export async function wenku8PostForm(
  path: string,
  fields: Record<string, string>,
  options: Wenku8RequestOptions = {},
): Promise<Wenku8Response> {
  return wenku8Request(path, {
    ...options,
    method: 'POST',
    headers: {
      'content-type': 'application/x-www-form-urlencoded',
      origin: WENKU8_BASE,
      ...(options.headers ?? {}),
    },
    body: new URLSearchParams(fields).toString(),
    referer: options.referer ?? `${WENKU8_BASE}${path}`,
  });
}

export async function wenku8Image(
  imageUrl: string,
  referer: string,
): Promise<{ body: Buffer; mime: string }> {
  let url: URL;
  try {
    url = new URL(imageUrl);
  } catch {
    throw new Wenku8Error('invalid_image', '图片地址无效', 400);
  }
  if (
    (url.protocol !== 'https:' && url.protocol !== 'http:') ||
    !isKnownWenku8ImageHost(url.origin)
  ) {
    throw new Wenku8Error('invalid_image', '图片域名不在白名单内', 400);
  }
  const response = await wenku8Request(url.toString(), {
    redirect: 'follow',
    maxBytes: WENKU8_MAX_IMAGE_BYTES,
    referer,
  });
  if (response.status >= 400) {
    throw new Wenku8Error(
      'upstream_unavailable',
      `图片返回 ${response.status}`,
    );
  }
  const finalUrl = new URL(response.url);
  if (!isKnownWenku8ImageHost(finalUrl.origin)) {
    throw new Wenku8Error('invalid_image', '图片重定向到未知域名', 400);
  }
  const mime =
    response.headers.get('content-type')?.split(';', 1)[0]?.trim() ||
    'image/jpeg';
  if (!mime.startsWith('image/')) {
    throw new Wenku8Error('invalid_image', '上游返回的不是图片', 400);
  }
  return { body: response.body, mime };
}

export function resetWenku8RequestQueueForTests(): void {
  activeRequests = 0;
  waiting.length = 0;
}
