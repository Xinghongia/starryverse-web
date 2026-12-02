import net from 'node:net';

/** JM 上游常量与运行配置。协议来自 jm-web（GPL-3.0）。 */
export const JM_API_SECRET = '185Hcomic3PAPP7R';
export const JM_API_VERSION = '1.8.2';
export const JM_UA = process.env.JM_UA?.trim() || 'okhttp/4.9.3';

export const JM_ENABLED = process.env.JM_ENABLED !== '0';

/** 官网注册/找回代理开关；关掉后不影响漫画阅读和账号登录。 */
export const JM_WEB_ENABLED = process.env.JM_WEB_ENABLED !== '0';
export const JM_WEB_UA =
  process.env.JM_WEB_UA?.trim() ||
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36';

const BUILTIN_API_HOSTS = [
  'https://www.cdngwc.net',
  'https://www.cdngwc.cc',
  'https://www.cdnutc.me',
  'https://www.cdnhjk.net',
  'https://www.cdngwc.club',
];

const BUILTIN_IMAGE_HOSTS = [
  'https://cdn-msp.jmapiproxy1.cc',
  'https://cdn-msp.jmapiproxy2.cc',
  'https://cdn-msp2.jmapiproxy2.cc',
  'https://cdn-msp3.jmapinodeudzn.net',
  'https://cdn-msp.jmapinodeudzn.net',
  'https://cdn-msp3.jmapiproxy2.cc',
];

function unsafeHostname(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.lan') ||
    host.endsWith('.home') ||
    host.endsWith('.home.arpa')
  ) {
    return true;
  }
  if (net.isIP(host)) {
    const family = net.isIP(host);
    if (family === 4) {
      const [a, b] = host.split('.').map(Number);
      return (
        a === 0 ||
        a === 10 ||
        a === 127 ||
        a >= 224 ||
        (a === 100 && b >= 64 && b <= 127) ||
        (a === 169 && b === 254) ||
        (a === 172 && b >= 16 && b <= 31) ||
        (a === 192 && b === 168) ||
        (a === 198 && (b === 18 || b === 19))
      );
    }
    return host === '::1' || host.startsWith('fc') || host.startsWith('fd') || host.startsWith('fe80');
  }
  return false;
}

export function normalizeJmOrigin(value: string | undefined): string {
  const raw = value?.trim();
  if (!raw) return '';
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`;
  try {
    const url = new URL(withScheme);
    if (
      url.protocol !== 'https:' ||
      url.username ||
      url.password ||
      (url.pathname !== '/' && url.pathname !== '') ||
      url.search ||
      url.hash ||
      unsafeHostname(url.hostname)
    ) {
      return '';
    }
    return url.origin;
  } catch {
    return '';
  }
}

/** 官网注册/找回地址；换域名时用 JM_WEB_BASE 覆盖。 */
export const JM_WEB_BASE =
  normalizeJmOrigin(process.env.JM_WEB_BASE) || 'https://comic18j-fufi.com';

const envHosts = (process.env.JM_API_BASE ?? '')
  .split(',')
  .map(normalizeJmOrigin)
  .filter(Boolean);

export const JM_API_HOSTS = envHosts.length
  ? [...new Set(envHosts)]
  : BUILTIN_API_HOSTS;

/** 部署环境变量固定线路时，个人中心不允许再切换。 */
export const JM_API_HOSTS_LOCKED = envHosts.length > 0;

export const JM_IMAGE_SHUNTS = [1, 2, 3, 4] as const;

export function normalizeJmShunt(value: unknown): number | null {
  const parsed = Number(value);
  return (JM_IMAGE_SHUNTS as readonly number[]).includes(parsed) ? parsed : null;
}

export function isTrustedJmApiOrigin(value: string | undefined): boolean {
  const origin = normalizeJmOrigin(value);
  return Boolean(origin) && JM_API_HOSTS.includes(origin);
}

export const JM_IMAGE_HOSTS = BUILTIN_IMAGE_HOSTS;

export function isKnownJmImageHost(origin: string): boolean {
  const normalized = normalizeJmOrigin(origin);
  if (!normalized) return false;
  if (JM_IMAGE_HOSTS.includes(normalized)) return true;
  let hostname = '';
  try {
    hostname = new URL(normalized).hostname.toLowerCase();
  } catch {
    return false;
  }
  return (
    /^(?:cdn-msp\d*|tencent)\.jmapiproxy\d+\.cc$/.test(hostname) ||
    /^cdn-msp\d*\.jmapinodeudzn\.net$/.test(hostname) ||
    /^(?:cdn-msp\d*|tencent)\.jmdanjonproxy\.(?:vip|xyz)$/.test(hostname)
  );
}

function positiveInt(value: string | undefined, fallback: number): number {
  const parsed = Number.parseInt(value ?? '', 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

export const JM_WEB_TIMEOUT_MS = positiveInt(process.env.JM_WEB_TIMEOUT, 20_000);
export const JM_TIMEOUT_MS = positiveInt(process.env.JM_TIMEOUT, 10_000);
export const JM_TOTAL_TIMEOUT_MS = positiveInt(process.env.JM_TOTAL_TIMEOUT, 30_000);
export const JM_MAX_API_BYTES = 16 * 1024 * 1024;
export const JM_MAX_IMAGE_BYTES = positiveInt(process.env.JM_MAX_IMAGE_BYTES, 25 * 1024 * 1024);
export const JM_IMAGE_CONCURRENCY = positiveInt(process.env.JM_IMAGE_CONCURRENCY, 12);
export const JM_IMAGE_CONCURRENCY_PER_IP = positiveInt(process.env.JM_IMAGE_CONCURRENCY_PER_IP, 6);
export const JM_IMAGE_QUEUE_LIMIT = positiveInt(process.env.JM_IMAGE_QUEUE_LIMIT, 96);
export const JM_IMAGE_QUEUE_TIMEOUT_MS = positiveInt(process.env.JM_IMAGE_QUEUE_TIMEOUT, 3_000);
export const JM_COVER_CACHE_BYTES = positiveInt(process.env.JM_COVER_CACHE_BYTES, 64 * 1024 * 1024);
