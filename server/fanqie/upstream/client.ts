import { fanqieConfig } from '../config.js';
import {
  DeviceRejectedError,
  FanqieError,
  errorMessage,
} from '../errors.js';
import { generateSignHeaders } from '../sign/headers.js';
import type { DevicePool, FanqieDevice } from '../device/pool.js';
import { fanqieFetch, parseJson } from './http.js';

export interface SignedRequestOptions {
  method?: string;
  body?: Uint8Array;
  headers?: Record<string, string>;
  noSign?: boolean;
  timeoutMs?: number;
}

export interface SignedResponse {
  status: number;
  body: Buffer;
  device: FanqieDevice;
}

export function substituteDevice(url: string, device: FanqieDevice): string {
  const openudid = device.openudid || device.deviceId;
  return url
    .replaceAll('{device_id}', device.deviceId)
    .replaceAll('{install_id}', device.installId)
    .replaceAll('{secret_key}', device.secretKey)
    .replaceAll('{cdid}', device.cdid)
    .replaceAll('{openudid}', openudid);
}

function queryOf(url: string): string {
  return new URL(url).search.replace(/^\?/, '');
}

function headerMap(
  base: Record<string, string>,
  signed: Array<[string, string]>,
): Record<string, string> {
  const headers: Record<string, string> = { ...base };
  for (const [name, value] of signed) {
    for (const existing of Object.keys(headers)) {
      if (existing.toLowerCase() === name.toLowerCase()) delete headers[existing];
    }
    headers[name] = value;
  }
  return headers;
}

function isDeviceFailure(status: number): boolean {
  return status === 401 || status === 403;
}

function isTransient(status: number): boolean {
  return status === 429 || status >= 500;
}

export class FanqieClient {
  private readonly pool: DevicePool;

  constructor(pool: DevicePool) {
    this.pool = pool;
  }

  async request(
    rawUrl: string,
    options: SignedRequestOptions = {},
  ): Promise<SignedResponse> {
    const method = options.method ?? (options.body ? 'POST' : 'GET');
    let lastError: unknown = null;

    for (let attempt = 0; attempt < 3; attempt += 1) {
      const device = await this.pool.getDevice();
      const url = substituteDevice(rawUrl, device);
      const query = queryOf(url);
      const signed = options.noSign
        ? { headers: [] as Array<[string, string]> }
        : generateSignHeaders(query, options.body);
      const baseHeaders: Record<string, string> = {
        'user-agent': fanqieConfig.userAgent,
        accept: 'application/json',
        ...options.headers,
      };
      if (options.body) {
        baseHeaders['content-type'] ??= 'application/json; charset=utf-8';
      }
      const headers = headerMap(baseHeaders, signed.headers);

      let response;
      try {
        response = await fanqieFetch(url, {
          method,
          headers,
          body: options.body,
          timeoutMs: options.timeoutMs ?? fanqieConfig.requestTimeoutMs,
        });
      } catch (error) {
        lastError = error;
        if (attempt < 2) {
          await new Promise((resolve) => setTimeout(resolve, 250 * 2 ** attempt));
          continue;
        }
        throw error;
      }

      if (isDeviceFailure(response.status)) {
        await this.pool.replaceFailed(device.deviceId).catch((error: unknown) => {
          console.warn(`fanqie device replacement failed: ${errorMessage(error)}`);
        });
        lastError = new DeviceRejectedError(device.deviceId);
        continue;
      }
      if (isTransient(response.status) && attempt < 2) {
        lastError = new FanqieError(`upstream HTTP ${response.status}`, {
          code: 'upstream_transient',
          retryable: true,
        });
        await new Promise((resolve) => setTimeout(resolve, 250 * 2 ** attempt));
        continue;
      }
      if (response.status !== 200) {
        throw new FanqieError(`upstream HTTP ${response.status}`, {
          code: 'upstream_http',
        });
      }
      return { status: response.status, body: response.body, device };
    }

    throw lastError instanceof Error
      ? lastError
      : new FanqieError('upstream request failed', {
          code: 'upstream_failed',
        });
  }

  async json<T>(
    rawUrl: string,
    options: SignedRequestOptions = {},
  ): Promise<{ data: T; device: FanqieDevice }> {
    const response = await this.request(rawUrl, options);
    return {
      data: parseJson<T>(response.body, new URL(rawUrl).pathname),
      device: response.device,
    };
  }

  /** 正文接口返回设备级 Invalid 时，换一个新设备再试。 */
  replaceDevice(deviceId: string): Promise<FanqieDevice> {
    return this.pool.replaceFailed(deviceId);
  }
}
