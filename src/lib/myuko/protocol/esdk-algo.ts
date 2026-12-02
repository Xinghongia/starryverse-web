/**
 * MagicSDK v3 的六个魔改算法，字节级对齐 `libmagic_cipher.so`。
 * 不要替换成标准实现：XOR / RC4 / Base64 / TEA / ChaCha20 / Blowfish 全被改过。
 *
 * 逐行移植自 StarryVerse `protocol/esdk_algo.dart`。
 */
import {
  MASK32,
  asciiBytes,
  readBe32,
  readLe32,
  rotl32,
  u32,
  ushr,
  writeBe32,
} from './int-utils';
import { blowfishInitBytes } from './tables';

// ------------------------------------------------------------- MagicXOR
export function xorCrypt(key: Uint8Array, data: Uint8Array): Uint8Array {
  if (key.length !== 8) throw new Error('XOR key must be 8 bytes');
  const out = new Uint8Array(data.length);
  let c = 0x5a;
  for (let i = 0; i < data.length; i++) {
    const x = ((c + i) & 0xff) ^ data[i] ^ key[i & 7];
    c = ((x << 3) | (x >>> 5)) & 0xff;
    out[i] = c;
  }
  return out;
}

export function xorDecrypt(key: Uint8Array, data: Uint8Array): Uint8Array {
  if (key.length !== 8) throw new Error('XOR key must be 8 bytes');
  const out = new Uint8Array(data.length);
  let c = 0x5a;
  for (let i = 0; i < data.length; i++) {
    const b = data[i];
    const r = ((b << 5) | (b >>> 3)) & 0xff;
    out[i] = r ^ ((c + i) & 0xff) ^ key[i & 7];
    c = b;
  }
  return out;
}

// ------------------------------------------------------------- MagicRC4
export function rc4Crypt(key: Uint8Array, data: Uint8Array): Uint8Array {
  if (key.length !== 16) throw new Error('RC4 key must be 16 bytes');
  const s = new Uint8Array(256);
  for (let i = 0; i < 256; i++) s[i] = (i + 13) & 0xff;
  let j = 0;
  for (let i = 0; i < 256; i++) {
    const c = s[i];
    j = (j + c + key[i & 15] + (i ^ 0xaa)) & 0xff;
    s[i] = s[j];
    s[j] = c;
  }
  let a = 0x11;
  let b = 0x22;
  const out = new Uint8Array(data.length);
  for (let i = 0; i < data.length; i++) {
    a = (a + b + 1) & 0xff;
    const c = s[a];
    b = (b + c) & 0xff;
    s[a] = s[b];
    s[b] = c;
    out[i] = s[((s[a] + c) ^ key[i & 15]) & 0xff] ^ data[i];
  }
  return out;
}

// ---------------------------------------------------------- MagicBase64
const B64_ALPHABET = asciiBytes(
  'ghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789+/abcdef',
);

const B64_REVERSE = (() => {
  const rev = new Int32Array(256).fill(-1);
  for (let i = 0; i < B64_ALPHABET.length; i++) rev[B64_ALPHABET[i]] = i;
  return rev;
})();

export function b64Encode(data: Uint8Array): Uint8Array {
  const rem = data.length % 3;
  const out = new Uint8Array(
    Math.floor(data.length / 3) * 4 + (rem === 0 ? 0 : rem === 1 ? 2 : 3),
  );
  let oi = 0;
  let i = 0;
  while (i + 2 < data.length) {
    const b0 = data[i];
    const b1 = data[i + 1];
    const b2 = data[i + 2];
    out[oi++] = B64_ALPHABET[b0 >>> 2];
    out[oi++] = B64_ALPHABET[((b0 << 4) | (b1 >>> 4)) & 0x3f];
    out[oi++] = B64_ALPHABET[((b1 << 2) | (b2 >>> 6)) & 0x3f];
    out[oi++] = B64_ALPHABET[b2 & 0x3f];
    i += 3;
  }
  if (rem === 1) {
    const b0 = data[i];
    out[oi++] = B64_ALPHABET[b0 >>> 2];
    out[oi] = B64_ALPHABET[(b0 << 4) & 0x3f];
  } else if (rem === 2) {
    const b0 = data[i];
    const b1 = data[i + 1];
    out[oi++] = B64_ALPHABET[b0 >>> 2];
    out[oi++] = B64_ALPHABET[((b0 << 4) | (b1 >>> 4)) & 0x3f];
    out[oi] = B64_ALPHABET[(b1 << 2) & 0x3f];
  }
  return out;
}

