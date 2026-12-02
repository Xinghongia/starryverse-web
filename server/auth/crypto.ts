import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  hkdfSync,
  randomBytes,
  randomInt,
  timingSafeEqual,
} from 'node:crypto';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { resolveDbPath } from '../db/database.js';

const SECRET_FILE = 'app-secret';
const INVITE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

let cachedSecret: Buffer | null = null;

function parseSecret(value: string): Buffer {
  const trimmed = value.trim();
  if (/^[0-9a-fA-F]{64}$/.test(trimmed)) {
    return Buffer.from(trimmed, 'hex');
  }
  try {
    const decoded = Buffer.from(trimmed, 'base64');
    if (decoded.length >= 32) return decoded.subarray(0, 32);
  } catch {
    // 不是 base64 时继续尝试原始字符串。
  }
  if (Buffer.byteLength(trimmed, 'utf8') >= 32) {
    return createHash('sha256').update(trimmed, 'utf8').digest();
  }
  throw new Error('APP_SECRET 至少需要 32 字节');
}

/** APP_SECRET 优先；没配置时在数据库目录生成一次密钥文件，随数据卷持久化。 */
export function getAppSecret(): Buffer {
  if (cachedSecret) return cachedSecret;
  const fromEnv = process.env.APP_SECRET?.trim();
  if (fromEnv) {
    cachedSecret = parseSecret(fromEnv);
    return cachedSecret;
  }

  const file = path.join(path.dirname(resolveDbPath()), SECRET_FILE);
  try {
    if (existsSync(file)) {
      cachedSecret = parseSecret(readFileSync(file, 'utf8'));
      return cachedSecret;
    }
    const generated = randomBytes(32);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, generated.toString('hex'), { mode: 0o600 });
    try {
      chmodSync(file, 0o600);
    } catch {
      // Windows 上 chmod 语义有限，失败不影响使用。
    }
    cachedSecret = generated;
    console.warn(
      '[auth] 未配置 APP_SECRET，已生成本地密钥文件；备份数据库时请一并备份 data/db/app-secret',
    );
    return cachedSecret;
  } catch (error) {
    throw new Error(`无法初始化 APP_SECRET：${String(error)}`);
  }
}

/** 只给测试用；生产进程不会在运行中换密钥。 */
export function resetSecretCacheForTests(): void {
  cachedSecret = null;
}

function myukoKey(): Buffer {
  return Buffer.from(
    hkdfSync(
      'sha256',
      getAppSecret(),
      Buffer.from('anime-republic', 'utf8'),
      Buffer.from('myuko-link-v1', 'utf8'),
      32,
    ),
  );
}

/** 上游账号密码使用独立子密钥，和会话密文分开；轮换时可单独失效。 */
function upstreamCredentialsKey(): Buffer {
  return Buffer.from(
    hkdfSync(
      'sha256',
      getAppSecret(),
      Buffer.from('anime-republic', 'utf8'),
      Buffer.from('upstream-credentials-v1', 'utf8'),
      32,
    ),
  );
}

function encryptWithKey(key: Buffer, value: unknown, aad: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(aad, 'utf8'));
  const plaintext = Buffer.from(JSON.stringify(value), 'utf8');
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [
    'v1',
    iv.toString('base64url'),
    tag.toString('base64url'),
    ciphertext.toString('base64url'),
  ].join('.');
}

function decryptWithKey<T>(key: Buffer, token: string, aad: string): T {
  const parts = token.split('.');
  if (parts.length !== 4 || parts[0] !== 'v1') {
    throw new Error('加密数据格式不正确');
  }
  let iv: Buffer;
  let tag: Buffer;
  let ciphertext: Buffer;
  try {
    iv = Buffer.from(parts[1] ?? '', 'base64url');
    tag = Buffer.from(parts[2] ?? '', 'base64url');
    ciphertext = Buffer.from(parts[3] ?? '', 'base64url');
  } catch {
    throw new Error('加密数据格式不正确');
  }
  if (iv.length !== 12 || tag.length !== 16) {
    throw new Error('加密数据格式不正确');
  }
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAAD(Buffer.from(aad, 'utf8'));
  decipher.setAuthTag(tag);
  const plaintext = Buffer.concat([
    decipher.update(ciphertext),
    decipher.final(),
  ]);
  return JSON.parse(plaintext.toString('utf8')) as T;
}

export function encryptJson(value: unknown, aad: string): string {
  return encryptWithKey(myukoKey(), value, aad);
}

export function decryptJson<T>(token: string, aad: string): T {
  return decryptWithKey<T>(myukoKey(), token, aad);
}

export function encryptUpstreamJson(value: unknown, aad: string): string {
  return encryptWithKey(upstreamCredentialsKey(), value, aad);
}

export function decryptUpstreamJson<T>(token: string, aad: string): T {
  return decryptWithKey<T>(upstreamCredentialsKey(), token, aad);
}

export function sha256(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

/** CSRF token 由会话 token 派生，服务端不用额外保存明文。 */
export function hmacSha256(secret: Buffer | string, value: string): string {
  return createHmac('sha256', secret).update(value, 'utf8').digest('base64url');
}

export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}

export function randomInviteCode(length = 10): string {
  let value = '';
  for (let index = 0; index < length; index += 1) {
    value += INVITE_ALPHABET[randomInt(0, INVITE_ALPHABET.length)];
  }
  return value;
}

export function constantTimeEqual(left: string, right: string): boolean {
  const a = Buffer.from(left, 'utf8');
  const b = Buffer.from(right, 'utf8');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}
