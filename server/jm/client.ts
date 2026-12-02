// SPDX-License-Identifier: GPL-3.0-only
/**
 * JM 上游客户端：签名、域名轮询、响应解密和登录。
 * 协议与容错策略参考 jm-web（GPL-3.0）的 lib/jm-api.js。
 */
import {
  JM_API_HOSTS,
  JM_MAX_API_BYTES,
  JM_TIMEOUT_MS,
  JM_TOTAL_TIMEOUT_MS,
  JM_UA,
  normalizeJmOrigin,
} from './config.js';
import {
  jmDecryptData,
  jmMultipartBody,
  jmSign,
  parseSetCookies,
} from './crypto.js';
import { upstreamFetch } from '../net/outbound.js';

export class JmError extends Error {
  readonly status: number;
  readonly code: string;
  readonly upstreamCode: number | null;
  readonly authFailure: boolean;

  constructor(
    message: string,
    status: number,
    code: string,
    options: { upstreamCode?: number | null; authFailure?: boolean } = {},
  ) {
    super(message);
    this.name = 'JmError';
    this.status = status;
    this.code = code;
    this.upstreamCode = options.upstreamCode ?? null;
    this.authFailure = options.authFailure === true;
  }
}

interface HostHealth {
  failures: number;
  until: number;
}

const hostHealth = new Map<string, HostHealth>();
const HOST_COOLDOWN_BASE_MS = 30_000;
const HOST_COOLDOWN_MAX_MS = 5 * 60_000;

function noteHostFailure(origin: string): void {
  const previous = hostHealth.get(origin);
  const failures = Math.min(20, (previous?.failures ?? 0) + 1);
  const delay = Math.min(
    HOST_COOLDOWN_MAX_MS,
    HOST_COOLDOWN_BASE_MS * 2 ** (failures - 1),
  );
  hostHealth.set(origin, { failures, until: Date.now() + delay });
}

function noteHostSuccess(origin: string): void {
  hostHealth.delete(origin);
}

function orderHosts(hosts: string[]): string[] {
  const now = Date.now();
  const healthy: string[] = [];
  const cooling: string[] = [];
  for (const host of hosts) {
    const health = hostHealth.get(host);
    if (health && health.until > now) cooling.push(host);
    else healthy.push(host);
  }
  return cooling.length ? [...healthy, ...cooling] : hosts;
}

export interface JmCookies {
  [name: string]: string;
}