export function b64Decode(data: Uint8Array): Uint8Array {
  const rem = data.length % 4;
  if (rem === 1) throw new Error(`bad base64 length ${data.length}`);
  const out = new Uint8Array(
    Math.floor(data.length / 4) * 3 + (rem === 0 ? 0 : rem === 2 ? 1 : 2),
  );
  let oi = 0;
  let i = 0;
  const rev = (b: number): number => {
    const v = B64_REVERSE[b];
    if (v < 0) throw new Error('invalid base64 char');
    return v;
  };
  while (i + 3 < data.length) {
    const v =
      (rev(data[i]) << 18) |
      (rev(data[i + 1]) << 12) |
      (rev(data[i + 2]) << 6) |
      rev(data[i + 3]);
    out[oi++] = (v >>> 16) & 0xff;
    out[oi++] = (v >>> 8) & 0xff;
    out[oi++] = v & 0xff;
    i += 4;
  }
  if (rem === 2) {
    const v = (rev(data[i]) << 18) | (rev(data[i + 1]) << 12);
    out[oi] = (v >>> 16) & 0xff;
  } else if (rem === 3) {
    const v =
      (rev(data[i]) << 18) |
      (rev(data[i + 1]) << 12) |
      (rev(data[i + 2]) << 6);
    out[oi++] = (v >>> 16) & 0xff;
    out[oi] = (v >>> 8) & 0xff;
  }
  return out;
}

// ------------------------------------------------------------- MagicTEA
const TEA_DELTA = 0xb7e15163;

function teaEncryptBlock(block: Uint8Array, off: number, key: Uint8Array): [number, number] {
  let v0 = readBe32(block, off);
  let v1 = readBe32(block, off + 4);
  const k0 = readBe32(key, 0);
  const k1 = readBe32(key, 4);
  const k2 = readBe32(key, 8);
  const k3 = readBe32(key, 12);
  let s = TEA_DELTA;
  for (let i = 0; i < 32; i++) {
    v0 = u32(v0 + (u32(ushr(v1, 3) + k1) ^ u32(v1 + s) ^ u32(u32(v1 << 5) + k0)));
    v1 = u32(v1 + (u32(ushr(v0, 3) + k3) ^ u32(v0 + s) ^ u32(u32(v0 << 5) + k2)));
    s = u32(s + TEA_DELTA);
  }
  return [v0, v1];
}

function teaDecryptBlock(block: Uint8Array, off: number, key: Uint8Array): [number, number] {
  let v0 = readBe32(block, off);
  let v1 = readBe32(block, off + 4);
  const k0 = readBe32(key, 0);
  const k1 = readBe32(key, 4);
  const k2 = readBe32(key, 8);
  const k3 = readBe32(key, 12);
  let s = u32(32 * TEA_DELTA);
  for (let i = 0; i < 32; i++) {
    v1 = u32(v1 - (u32(ushr(v0, 3) + k3) ^ u32(v0 + s) ^ u32(u32(v0 << 5) + k2)));
    v0 = u32(v0 - (u32(ushr(v1, 3) + k1) ^ u32(v1 + s) ^ u32(u32(v1 << 5) + k0)));
    s = u32(s - TEA_DELTA);
  }
  return [v0, v1];
}

export function teaCrypt(key: Uint8Array, data: Uint8Array, decrypt = false): Uint8Array {
  if (key.length !== 16) throw new Error('TEA key must be 16 bytes');
  let input: Uint8Array;
  if (!decrypt) {
    const padn = 8 - (data.length & 7);
    input = new Uint8Array(data.length + padn);
    input.set(data, 0);
    input.fill(padn, data.length);
  } else {
    if (data.length % 8 !== 0) throw new Error('TEA ciphertext not block aligned');
    input = data;
  }
  const out = new Uint8Array(input.length);
  let off = 0;
  while (off < input.length) {
    const v = decrypt ? teaDecryptBlock(input, off, key) : teaEncryptBlock(input, off, key);
    writeBe32(out, off, v[0]);
    writeBe32(out, off + 4, v[1]);
    off += 8;
  }
  if (decrypt) {
    const padn = out[out.length - 1];
    if (padn < 1 || padn > 8) throw new Error('bad TEA padding');
    return out.subarray(0, out.length - padn);
  }
  return out;
}

// -------------------------------------------------------- MagicChaCha20
const CHACHA_MAGIC = (() => {
  const bytes = asciiBytes('mAgic CHACha ROu');
  return [readLe32(bytes, 0), readLe32(bytes, 4), readLe32(bytes, 8), readLe32(bytes, 12)];
})();

