import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes as nodeRandomBytes,
  randomUUID,
} from 'node:crypto';
import { gzipSync, gunzipSync } from 'node:zlib';

export const BLOCK = 16;

export function concatBytes(...parts: Uint8Array[]): Buffer {
  return Buffer.concat(parts.map((part) => Buffer.from(part)));
}

export function bytesToHex(data: Uint8Array): string {
  return Buffer.from(data).toString('hex');
}

export function hexToBytes(value: string): Buffer {
  if (value.length % 2 !== 0 || !/^[0-9a-f]*$/i.test(value)) {
    throw new Error('invalid hex input');
  }
  return Buffer.from(value, 'hex');
}

export function bytesToBase64(data: Uint8Array): string {
  return Buffer.from(data).toString('base64');
}

export function base64ToBytes(value: string): Buffer {
  return Buffer.from(value, 'base64');
}

export function utf8(value: string): Buffer {
  return Buffer.from(value, 'utf8');
}

export function randomBytes(length: number): Buffer {
  return nodeRandomBytes(length);
}

export function randomHex(length: number): string {
  return nodeRandomBytes(Math.ceil(length / 2)).toString('hex').slice(0, length);
}

export function randomAlnum(length: number): string {
  const alphabet = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const bytes = nodeRandomBytes(length);
  let out = '';
  for (const byte of bytes) out += alphabet[byte % alphabet.length];
  return out;
}

export function randomUuid(): string {
  return randomUUID();
}

export function randomMac(): string {
  const bytes = nodeRandomBytes(6);
  return [...bytes]
    .map((byte) => byte.toString(16).padStart(2, '0').toUpperCase())
    .join(':');
}

export function randomInt32(): number {
  return nodeRandomBytes(4).readInt32LE(0);
}

export function md5(data: Uint8Array | string): Buffer {
  return createHash('md5').update(data).digest();
}

export function md5Hex(data: Uint8Array | string): string {
  return createHash('md5').update(data).digest('hex');
}

export function sha512(data: Uint8Array | string): Buffer {
  return createHash('sha512').update(data).digest();
}

export function pkcs7Pad(data: Uint8Array, block = BLOCK): Buffer {
  const pad = block - (data.length % block);
  return concatBytes(Buffer.from(data), Buffer.alloc(pad, pad));
}

export function pkcs7Unpad(
  data: Uint8Array,
  block = BLOCK,
  strict = false,
): Buffer {
  if (data.length === 0) {
    if (strict) throw new Error('pkcs7: empty input');
    return Buffer.alloc(0);
  }
  const pad = data[data.length - 1] ?? 0;
  if (strict) {
    if (data.length % block !== 0) {
      throw new Error('pkcs7: input not block aligned');
    }
    if (pad === 0 || pad > block || pad > data.length) {
      throw new Error('pkcs7: invalid padding');
    }
    for (let i = data.length - pad; i < data.length; i += 1) {
      if (data[i] !== pad) throw new Error('pkcs7: inconsistent padding');
    }
    return Buffer.from(data.subarray(0, data.length - pad));
  }
  if (pad > 0 && pad <= block && pad <= data.length) {
    return Buffer.from(data.subarray(0, data.length - pad));
  }
  return Buffer.from(data);
}

export function aesCbcEncrypt(
  data: Uint8Array,
  key: Uint8Array,
  iv: Uint8Array,
): Buffer {
  if (data.length % BLOCK !== 0) throw new Error('aes-cbc input not aligned');
  const algorithm = key.length === 16 ? 'aes-128-cbc' : 'aes-256-cbc';
  const cipher = createCipheriv(algorithm, key, iv);
  cipher.setAutoPadding(false);
  return concatBytes(cipher.update(data), cipher.final());
}

export function aesCbcDecrypt(
  data: Uint8Array,
  key: Uint8Array,
  iv: Uint8Array,
): Buffer {
  if (data.length % BLOCK !== 0) throw new Error('aes-cbc input not aligned');
  const algorithm = key.length === 16 ? 'aes-128-cbc' : 'aes-256-cbc';
  const decipher = createDecipheriv(algorithm, key, iv);
  decipher.setAutoPadding(false);
  return concatBytes(decipher.update(data), decipher.final());
}

export function gzip(data: Uint8Array): Buffer {
  return gzipSync(data);
}

export function gunzip(data: Uint8Array): Buffer {
  return gunzipSync(data);
}

export function maybeGunzip(data: Uint8Array): Buffer {
  if (data.length >= 2 && data[0] === 0x1f && data[1] === 0x8b) {
    return gunzip(data);
  }
  return Buffer.from(data);
}

export function goQueryEscape(value: string): string {
  let out = '';
  for (const byte of utf8(value)) {
    if (
      (byte >= 0x41 && byte <= 0x5a) ||
      (byte >= 0x61 && byte <= 0x7a) ||
      (byte >= 0x30 && byte <= 0x39) ||
      byte === 0x2d ||
      byte === 0x5f ||
      byte === 0x2e ||
      byte === 0x7e
    ) {
      out += String.fromCharCode(byte);
    } else if (byte === 0x20) {
      out += '+';
    } else {
      out += `%${byte.toString(16).toUpperCase().padStart(2, '0')}`;
    }
  }
  return out;
}

export function sortedQuery(params: Array<[string, string]>): string {
  return [...params]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([key, value]) => `${goQueryEscape(key)}=${goQueryEscape(value)}`)
    .join('&');
}

export function queryParam(query: string, name: string): string {
  const params = new URLSearchParams(query);
  return params.get(name) ?? '';
}