export function sanitizeJmCookies(value: unknown): JmCookies {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const out: JmCookies = {};
  for (const [name, raw] of Object.entries(value).slice(0, 32)) {
    if (!/^[!#$%&'*+.^_`|~0-9A-Za-z-]{1,128}$/.test(name)) continue;
    const text = String(raw);
    if (!text || text.length > 4096 || /[\r\n]/.test(text)) continue;
    out[name] = text;
  }
  return out;
}

function cookieHeader(cookies: JmCookies): string {
  return Object.entries(cookies)
    .map(([name, value]) => `${name}=${value}`)
    .join('; ');
}

function abortError(signal?: AbortSignal): Error {
  if (signal?.reason instanceof Error) return signal.reason;
  const error = new Error('请求已取消');
  error.name = 'AbortError';
  return error;
}

async function readText(
  response: Response,
  limit: number,
  signal?: AbortSignal,
): Promise<string> {
  if (!response.body) return '';
  const declared = Number(response.headers.get('content-length') ?? '');
  if (Number.isFinite(declared) && declared > limit) {
    try {
      await response.body.cancel();
    } catch {
      // 忽略。
    }
    throw new JmError('上游响应过大', 502, 'jm_response_too_large');
  }
  const reader = response.body.getReader();
  const chunks: Buffer[] = [];
  let total = 0;
  try {
    while (true) {
      if (signal?.aborted) throw abortError(signal);
      const { done, value } = await reader.read();
      if (done) break;
      const chunk = Buffer.from(value);
      total += chunk.length;
      if (total > limit) {
        throw new JmError('上游响应过大', 502, 'jm_response_too_large');
      }
      chunks.push(chunk);
    }
    return Buffer.concat(chunks, total).toString('utf8');
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // 忽略。
    }
  }
}

export interface JmRequestOptions {
  path: string;
  query?: Record<string, string | number | undefined | null>;
  method?: 'GET' | 'POST';
  form?: { name: string; value: string | number | undefined | null }[];
  cookies?: JmCookies;
  /** 登录后 AVS 绑定在这个 origin 上，只能请求它。 */
  origin?: string;
  /** 个人中心选择的线路：只对匿名请求生效，账号请求仍固定在登录 origin。 */
  preferredOrigin?: string;
  /** chapter_view_template 返回 HTML，不做 JSON 解密。 */
  raw?: boolean;
  signal?: AbortSignal;
}

export interface JmRequestResult<T> {
  origin: string;
  data: T;
  headers: Headers;
}

export async function jmRequest<T>(
  options: JmRequestOptions,
): Promise<JmRequestResult<T>> {
  const method = options.method ?? 'GET';
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(options.query ?? {})) {
    if (value === undefined || value === null || value === '') continue;
    query.set(key, String(value));
  }
  const qs = query.toString();

  const pinnedOrigin = options.origin ? normalizeJmOrigin(options.origin) : '';
  if (options.origin && !pinnedOrigin) {
    throw new JmError('JM 会话绑定的线路不合法', 502, 'jm_origin_invalid');
  }
  const preferredOrigin = options.preferredOrigin
    ? normalizeJmOrigin(options.preferredOrigin)
    : '';
  const preferred =
    !pinnedOrigin && preferredOrigin && JM_API_HOSTS.includes(preferredOrigin)
      ? preferredOrigin
      : '';
  const hosts = pinnedOrigin
    ? [pinnedOrigin]
    : preferred
      ? [
          preferred,
          ...orderHosts(JM_API_HOSTS.filter((host) => host !== preferred)),
        ]
      : orderHosts(JM_API_HOSTS);
  const deadline = Date.now() + JM_TOTAL_TIMEOUT_MS;
  let lastError: Error | null = null;

  for (const host of hosts) {
    if (options.signal?.aborted) throw abortError(options.signal);
    const remaining = deadline - Date.now();
    if (remaining <= 0) break;
    const { token, tokenparam } = jmSign();
    const headers: Record<string, string> = {
      'user-agent': JM_UA,
      token,
      tokenparam,
    };
    const cookieText = options.cookies ? cookieHeader(options.cookies) : '';
    if (cookieText) headers.cookie = cookieText;

    let body: Buffer | undefined;
    if (options.form) {
      const multipart = jmMultipartBody(options.form);
      headers['content-type'] = multipart.contentType;
      body = multipart.body;
    }

    const controller = new AbortController();
    const onAbort = () => {
      if (!controller.signal.aborted) controller.abort(abortError(options.signal));
    };
    if (options.signal) {
      if (options.signal.aborted) throw abortError(options.signal);
      options.signal.addEventListener('abort', onAbort, { once: true });
    }
    const timer = setTimeout(() => {
      if (!controller.signal.aborted) {
        controller.abort(new JmError('JM 上游请求超时', 504, 'jm_timeout'));
      }
    }, Math.min(JM_TIMEOUT_MS, remaining));

    try {
      const response = await upstreamFetch(
        `${host}${options.path}${qs ? `?${qs}` : ''}`,
        {
          method,
          headers,
          body,
          redirect: 'manual',
          signal: controller.signal,
        },
        'jm',
      );

      if (response.status >= 300 && response.status < 400) {
        try {
          await response.body?.cancel();
        } catch {
          // 忽略。
        }
        noteHostFailure(host);
        lastError = new JmError('JM 上游返回了不允许的重定向', 502, 'jm_redirect');
        continue;
      }
      if (response.status === 401) {
        try {
          await response.body?.cancel();
        } catch {
          // 忽略。
        }
        throw new JmError('JM 账号或会话无效，请重新绑定', 401, 'jm_unauthorized', {
          authFailure: true,
        });
      }
      if (response.status >= 500) {
        try {
          await response.body?.cancel();
        } catch {
          // 忽略。
        }
        noteHostFailure(host);
        lastError = new JmError(`JM 上游服务器错误（HTTP ${response.status}）`, 502, 'jm_upstream_http');
        if (method === 'POST') throw lastError;
        continue;
      }
      if (!response.ok) {
        try {
          await response.body?.cancel();
        } catch {
          // 忽略。
        }
        throw new JmError(`JM 上游拒绝请求（HTTP ${response.status}）`, response.status, 'jm_upstream_http');
      }

      const text = await readText(response, JM_MAX_API_BYTES, options.signal);
      if (options.raw) {
        noteHostSuccess(host);
        return { origin: host, data: text as T, headers: response.headers };
      }

      let json: { code?: number; data?: unknown; errorMsg?: string };
      try {
        json = JSON.parse(text) as typeof json;
      } catch {
        noteHostFailure(host);
        lastError = new JmError('JM 上游返回了非 JSON 响应', 502, 'jm_bad_json');
        if (method === 'POST') throw lastError;
        continue;
      }
      const code = Number(json.code);
      if (code !== 200) {
        const authFailure = code === 401;
        const error = new JmError(
          typeof json.errorMsg === 'string' && json.errorMsg
            ? json.errorMsg
            : `JM 接口错误（code=${json.code}）`,
          authFailure ? 401 : 502,
          authFailure ? 'jm_unauthorized' : 'jm_upstream_error',
          { upstreamCode: Number.isFinite(code) ? code : null, authFailure },
        );
        if (authFailure || method === 'POST') throw error;
        lastError = error;
        continue;
      }
      let data = json.data;
      if (typeof data === 'string' && data.length > 0) {
        try {
          data = JSON.parse(jmDecryptData(data, token));
        } catch {
          noteHostFailure(host);
          lastError = new JmError('JM 响应解密失败', 502, 'jm_decrypt');
          if (method === 'POST') throw lastError;
          continue;
        }
      }
      noteHostSuccess(host);
      return { origin: host, data: data as T, headers: response.headers };
    } catch (error) {
      if (options.signal?.aborted) throw abortError(options.signal);
      if (error instanceof JmError && (error.authFailure || error.code === 'jm_unauthorized')) {
        throw error;
      }
      const aborted = controller.signal.aborted && controller.signal.reason instanceof Error
        ? controller.signal.reason
        : null;
      noteHostFailure(host);
      lastError = aborted instanceof Error ? aborted : (error as Error);
      if (method === 'POST') {
        throw new JmError(
          `JM 网络错误：${lastError.message || '连接失败'}`,
          504,
          'jm_network',
        );
      }
      continue;
    } finally {
      clearTimeout(timer);
      if (options.signal) options.signal.removeEventListener('abort', onAbort);
    }
  }

  if (lastError instanceof JmError) throw lastError;
  throw new JmError(
    `无法连接 JM 上游：${lastError?.message ?? '已尝试所有线路'}`,
    504,
    'jm_unreachable',
  );
}