const add4 = (a: number[], b: number[]): number[] => [
  u32(a[0] + b[0]),
  u32(a[1] + b[1]),
  u32(a[2] + b[2]),
  u32(a[3] + b[3]),
];

const rot4 = (v: number[], bits: number): number[] => [
  rotl32(v[0], bits),
  rotl32(v[1], bits),
  rotl32(v[2], bits),
  rotl32(v[3], bits),
];

const shuffle = (v: number[], perm: number[]): number[] => [
  v[perm[0]],
  v[perm[1]],
  v[perm[2]],
  v[perm[3]],
];

function copyInto(from: number[], to: number[]): void {
  for (let i = 0; i < 4; i++) to[i] = from[i];
}

function chachaBlock(key32: Uint8Array, nonce12: Uint8Array, counter: number): Uint8Array {
  const c = [...CHACHA_MAGIC];
  const k0 = [readLe32(key32, 0), readLe32(key32, 4), readLe32(key32, 8), readLe32(key32, 12)];
  const k1 = [
    readLe32(key32, 16),
    readLe32(key32, 20),
    readLe32(key32, 24),
    readLe32(key32, 28),
  ];
  const n = [u32(counter), readLe32(nonce12, 0), readLe32(nonce12, 4), readLe32(nonce12, 8)];
  const c0 = [...c];
  const k00 = [...k0];
  const k10 = [...k1];
  const n0 = [...n];

  for (let round = 0; round < 10; round++) {
    for (let i = 0; i < 4; i++) c[i] = u32(c[i] + k0[i]);
    for (let i = 0; i < 4; i++) n[i] = rotl32(n[i] ^ c[i], 15);
    for (let i = 0; i < 4; i++) k1[i] = u32(k1[i] + n[i]);
    for (let i = 0; i < 4; i++) k0[i] = rotl32(k0[i] ^ k1[i], 11);
    for (let i = 0; i < 4; i++) c[i] = u32(c[i] + k0[i]);
    for (let i = 0; i < 4; i++) n[i] = rotl32(n[i] ^ c[i], 9);
    for (let i = 0; i < 4; i++) k1[i] = u32(k1[i] + n[i]);
    for (let i = 0; i < 4; i++) k0[i] = k0[i] ^ k1[i];
    copyInto(rot4(shuffle(k0, [3, 0, 1, 2]), 6), k0);
    copyInto(shuffle(c, [2, 3, 0, 1]), c);
    for (let i = 0; i < 4; i++) c[i] = u32(c[i] + k0[i]);
    copyInto(shuffle(n, [1, 2, 3, 0]), n);
    for (let i = 0; i < 4; i++) n[i] = rotl32(n[i] ^ c[i], 15);
    const k1n = add4(k1, n);
    for (let i = 0; i < 4; i++) k0[i] = rotl32(k0[i] ^ k1n[i], 11);
    for (let i = 0; i < 4; i++) c[i] = u32(c[i] + k0[i]);
    for (let i = 0; i < 4; i++) n[i] = n[i] ^ c[i];
    copyInto(rot4(shuffle(n, [3, 0, 1, 2]), 9), n);
    const k1p = shuffle(n, [1, 2, 3, 0]);
    for (let i = 0; i < 4; i++) k1[i] = u32(k1p[i] + k1n[i]);
    for (let i = 0; i < 4; i++) k0[i] = k0[i] ^ k1[i];
    copyInto(rot4(k0, 6), k0);
    copyInto(shuffle(c, [2, 3, 0, 1]), c);
    copyInto(shuffle(k0, [1, 2, 3, 0]), k0);
  }

  const words = new Array<number>(16).fill(0);
  for (let i = 0; i < 4; i++) words[i] = u32(c0[i] + c[i]);
  for (let i = 0; i < 4; i++) words[4 + i] = u32(k00[i] + k0[i]);
  for (let i = 0; i < 4; i++) words[8 + i] = u32(k10[i] + k1[i]);
  for (let i = 0; i < 4; i++) words[12 + i] = u32(n0[i] + n[i]);
  const out = new Uint8Array(64);
  for (let i = 0; i < 16; i++) {
    const w = words[i];
    out[i * 4] = w & 0xff;
    out[i * 4 + 1] = (w >>> 8) & 0xff;
    out[i * 4 + 2] = (w >>> 16) & 0xff;
    out[i * 4 + 3] = (w >>> 24) & 0xff;
  }
  return out;
}

