import {
  Agent,
  ProxyAgent,
  fetch as undiciFetch,
  type Dispatcher,
} from 'undici';

export const OUTBOUND_CHANNELS = [
  'gallery',
  'galgame',
  'jm',
  'myuko',
  'fanqie',
  'imagebed',
  'wenku8',
] as const;

export type OutboundChannel = (typeof OUTBOUND_CHANNELS)[number];
export type OutboundMode = 'direct' | 'proxy';
export type OutboundChannels = Record<OutboundChannel, OutboundMode>;

/** 默认只有美图走代理，其余保持直连，避免白白消耗代理流量。 */
export const DEFAULT_OUTBOUND_CHANNELS: OutboundChannels = {
  gallery: 'proxy',
  galgame: 'direct',
  jm: 'direct',
  myuko: 'direct',
  fanqie: 'direct',
  imagebed: 'direct',
  wenku8: 'direct',
};

export interface UpstreamRequestInit {
  method?: string;
  headers?: Headers | Record<string, string> | string[][];
  body?: string | URLSearchParams | Uint8Array | FormData | null;
  signal?: AbortSignal;
  redirect?: 'follow' | 'manual' | 'error';
}

let proxyUrl = '';
let proxyDispatcher: Dispatcher | null = null;
let directDispatcher: Dispatcher | null = null;
let channels: OutboundChannels = { ...DEFAULT_OUTBOUND_CHANNELS };

/** 只接受 http/https、无账号密码的代理地址；空值表示直连。 */
export function normalizeProxyUrl(value: string): string {
  const raw = value.trim();
  if (!raw) return '';
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error('代理地址格式不正确');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error('代理只支持 http:// 或 https://');
  }
  if (url.username || url.password) {
    throw new Error('代理地址不要带用户名和密码');
  }
  return url.origin;
}

/** 未知字段和坏值都回退默认值，保证老数据也能读。 */
export function normalizeOutboundChannels(value: unknown): OutboundChannels {
  const next: OutboundChannels = { ...DEFAULT_OUTBOUND_CHANNELS };
  if (!value || typeof value !== 'object' || Array.isArray(value)) return next;
  const record = value as Record<string, unknown>;
  for (const channel of OUTBOUND_CHANNELS) {
    const mode = record[channel];
    if (mode === 'direct' || mode === 'proxy') next[channel] = mode;
  }
  return next;
}

function createProxyDispatcher(url: string): Dispatcher {
  return new ProxyAgent({
    uri: url,
    connections: 16,
    // 代理隧道被上游代理回收时，尽快换新连接，避免旧 socket 卡住请求。
    keepAliveTimeout: 10_000,
    keepAliveMaxTimeout: 60_000,
  });
}

function direct(): Dispatcher {
  directDispatcher ??= new Agent({
    keepAliveTimeout: 10_000,
    keepAliveMaxTimeout: 60_000,
  });
  return directDispatcher;
}

function proxy(): Dispatcher {
  proxyDispatcher ??= createProxyDispatcher(proxyUrl);
  return proxyDispatcher;
}

function disposeProxyDispatcher(): void {
  const previous = proxyDispatcher;
  proxyDispatcher = null;
  if (previous) {
    void previous.close().catch(() => undefined);
  }
}

export function applyOutboundProxy(value: string): string {
  const next = normalizeProxyUrl(value);
  if (next !== proxyUrl) {
    proxyUrl = next;
    disposeProxyDispatcher();
  }
  return proxyUrl;
}

export function applyOutboundChannels(value: unknown): OutboundChannels {
  channels = normalizeOutboundChannels(value);
  return { ...channels };
}

export function applyOutboundSettings(input: {
  proxyUrl: string;
  channels?: unknown;
}): { proxyUrl: string; channels: OutboundChannels } {
  const appliedProxy = applyOutboundProxy(input.proxyUrl);
  const appliedChannels =
    input.channels === undefined
      ? currentOutboundChannels()
      : applyOutboundChannels(input.channels);
  return { proxyUrl: appliedProxy, channels: appliedChannels };
}

export function currentOutboundProxy(): string {
  return proxyUrl;
}

export function currentOutboundChannels(): OutboundChannels {
  return { ...channels };
}

/** 该频道当前该走的代理地址；空字符串表示直连。 */
export function outboundProxyUrlFor(channel: OutboundChannel): string {
  return proxyUrl && channels[channel] === 'proxy' ? proxyUrl : '';
}

/** 给 undici.request 这类底层调用用的 dispatcher。 */
export function outboundDispatcherFor(channel: OutboundChannel): Dispatcher {
  return outboundProxyUrlFor(channel) ? proxy() : direct();
}

function fetchWithDispatcher(
  input: string | URL,
  init: UpstreamRequestInit,
  dispatcher: Dispatcher,
): Promise<Response> {
  return undiciFetch(input, {
    ...init,
    dispatcher,
  } as never) as unknown as Promise<Response>;
}

/** 统一出口：出站请求都走这里，频道代理设置才会生效。 */
export async function upstreamFetch(
  input: string | URL,
  init: UpstreamRequestInit = {},
  channel: OutboundChannel = 'gallery',
): Promise<Response> {
  const useProxy = Boolean(proxyUrl && channels[channel] === 'proxy');
  try {
    return await fetchWithDispatcher(input, init, useProxy ? proxy() : direct());
  } catch (error) {
    const method = (init.method ?? 'GET').toUpperCase();
    // 代理池里可能留着已被代理关掉的隧道；GET/HEAD 换一条新连接重试一次。
    if (
      !useProxy ||
      (method !== 'GET' && method !== 'HEAD') ||
      init.signal?.aborted
    ) {
      throw error;
    }
    disposeProxyDispatcher();
    return fetchWithDispatcher(input, init, proxyUrl ? proxy() : direct());
  }
}
