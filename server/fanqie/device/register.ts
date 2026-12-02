import { gzip, sortedQuery } from '../crypto/bytes.js';
import { fanqieConfig } from '../config.js';
import { FanqieError, errorMessage } from '../errors.js';
import { fanqieFetch, parseJson } from '../upstream/http.js';
import { generateSignHeaders } from '../sign/headers.js';
import {
  decryptRegisterKey,
  encryptRegisterKeyRequest,
  ttEncrypt,
} from './crypto.js';
import {
  deviceQuery,
  deviceRegisterBody,
  newDevInfo,
  type DevInfo,
} from './profile.js';

const REGISTER_URL = 'https://log.snssdk.com/service/2/device_register/';
const REGISTER_KEY_URL =
  'https://reading.snssdk.com/reading/crypt/registerkey';

export interface RegisteredDevice {
  deviceId: string;
  installId: string;
  secretKey: string;
  openudid: string;
  cdid: string;
  registeredVersionCode: string;
  createdAt: string;
  lastUsed: string;
  useCount: number;
}

interface DeviceRegisterResponse {
  device_id_str?: string;
  device_id?: string | number;
  install_id_str?: string;
  install_id?: string | number;
}

interface RegisterKeyResponse {
  data?: { key?: string };
}

function pickId(
  value: string | number | undefined,
  fallback: string | number | undefined,
): string {
  if (typeof value === 'string' && value) return value;
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  if (typeof fallback === 'string' && fallback) return fallback;
  if (typeof fallback === 'number' && Number.isFinite(fallback)) {
    return String(fallback);
  }
  return '';
}

async function deviceRegister(
  info: DevInfo,
): Promise<{ deviceId: string; installId: string }> {
  const body = Buffer.from(JSON.stringify(deviceRegisterBody(info)));
  const encrypted = ttEncrypt(gzip(body));
  const query = deviceQuery(info);
  const url = `${REGISTER_URL}?${query}`;

  const response = await fanqieFetch(url, {
    method: 'POST',
    headers: {
      'content-type': 'application/octet-stream;tt-data=a',
      'accept-encoding': 'gzip',
      'user-agent': info.userAgent,
      host: 'log.snssdk.com',
      connection: 'Keep-Alive',
    },
    body: encrypted,
    timeoutMs: fanqieConfig.registrationTimeoutMs,
  });

  if (response.status !== 200) {
    throw new FanqieError(`device_register HTTP ${response.status}`, {
      code: 'device_register_failed',
      retryable: response.status === 429 || response.status >= 500,
    });
  }

  const data = parseJson<DeviceRegisterResponse>(
    response.body,
    'device_register',
  );
  const deviceId = pickId(data.device_id_str, data.device_id);
  const installId = pickId(data.install_id_str, data.install_id);
  if (!deviceId || !installId) {
    throw new FanqieError('device_register returned no device identity', {
      code: 'device_register_invalid',
    });
  }
  return { deviceId, installId };
}

async function registerKey(
  deviceId: string,
  installId: string,
): Promise<string> {
  const content = encryptRegisterKeyRequest(deviceId);
  const query = sortedQuery([
    ['aid', '1967'],
    ['app_name', 'novelapp'],
    ['channel', '0'],
    ['device_id', deviceId],
    ['device_platform', 'android'],
    ['iid', installId],
    ['os_version', '0'],
    ['version_code', '6.1.5.32'],
    ['version_name', '6.1.5.32'],
  ]);
  const body = gzip(Buffer.from(JSON.stringify({ content })));
  const signed = generateSignHeaders(query, body, {
    enableGorgon: true,
  });
  const headers: Record<string, string> = {
    'user-agent': 'com.dragon.read',
    'content-encoding': 'gzip',
  };
  for (const [name, value] of signed.headers) headers[name] = value;

  const url = `${REGISTER_KEY_URL}?${query}`;
  let lastError = '';

  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const response = await fanqieFetch(url, {
        method: 'POST',
        headers,
        body,
        timeoutMs: fanqieConfig.registrationTimeoutMs,
      });
      if (response.status !== 200) {
        lastError = `HTTP ${response.status}`;
      } else {
        const data = parseJson<RegisterKeyResponse>(
          response.body,
          'registerkey',
        );
        const key = data.data?.key ?? '';
        if (!key) {
          lastError = 'missing key';
        } else {
          const decrypted = decryptRegisterKey(key);
          if (!decrypted.length) {
            lastError = 'empty key';
          } else {
            return decrypted.toString('hex').toUpperCase();
          }
        }
      }
    } catch (error) {
      lastError = errorMessage(error);
    }
    if (attempt < 2) {
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  }

  throw new FanqieError(`registerkey failed: ${lastError}`, {
    code: 'registerkey_failed',
    retryable: true,
  });
}

export async function registerDevice(): Promise<RegisteredDevice> {
  const info = newDevInfo();
  const { deviceId, installId } = await deviceRegister(info);
  const secretKey = await registerKey(deviceId, installId);
  const now = new Date().toISOString();
  return {
    deviceId,
    installId,
    secretKey,
    openudid: info.openudid,
    cdid: info.cdid,
    registeredVersionCode: info.versionCode,
    createdAt: now,
    lastUsed: now,
    useCount: 0,
  };
}
