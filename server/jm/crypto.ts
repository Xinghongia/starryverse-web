// SPDX-License-Identifier: GPL-3.0-only
/**
 * JM 请求签名、响应解密与 multipart 编码。
 * 协议实现参考 jm-web（GPL-3.0）的 lib/jm-api.js。
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { JM_API_SECRET, JM_API_VERSION } from './config.js';

export interface JmSignature {
  token: string;
  tokenparam: string;
}

export function jmMd5(value: string): string {
  return createHash('md5').update(value, 'utf8').digest('hex');
}

export function jmSign(now = Date.now()): JmSignature {
  const ts = Math.floor(now / 1000);
  return {
    token: jmMd5(`${ts}${JM_API_SECRET}`),
    tokenparam: `${ts},${JM_API_VERSION}`,
  };
}

/** data 是 AES-256-ECB/PKCS5 Base64；密钥就是本次请求 token 的 32 位 hex 字符串。 */
export function jmDecryptData(payload: string, token: string): string {
  const decipher = createDecipheriv(
    'aes-256-ecb',
    Buffer.from(token, 'utf8'),
    null,
  );
  decipher.setAutoPadding(true);
  return Buffer.concat([
    decipher.update(Buffer.from(payload, 'base64')),
    decipher.final(),
  ]).toString('utf8');
}

/** 兼容只做兼容读取；本项目不向上游发送加密请求体。 */
export function jmEncryptData(plaintext: string, token: string): string {
  const cipher = createCipheriv(
    'aes-256-ecb',
    Buffer.from(token, 'utf8'),
    null,
  );
  cipher.setAutoPadding(true);
  return Buffer.concat([
    cipher.update(Buffer.from(plaintext, 'utf8')),
    cipher.final(),
  ]).toString('base64');
}

export function jmMultipartBody(
  parts: { name: string; value: string | number | undefined | null }[],
): { contentType: string; body: Buffer } {
  const boundary = `----JMW${randomBytes(12).toString('hex')}`;
  const chunks: Buffer[] = [];
  for (const part of parts) {
    if (part.value === undefined || part.value === null) continue;
    chunks.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="${part.name}"\r\n\r\n${part.value}\r\n`,
        'utf8',
      ),
    );
  }
  chunks.push(Buffer.from(`--${boundary}--\r\n`, 'utf8'));
  return {
    contentType: `multipart/form-data; boundary=${boundary}`,
    body: Buffer.concat(chunks),
  };
}

/** 解析 Set-Cookie；返回 name→value，过期/删除的 cookie 不保留。 */
export function parseSetCookies(headers: Headers): Record<string, string> {
  const cookies: Record<string, string> = {};
  let lines: string[] = [];
  try {
    lines =
      typeof headers.getSetCookie === 'function'
        ? headers.getSetCookie()
        : headers.get('set-cookie')
          ? [headers.get('set-cookie') as string]
          : [];
  } catch {
    lines = [];
  }
  for (const line of lines) {
    const index = line.indexOf(';');
    const pair = (index === -1 ? line : line.slice(0, index)).trim();
    const eq = pair.indexOf('=');
    if (eq <= 0) continue;
    const name = pair.slice(0, eq).trim();
    const value = pair.slice(eq + 1).trim();
    if (!/^[!#$%&'*+.^_`|~0-9A-Za-z-]{1,128}$/.test(name)) continue;
    if (!value || value.length > 4096 || /[\r\n]/.test(value)) continue;
    const attrs = index === -1 ? '' : line.slice(index + 1);
    const maxAge = attrs.match(/max-age\s*=\s*(-?\d+)/i);
    const expired = maxAge ? Number(maxAge[1]) <= 0 : false;
    if (!expired) cookies[name] = value;
  }
  return cookies;
}
