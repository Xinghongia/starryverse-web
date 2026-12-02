/**
 * libmagic_cipher.so 里的设备指纹原语：
 * `maesProcess`（魔改 AES-128-CBC + 流加密）与 `mbase64Process`
 * （自定义字母表 Base64），以及 `X-FP-Sign` 的构造。
 *
 * 逐行移植自 StarryVerse `protocol/fingerprint.dart`。
 */
import { ecb } from '@noble/ciphers/aes.js';
import { hmac } from '@noble/hashes/hmac.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { hex, stdBase64Decode, stdBase64Encode, utf8Bytes } from './int-utils';
import { fingerprintSbox } from './tables';

const TRANSPOSE_TABLE = [0, 4, 8, 12, 1, 5, 9, 13, 2, 6, 10, 14, 3, 7, 11, 15];

function transpose(b: Uint8Array): Uint8Array {
  const out = new Uint8Array(16);
  for (let i = 0; i < 16; i++) out[i] = b[TRANSPOSE_TABLE[i]];
  return out;
}

function keystream(key: Uint8Array, n: number): Uint8Array {
  const s = new Uint8Array(fingerprintSbox);
  const k = new Uint8Array(256);
  for (let i = 0; i < 256; i++) k[i] = key[i & 15];
  let b = 0;
  let i = 0;
  while (i < 256) {
    let t = s[i];
    b = (t + b + k[i]) & 0xff;
    s[i] = s[b];
    s[b] = t ^ 0x66;
    t = s[i + 1];
    b = (b + t + k[i + 1]) & 0xff;
    s[i + 1] = s[b];
    s[b] = t ^ 0x66;
    i += 2;
  }

  const out = new Uint8Array(n);
  let a = 0;
  b = 0;
  for (let j = 0; j < n; j++) {
    a = (a + 1) & 0xff;
    const c = s[a];
    b = (b + c) & 0xff;
    s[a] = s[b];
    s[b] = c;
    out[j] = s[(c + s[a]) & 0xff] ^ ((j + 0x34) & 0xff);
  }
  return out;
}

function aesEcbBlock(key: Uint8Array, block: Uint8Array, encrypt: boolean): Uint8Array {
  const engine = ecb(key, { disablePadding: true });
  return encrypt ? engine.encrypt(block) : engine.decrypt(block);
}

export function maesEncrypt(
  key1: Uint8Array,
  key2: Uint8Array,
  data: Uint8Array,
): Uint8Array {
  if (key1.length !== 16 || key2.length !== 16) {
    throw new Error('maes keys must be 16 bytes');
  }
  const padn = 16 - (data.length & 0xf);
  const padded = new Uint8Array(data.length + padn);
  padded.set(data, 0);
  padded.fill(padn, data.length);

  const out = new Uint8Array(padded.length);
  let prev = key2;
  let off = 0;
  while (off < padded.length) {
    const blk = new Uint8Array(16);
    for (let i = 0; i < 16; i++) blk[i] = padded[off + i] ^ prev[i];
    const c = transpose(aesEcbBlock(key1, transpose(blk), true));
    out.set(c, off);
    prev = c;
    off += 16;
  }
  const stream = keystream(key1, out.length);
  const result = new Uint8Array(out.length);
  for (let i = 0; i < out.length; i++) result[i] = out[i] ^ stream[i];
  return result;
}

export function maesDecrypt(
  key1: Uint8Array,
  key2: Uint8Array,
  data: Uint8Array,
): Uint8Array {
  if (key1.length !== 16 || key2.length !== 16) {
    throw new Error('maes keys must be 16 bytes');
  }
  if (data.length % 16 !== 0) throw new Error('maes ciphertext not block aligned');
  const stream = keystream(key1, data.length);
  const raw = new Uint8Array(data.length);
  for (let i = 0; i < data.length; i++) raw[i] = data[i] ^ stream[i];

  const out = new Uint8Array(raw.length);
  let prev = key2;
  let off = 0;
  while (off < raw.length) {
    const blk = transpose(aesEcbBlock(key1, transpose(raw.subarray(off, off + 16)), false));
    for (let i = 0; i < 16; i++) out[off + i] = blk[i] ^ prev[i];
    prev = raw.subarray(off, off + 16);
    off += 16;
  }
  const padn = out[out.length - 1];
  if (padn < 1 || padn > 16) throw new Error('bad padding');
  for (let i = out.length - padn; i < out.length; i++) {
    if (out[i] !== padn) throw new Error('bad padding');
  }
  return out.subarray(0, out.length - padn);
}

const B64_STD = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** 自定义字母表 Base64（标准 Base64 后逐字符替换，'=' 保留）。 */
export function mbase64Encode(table: Uint8Array, data: Uint8Array): Uint8Array {
  if (table.length !== 64) throw new Error('mbase64 table must be 64 bytes');
  const std = stdBase64Encode(data);
  const out = new Uint8Array(std.length);
  for (let i = 0; i < std.length; i++) {
    const code = std.charCodeAt(i);
    out[i] = code === 0x3d ? code : table[B64_STD.indexOf(std[i])];
  }
  return out;
}

export function mbase64Decode(table: Uint8Array, data: Uint8Array): Uint8Array {
  if (table.length !== 64) throw new Error('mbase64 table must be 64 bytes');
  const rev = new Int32Array(256).fill(-1);
  for (let i = 0; i < 64; i++) rev[table[i]] = i;
  const std = new Uint8Array(data.length);
  for (let i = 0; i < data.length; i++) {
    const c = data[i];
    if (c === 0x3d) {
      std[i] = c;
    } else {
      const idx = rev[c];
      if (idx < 0) throw new Error('invalid mbase64 char');
      std[i] = B64_STD.charCodeAt(idx);
    }
  }
  return stdBase64Decode(asciiBytesToString(std));
}

function asciiBytesToString(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return s;
}

/** X-FP-Sign = hex(HMAC-SHA256(fpHmacSecret, fingerprintString))。 */
export function sign(hmacSecret: Uint8Array, fingerprint: string): string {
  return hex(hmac(sha256, hmacSecret, utf8Bytes(fingerprint)));
}