export interface JmLoginProfile {
  uid: string;
  username: string;
  avatar: string;
  level: number;
  levelName: string;
  exp: number;
  nextLevelExp: number;
  expPercent: number;
  coin: number;
  favoriteCount: number;
  favoriteMax: number;
}

export interface JmLoginResult {
  origin: string;
  cookies: JmCookies;
  upstreamUserId: string;
  username: string;
  avatar: string;
  profile: JmLoginProfile;
}

interface JmLoginUser {
  uid?: string | number;
  id?: string | number;
  user_id?: string | number;
  username?: string;
  email?: string;
  photo?: string;
  s?: string;
  level?: string | number;
  level_name?: string;
  levelName?: string;
  exp?: string | number;
  nextLevelExp?: string | number;
  next_level_exp?: string | number;
  expPercent?: string | number;
  exp_percent?: string | number;
  coin?: string | number;
  album_favorites?: string | number;
  album_favorites_max?: string | number;
}

function numeric(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? Math.trunc(parsed) : 0;
}

function normalizeLoginProfile(data: JmLoginUser, upstreamUserId: string): JmLoginProfile {
  const username = String(data.username ?? '').slice(0, 80);
  const avatar = String(data.photo ?? '').slice(0, 300);
  const exp = numeric(data.exp);
  const nextLevelExp = numeric(data.nextLevelExp ?? data.next_level_exp);
  const rawPercent = Number(data.expPercent ?? data.exp_percent);
  const expPercent = Number.isFinite(rawPercent) && rawPercent >= 0
    ? Math.min(100, Math.round(rawPercent))
    : nextLevelExp > 0
      ? Math.min(100, Math.round((exp / nextLevelExp) * 100))
      : 0;
  return {
    uid: upstreamUserId,
    username,
    avatar,
    level: numeric(data.level) || 1,
    levelName: String(data.level_name ?? data.levelName ?? '').slice(0, 40),
    exp,
    nextLevelExp,
    expPercent,
    coin: numeric(data.coin),
    favoriteCount: numeric(data.album_favorites),
    favoriteMax: numeric(data.album_favorites_max),
  };
}

export async function jmLogin(
  username: string,
  password: string,
  preferredOrigin = '',
): Promise<JmLoginResult> {
  const { origin, data, headers } = await jmRequest<JmLoginUser>({
    path: '/login',
    method: 'POST',
    form: [
      { name: 'username', value: username },
      { name: 'password', value: password },
    ],
    preferredOrigin,
  });
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new JmError('JM 返回的登录资料格式异常', 502, 'jm_login_bad_user');
  }
  const cookies = parseSetCookies(headers);
  const avs = typeof data.s === 'string' ? data.s.trim() : '';
  if (avs) cookies.AVS = avs;
  if (!cookies.AVS) {
    throw new JmError('JM 登录成功但没有返回会话凭证', 502, 'jm_login_no_avs');
  }
  const rawId = data.uid ?? data.id ?? data.user_id ?? '';
  const upstreamUserId = /^\d{1,20}$/.test(String(rawId)) ? String(rawId) : '';
  if (!upstreamUserId) {
    throw new JmError('JM 登录资料缺少用户 ID', 502, 'jm_login_bad_user');
  }
  const profile = normalizeLoginProfile(data, upstreamUserId);
  return {
    origin,
    cookies: sanitizeJmCookies(cookies),
    upstreamUserId,
    username: profile.username,
    avatar: profile.avatar,
    profile,
  };
}
