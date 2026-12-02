import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP_ROOT = path.resolve(HERE, '..', '..');

function numberFromEnv(value: string | undefined, fallback: number): number {
  const parsed = Number.parseInt(value ?? '', 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function resolveDataDir(): string {
  const configured = process.env.FANQIE_DATA_DIR?.trim();
  if (!configured) return path.join(APP_ROOT, 'data', 'fanqie');
  return path.isAbsolute(configured)
    ? configured
    : path.resolve(process.cwd(), configured);
}

const DATA_DIR = resolveDataDir();

export const fanqieConfig = {
  dataDir: DATA_DIR,
  deviceFile: path.join(DATA_DIR, 'devices.json'),
  deviceCount: Math.min(
    numberFromEnv(process.env.FANQIE_DEVICE_COUNT, 1),
    5,
  ),
  requestTimeoutMs: numberFromEnv(
    process.env.FANQIE_REQUEST_TIMEOUT_MS,
    20_000,
  ),
  registrationTimeoutMs: numberFromEnv(
    process.env.FANQIE_REGISTRATION_TIMEOUT_MS,
    30_000,
  ),
  maxBodyBytes: numberFromEnv(
    process.env.FANQIE_MAX_BODY_BYTES,
    32 * 1024 * 1024,
  ),
  userAgent:
    process.env.FANQIE_USER_AGENT?.trim() ||
    'com.dragon.read/66732 (Linux; U; Android 10; zh_CN; Pixel 4 XL; Build/QD1A.190821.007;tt-ok/3.12.13.4-tiktok)',
} as const;

export function fanqieEnabled(): boolean {
  return process.env.FANQIE_ENABLED !== '0';
}
