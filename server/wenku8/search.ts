import type { DatabaseSync } from 'node:sqlite';
import iconv from 'iconv-lite';
import { cached } from './cache.js';
import { Wenku8Error, wenku8Request } from './client.js';
import {
  parseBookCards,
  parsePagination,
  stripTags,
  type Wenku8BookCard,
} from './html.js';
import {
  markWenku8ServiceNeedsRelogin,
  requireWenku8ServiceSession,
} from './service-account.js';

export type Wenku8SearchType = 'articlename' | 'author';

export interface Wenku8SearchResult {
  books: Wenku8BookCard[];
  page: number;
  totalPages: number;
}

/** 官方两次搜索至少间隔 5 秒；留一点余量，避免刚好卡在边界。 */
const SEARCH_INTERVAL_MS = 5200;
const SEARCH_TTL_MS = 10 * 60 * 1000;

let lastFinishedAt = 0;
let queue: Promise<unknown> = Promise.resolve();
const inFlight = new Map<string, Promise<Wenku8SearchResult>>();

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    timer.unref?.();
  });
}

function gbkPercent(value: string): string {
  return [...iconv.encode(value, 'gbk')]
    .map((byte) => `%${byte.toString(16).toUpperCase().padStart(2, '0')}`)
    .join('');
}

function serialized<T>(task: () => Promise<T>): Promise<T> {
  const run = async () => {
    const wait = lastFinishedAt + SEARCH_INTERVAL_MS - Date.now();
    if (wait > 0) await sleep(wait);
    try {
      return await task();
    } finally {
      lastFinishedAt = Date.now();
    }
  };
  const next = queue.then(run, run);
  queue = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}

function reloginError(db: DatabaseSync): Wenku8Error {
  markWenku8ServiceNeedsRelogin(db);
  return new Wenku8Error(
    'wenku8_service_missing',
    '文库8 服务账号登录已失效，请到后台重新登录',
    503,
  );
}

function errorMessage(html: string): string {
  const match = /错误原因：([\s\S]*?)(?:<br|<\/div|<\/p|$)/i.exec(html);
  return match ? stripTags(match[1] ?? '') : '';
}

function looksLikeLogin(html: string): boolean {
  return html.includes('frmlogin') && html.includes('checkcode');
}

async function runSearch(
  db: DatabaseSync,
  type: Wenku8SearchType,
  keyword: string,
  page: number,
): Promise<Wenku8SearchResult> {
  const service = requireWenku8ServiceSession(db);
  const body = `searchtype=${type}&searchkey=${gbkPercent(keyword)}&charset=gbk&Submit=${gbkPercent('轻小说搜索')}`;
  const post = await wenku8Request('/so.php', {
    method: 'POST',
    cookies: service.cookies,
    referer: 'https://www.wenku8.cc/index.php',
    headers: {
      'content-type': 'application/x-www-form-urlencoded',
      origin: 'https://www.wenku8.cc',
    },
    body,
    redirect: 'manual',
  });
  if (post.status >= 400) {
    throw new Wenku8Error(
      'upstream_unavailable',
      `文库8 搜索返回 ${post.status}`,
    );
  }
  let location = post.headers.get('location') ?? '';
  if (/^https?:\/\//i.test(location)) {
    try {
      const parsed = new URL(location);
      location = `${parsed.pathname}${parsed.search}`;
    } catch {
      location = '';
    }
  }
  if (location.includes('login.php')) {
    throw reloginError(db);
  }
  if (!location.startsWith('/modules/article/search.php')) {
    const message = errorMessage(post.text);
    throw new Wenku8Error(
      message.includes('间隔时间') ? 'search_rate_limited' : 'search_failed',
      message || '文库8 搜索没有返回结果页',
      message.includes('间隔时间') ? 429 : 502,
    );
  }

  const base = location.replace(/[?&]page=\d+/, '');
  const target = `${base}${base.includes('?') ? '&' : '?'}page=${page}`;
  const response = await wenku8Request(target, {
    cookies: post.cookies,
    referer: 'https://www.wenku8.cc/so.php',
    redirect: 'manual',
  });
  if (response.status >= 300 && response.status < 400) {
    const redirect = response.headers.get('location') ?? '';
    if (redirect.includes('login.php')) {
      throw reloginError(db);
    }
    throw new Wenku8Error(
      'upstream_unavailable',
      '文库8 搜索跳转异常，请稍后再试',
    );
  }
  if (response.status >= 400) {
    throw new Wenku8Error(
      'upstream_unavailable',
      `文库8 搜索返回 ${response.status}`,
    );
  }
  if (looksLikeLogin(response.text)) {
    throw reloginError(db);
  }
  const message = errorMessage(response.text);
  if (message) {
    if (
      message.includes('间隔时间') ||
      message.includes('频繁') ||
      message.includes('5 秒')
    ) {
      throw new Wenku8Error(
        'search_rate_limited',
        '文库8 搜索太频繁，请等 5 秒后再试',
        429,
      );
    }
    throw new Wenku8Error('search_failed', message, 502);
  }
  const pagination = parsePagination(response.text);
  return {
    books: parseBookCards(response.text),
    page,
    totalPages: pagination.totalPages,
  };
}

/**
 * 文库8 官方搜索：先 POST /so.php 拿带新 Cookie 的跳转地址，
 * 再带着这组 Cookie 请求 search.php。服务账号全局串行，避免触发
 * “两次搜索间隔不得少于 5 秒”。
 */
export function searchWenku8(
  db: DatabaseSync,
  type: Wenku8SearchType,
  keyword: string,
  page: number,
): Promise<Wenku8SearchResult> {
  const key = `search:${type}:${keyword}:${page}`;
  const existing = inFlight.get(key);
  if (existing) return existing;
  const promise = cached(key, SEARCH_TTL_MS, () =>
    serialized(() => runSearch(db, type, keyword, page)),
  ).finally(() => {
    inFlight.delete(key);
  });
  inFlight.set(key, promise);
  return promise;
}
