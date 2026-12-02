import { fanqieConfig } from '../config.js';
import { FanqieError, errorMessage } from '../errors.js';
import { upstreamFetch } from '../../net/outbound.js';

export interface FanqieHttpOptions {
  method?: string;
  headers?: Record<string, string>;
  body?: Uint8Array;
  timeoutMs?: number;
  maxBytes?: number;
}

export interface FanqieHttpResponse {
  status: number;
  headers: Headers;
  body: Buffer;
}

function safeLabel(url: string): string {
  try {
    const parsed = new URL(url);
    return `${parsed.host}${parsed.pathname}`;
  } catch {
    return 'invalid-url';
  }
}

export async function fanqieFetch(
  url: string,
  options: FanqieHttpOptions = {},
): Promise<FanqieHttpResponse> {
  const timeoutMs = options.timeoutMs ?? fanqieConfig.requestTimeoutMs;
  const maxBytes = options.maxBytes ?? fanqieConfig.maxBodyBytes;
  const started = Date.now();
  try {
    const response = await upstreamFetch(
      url,
      {
        method: options.method ?? 'GET',
        headers: options.headers,
        body: options.body ? Buffer.from(options.body) : undefined,
        signal: AbortSignal.timeout(timeoutMs),
        redirect: 'follow',
      },
      'fanqie',
    );
    const contentLength = Number(response.headers.get('content-length') ?? 0);
    if (contentLength > maxBytes) {
      throw new FanqieError('upstream response too large', {
        code: 'upstream_too_large',
      });
    }
    const body = Buffer.from(await response.arrayBuffer());
    if (body.length > maxBytes) {
      throw new FanqieError('upstream response too large', {
        code: 'upstream_too_large',
      });
    }
    console.info(
      `fanqie ${options.method ?? 'GET'} ${safeLabel(url)} -> ${response.status} ${body.length}B ${Date.now() - started}ms`,
    );
    return { status: response.status, headers: response.headers, body };
  } catch (error) {
    if (error instanceof FanqieError) throw error;
    console.warn(
      `fanqie ${options.method ?? 'GET'} ${safeLabel(url)} failed: ${errorMessage(error)}`,
    );
    throw new FanqieError(`upstream request failed: ${errorMessage(error)}`, {
      code: 'upstream_unreachable',
      retryable: true,
      cause: error,
    });
  }
}

export function parseJson<T>(body: Buffer, label: string): T {
  try {
    return JSON.parse(body.toString('utf8')) as T;
  } catch (error) {
    throw new FanqieError(`${label} returned invalid JSON`, {
      code: 'upstream_invalid_json',
      cause: error,
    });
  }
}

export async function fanqieJson<T>(
  url: string,
  options: FanqieHttpOptions = {},
): Promise<{ status: number; data: T }> {
  const response = await fanqieFetch(url, options);
  return {
    status: response.status,
    data: parseJson<T>(response.body, safeLabel(url)),
  };
}
