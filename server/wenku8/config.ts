import net from 'node:net';

/** 轻小说文库（文库8）上游配置。 */
export const WENKU8_ENABLED = process.env.WENKU8_ENABLED !== '0';

export const WENKU8_UA =
  process.env.WENKU8_UA?.trim() ||
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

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
    return (
      host === '::1' ||
      host.startsWith('fc') ||
      host.startsWith('fd') ||
      host.startsWith('fe80')
    );
  }
  return false;
}

/** 只接受 https、公网、无路径参数的 origin。 */
export function normalizeWenku8Base(value: string | undefined): string {
  const raw = value?.trim();
  if (!raw) return '';
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw)
    ? raw
    : `https://${raw}`;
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

export const WENKU8_BASE =
  normalizeWenku8Base(process.env.WENKU8_BASE) || 'https://www.wenku8.cc';

/** 图片域名白名单；封面和插图来自不同域名。 */
const BUILTIN_IMAGE_HOSTS = [
  'https://img.wenku8.com',
  'https://pic.777743.xyz',
  'https://avatar.wenku8.com',
];

const envImageHosts = (process.env.WENKU8_IMAGE_HOSTS ?? '')
  .split(',')
  .map((value) => normalizeWenku8Base(value))
  .filter(Boolean);

export const WENKU8_IMAGE_HOSTS = envImageHosts.length
  ? [...new Set(envImageHosts)]
  : BUILTIN_IMAGE_HOSTS;

export function isKnownWenku8ImageHost(origin: string): boolean {
  let url: URL;
  try {
    url = new URL(origin);
  } catch {
    return false;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return false;
  if (url.username || url.password) return false;
  const hostname = url.hostname.toLowerCase();
  if (
    hostname === 'img.wenku8.com' ||
    hostname === 'pic.777743.xyz' ||
    hostname === 'avatar.wenku8.com' ||
    /^pic\d*\.777743\.xyz$/.test(hostname)
  ) {
    return true;
  }
  return WENKU8_IMAGE_HOSTS.some((host) => {
    try {
      return new URL(host).hostname.toLowerCase() === hostname;
    } catch {
      return false;
    }
  });
}

function positiveInt(value: string | undefined, fallback: number): number {
  const parsed = Number.parseInt(value ?? '', 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

export const WENKU8_TIMEOUT_MS = positiveInt(
  process.env.WENKU8_TIMEOUT,
  20_000,
);
export const WENKU8_MAX_BYTES = positiveInt(
  process.env.WENKU8_MAX_BYTES,
  4 * 1024 * 1024,
);
export const WENKU8_CONCURRENCY = positiveInt(
  process.env.WENKU8_CONCURRENCY,
  6,
);
export const WENKU8_IMAGE_CONCURRENCY = positiveInt(
  process.env.WENKU8_IMAGE_CONCURRENCY,
  10,
);
export const WENKU8_IMAGE_CONCURRENCY_PER_IP = positiveInt(
  process.env.WENKU8_IMAGE_CONCURRENCY_PER_IP,
  6,
);
export const WENKU8_IMAGE_QUEUE_LIMIT = positiveInt(
  process.env.WENKU8_IMAGE_QUEUE_LIMIT,
  80,
);
export const WENKU8_IMAGE_QUEUE_TIMEOUT_MS = positiveInt(
  process.env.WENKU8_IMAGE_QUEUE_TIMEOUT,
  3_000,
);
export const WENKU8_IMAGE_CACHE_BYTES = positiveInt(
  process.env.WENKU8_IMAGE_CACHE_BYTES,
  64 * 1024 * 1024,
);
export const WENKU8_MAX_IMAGE_BYTES = positiveInt(
  process.env.WENKU8_MAX_IMAGE_BYTES,
  12 * 1024 * 1024,
);

export const WENKU8_TTL = {
  home: 5 * 60 * 1000,
  list: 3 * 60 * 1000,
  rank: 3 * 60 * 1000,
  tags: 24 * 60 * 60 * 1000,
  book: 30 * 60 * 1000,
  directory: 60 * 60 * 1000,
  chapter: 30 * 60 * 1000,
} as const;

/** 可选：用环境变量给服务账号做首次引导；之后以后台保存的 Cookie 为准。 */
export const WENKU8_ENV_COOKIE = process.env.WENKU8_COOKIE?.trim() || '';
export const WENKU8_ENV_USERNAME =
  process.env.WENKU8_USERNAME?.trim() || '';
