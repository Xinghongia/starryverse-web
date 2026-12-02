let csrfToken = '';

export function setSiteCsrfToken(value: string): void {
  csrfToken = value;
}

export class SiteApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly retryAfter: number | null;

  constructor(
    message: string,
    status: number,
    code: string,
    retryAfter: number | null = null,
  ) {
    super(message);
    this.name = 'SiteApiError';
    this.status = status;
    this.code = code;
    this.retryAfter = retryAfter;
  }
}

interface SiteFetchOptions {
  method?: string;
  body?: unknown;
  signal?: AbortSignal;
  headers?: HeadersInit;
  /** pagehide 时用 keepalive 把统计尾数发出去。 */
  keepalive?: boolean;
}

/** 同源 /api 请求；cookie 会话 + 写操作自动带 CSRF。 */
export async function siteFetch<T>(
  path: string,
  options: SiteFetchOptions = {},
): Promise<T> {
  const method = (options.method ?? 'GET').toUpperCase();
  const headers = new Headers(options.headers);
  headers.set('accept', 'application/json');
  if (options.body !== undefined) {
    headers.set('content-type', 'application/json');
  }
  if (method !== 'GET' && method !== 'HEAD' && csrfToken) {
    headers.set('x-csrf-token', csrfToken);
  }

  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      credentials: 'include',
      headers,
      body:
        options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: options.signal,
      keepalive: options.keepalive,
    });
  } catch (error) {
    if (options.signal?.aborted) throw error;
    throw new SiteApiError('网络连接失败，请稍后再试', 0, 'network_error');
  }

  const text = await response.text();
  let json: unknown = null;
  if (text) {
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
  }
  if (!response.ok) {
    const body = (json ?? {}) as { error?: unknown; message?: unknown };
    const retryAfterHeader = response.headers.get('retry-after');
    throw new SiteApiError(
      typeof body.message === 'string' ? body.message : '请求失败，请稍后再试',
      response.status,
      typeof body.error === 'string' ? body.error : 'request_failed',
      retryAfterHeader ? Number.parseInt(retryAfterHeader, 10) : null,
    );
  }
  return json as T;
}