export function chachaCrypt(key44: Uint8Array, data: Uint8Array, _decrypt = false): Uint8Array {
  if (key44.length !== 44) throw new Error('ChaCha20 key must be 44 bytes');
  const key = key44.subarray(0, 32);
  const nonce = key44.subarray(32, 44);
  const out = new Uint8Array(data.length);
  let off = 0;
  while (off < data.length) {
    const block = chachaBlock(key, nonce, Math.floor(off / 64) + 1);
    const n = Math.min(data.length - off, 64);
    for (let i = 0; i < n; i++) out[off + i] = data[off + i] ^ block[i];
    off += 64;
  }
  return out;
}

// -------------------------------------------------------- MagicBlowfish
function bfInitP(): number[] {
  const p = new Array<number>(18).fill(0);
  for (let i = 0; i < 18; i++) p[i] = readLe32(blowfishInitBytes, i * 4);
  return p;
}

function bfInitS(): number[][] {
  return Array.from({ length: 4 }, (_, box) => {
    const s = new Array<number>(256).fill(0);
    const base = 72 + box * 1024;
    for (let i = 0; i < 256; i++) s[i] = readLe32(blowfishInitBytes, base + i * 4);
    return s;
  });
}

function bfFullEncrypt(lIn: number, rIn: number, p: number[], s: number[][]): [number, number] {
  let l = u32(lIn);
  let r = u32(rIn);
  for (let i = 0; i < 16; i++) {
    const x = (l ^ p[i]) >>> 0;
    let y = u32(u32(s[0][ushr(x, 24)] + s[1][ushr(x, 16) & 0xff]) ^ s[2][ushr(x, 8) & 0xff]);
    y = u32(y + s[3][x & 0xff]);
    l = (y ^ r) >>> 0;
    r = x;
  }
  return [(r ^ p[17]) >>> 0, (l ^ p[16]) >>> 0];
}

function bfKeySchedule(key: Uint8Array): [number[], number[][]] {
  const p = bfInitP();
  const s = bfInitS();
  let ki = 0;
  for (let i = 0; i < 18; i++) {
    let w = 0;
    for (let j = 0; j < 4; j++) {
      w = ((w << 8) | key[ki]) & MASK32;
      ki = (ki + 1) % key.length;
    }
    p[i] = (p[i] ^ w) >>> 0;
  }
  let l = 0;
  let r = 0;
  let i = 0;
  while (i < 18) {
    const v = bfFullEncrypt(l, r, p, s);
    l = v[0];
    r = v[1];
    p[i] = l;
    p[i + 1] = r;
    i += 2;
  }
  for (let box = 0; box < 4; box++) {
    i = 0;
    while (i < 256) {
      const v = bfFullEncrypt(l, r, p, s);
      l = v[0];
      r = v[1];
      s[box][i] = l;
      s[box][i + 1] = r;
      i += 2;
    }
  }
  return [p, s];
}

export function blowfishCrypt(key: Uint8Array, data: Uint8Array, decrypt = false): Uint8Array {
  if (key.length !== 16) throw new Error('Blowfish key must be 16 bytes');
  const [p, s] = bfKeySchedule(key);
  let input: Uint8Array;
  if (!decrypt) {
    const padn = 8 - (data.length & 7);
    input = new Uint8Array(data.length + padn);
    input.set(data, 0);
    input.fill(padn, data.length);
  } else {
    if (data.length % 8 !== 0) throw new Error('Blowfish ciphertext not block aligned');
    input = data;
  }
  const out = new Uint8Array(input.length);
  let off = 0;
  while (off < input.length) {
    let l = readBe32(input, off);
    let r = readBe32(input, off + 4);
    if (decrypt) {
      for (let i = 17; i >= 2; i--) {
        const x = (l ^ p[i]) >>> 0;
        let y = u32(u32(s[0][ushr(x, 24)] + s[1][ushr(x, 16) & 0xff]) ^ s[2][ushr(x, 8) & 0xff]);
        y = u32(y + s[3][x & 0xff]);
        l = (y ^ r) >>> 0;
        r = x;
      }
      l = (l ^ p[1]) >>> 0;
      r = (r ^ p[0]) >>> 0;
      writeBe32(out, off, r);
      writeBe32(out, off + 4, l);
    } else {
      const v = bfFullEncrypt(l, r, p, s);
      writeBe32(out, off, v[0]);
      writeBe32(out, off + 4, v[1]);
    }
    off += 8;
  }
  if (decrypt) {
    const padn = out[out.length - 1];
    if (padn < 1 || padn > 8) throw new Error('bad Blowfish padding');
    return out.subarray(0, out.length - padn);
  }
  return out;
}
