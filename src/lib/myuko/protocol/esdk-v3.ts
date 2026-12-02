/**
 * ESDK v3 外层封装，字节级对齐 `libmagic_cipher.so`。
 *
 * 线格式：
 *   [0] 版本 = 3
 *   [1] chunk 标记（明文 > 64 KiB 时为 1）
 *   [2..9] BE64 小时槽（秒 / 3600）
 *   [10] 层代码长度（层数 + 1）
 *   [11..] 混淆后的层代码：code[0] 明文，code[i] ^= mask[(i-1) & 31]
 *   u16 BE 密钥表长度，随后每层：u16 BE 密钥长度 + 密钥
 *   数据区
 *   32 字节 HMAC-SHA256(key, "payload-integrity" || 前面所有字节)
 */
import { hmac } from '@noble/hashes/hmac.js';
import { sha256 } from '@noble/hashes/sha2.js';
import {
  asciiBytes,
  be64,
  bytesEqual,
  concat,
  concatAll,
  hex,
  randomBytes,
  readBe16,
  readBe32,
  readBe64,
  utf8Bytes,
  writeBe32,
} from './int-utils';
import {
  b64Decode,
  b64Encode,
  blowfishCrypt,
  chachaCrypt,
  rc4Crypt,
  teaCrypt,
  xorCrypt,
  xorDecrypt,
} from './esdk-algo';

export const VERSION = 3;
export const CHUNK_THRESHOLD = 0x10000;

export interface EsdkAlg {
  id: number;
  wire: number;
  keyLen: number;
}

export const ALG_REGISTRY: EsdkAlg[] = [
  { id: 0x19, wire: 2, keyLen: 16 }, // MagicRC4
  { id: 0x3b, wire: 5, keyLen: 44 }, // MagicChaCha20
  { id: 0x75, wire: 6, keyLen: 16 }, // MagicBlowfish
  { id: 0x82, wire: 3, keyLen: 0 }, // MagicBase64
  { id: 0x9a, wire: 4, keyLen: 16 }, // MagicTEA
  { id: 0xe4, wire: 1, keyLen: 8 }, // MagicXOR
];

const ALG_IDS = ALG_REGISTRY.map((a) => a.id);
const ALG_BY_ID = new Map<number, EsdkAlg>(ALG_REGISTRY.map((a) => [a.id, a]));

const hmacSha256 = (key: Uint8Array, data: Uint8Array): Uint8Array =>
  hmac(sha256, key, data);

/** 复刻 native 在输出缓冲区与密钥缓冲区别名时的 HMAC 计算。 */
function chainHmac(d: Uint8Array, msg: Uint8Array): Uint8Array {
  const pad = new Uint8Array(64);
  pad.set(d.subarray(0, Math.min(d.length, 64)), 0);
  const innerInput = new Uint8Array(64 + msg.length);
  for (let i = 0; i < 64; i++) innerInput[i] = pad[i] ^ 0x36;
  innerInput.set(msg, 64);
  const inner = sha256(innerInput);

  const paddedInner = new Uint8Array(64);
  paddedInner.set(inner, 0);
  const outerInput = new Uint8Array(64 + inner.length);
  for (let i = 0; i < 64; i++) outerInput[i] = paddedInner[i] ^ 0x5c;
  outerInput.set(inner, 64);
  return sha256(outerInput);
}

export function deriveCode(key: Uint8Array, timeSeconds: number, mode = 0): Uint8Array {
  const slot = Math.floor(timeSeconds / 3600);
  let d = hmacSha256(key, be64(slot));
  let count: number;
  if (mode < 1) {
    count = (d[1] % 3) + 2;
  } else if (mode < 3) {
    count = 2;
  } else {
    count = Math.min(mode, 8);
  }
  const out = new Uint8Array(count + 1);
  out[0] = count;
  for (let i = 0; i < count; i++) {
    out[i + 1] = ALG_IDS[d[0] % ALG_IDS.length];
    d = chainHmac(d, Uint8Array.of(i));
  }
  return out;
}

export const wireMask = (key: Uint8Array, slot: number): Uint8Array =>
  hmacSha256(key, concat(be64(slot), asciiBytes('wire-code-mask')));

export function obfuscateCodes(codeBuf: Uint8Array, mask: Uint8Array): Uint8Array {
  const out = new Uint8Array(codeBuf);
  for (let i = 1; i < out.length; i++) out[i] = out[i] ^ mask[(i - 1) & 31];
  return out;
}

export const deobfuscateCodes = obfuscateCodes;

function encLayer(wire: number, key: Uint8Array, data: Uint8Array): Uint8Array {
  switch (wire) {
    case 1:
      return xorCrypt(key, data);
    case 2:
      return rc4Crypt(key, data);
    case 3:
      return b64Encode(data);
    case 4:
      return teaCrypt(key, data);
    case 5:
      return chachaCrypt(key, data);
    case 6:
      return blowfishCrypt(key, data);
    default:
      throw new Error(`unknown wire ${wire}`);
  }
}

function decLayer(wire: number, key: Uint8Array, data: Uint8Array): Uint8Array {
  switch (wire) {
    case 1:
      return xorDecrypt(key, data);
    case 2:
      return rc4Crypt(key, data);
    case 3:
      return b64Decode(data);
    case 4:
      return teaCrypt(key, data, true);
    case 5:
      return chachaCrypt(key, data, true);
    case 6:
      return blowfishCrypt(key, data, true);
    default:
      throw new Error(`unknown wire ${wire}`);
  }
}

interface Layer {
  wire: number;
  key: Uint8Array;
}

function applyEnc(layers: Layer[], data: Uint8Array): Uint8Array {
  let d = data;
  for (const layer of layers) d = encLayer(layer.wire, layer.key, d);
  return d;
}

function applyDec(codeBuf: Uint8Array, keys: Uint8Array[], data: Uint8Array): Uint8Array {
  let d = data;
  for (let i = codeBuf.length - 2; i >= 0; i--) {
    const alg = ALG_BY_ID.get(codeBuf[i + 1]);
    if (!alg) throw new Error(`unknown alg id ${codeBuf[i + 1]}`);
    d = decLayer(alg.wire, keys[i], d);
  }
  return d;
}

export function encrypt(
  key: Uint8Array,
  plaintext: Uint8Array,
  timeSeconds: number,
  mode = 0,
): Uint8Array {
  const slot = Math.floor(timeSeconds / 3600);
  const codeBuf = deriveCode(key, timeSeconds, mode);
  const layers: Layer[] = [];
  for (let i = 1; i < codeBuf.length; i++) {
    const alg = ALG_BY_ID.get(codeBuf[i]);
    if (!alg) throw new Error(`unknown alg id ${codeBuf[i]}`);
    layers.push({ wire: alg.wire, key: randomBytes(alg.keyLen) });
  }

  const chunked = plaintext.length > CHUNK_THRESHOLD;
  let data: Uint8Array;
  if (chunked) {
    const chunks = Math.ceil(plaintext.length / CHUNK_THRESHOLD);
    const parts: Uint8Array[] = [
      Uint8Array.of(0x45, 0x43, 0x53, 0x4d, 0x00, 0x01, 0x00, 0x00),
      be32(chunks),
    ];
    let off = 0;
    for (let i = 0; i < chunks; i++) {
      const end = Math.min(off + CHUNK_THRESHOLD, plaintext.length);
      const enc = applyEnc(layers, plaintext.subarray(off, end));
      parts.push(be32(enc.length), enc);
      off = end;
    }
    data = concatAll(...parts);
  } else {
    data = applyEnc(layers, plaintext);
  }

  const keyParts: Uint8Array[] = [];
  for (const layer of layers) {
    keyParts.push(Uint8Array.of((layer.key.length >>> 8) & 0xff, layer.key.length & 0xff));
    keyParts.push(layer.key);
  }
  const ks = concatAll(...keyParts);

  const mask = wireMask(key, slot);
  const obf = obfuscateCodes(codeBuf, mask);

  const body = concatAll(
    Uint8Array.of(VERSION, chunked ? 1 : 0),
    be64(slot),
    Uint8Array.of(obf.length),
    obf,
    Uint8Array.of((ks.length >>> 8) & 0xff, ks.length & 0xff),
    ks,
    data,
  );

  return concat(body, hmacSha256(key, concat(asciiBytes('payload-integrity'), body)));
}

export function decrypt(key: Uint8Array, payload: Uint8Array): Uint8Array {
  if (payload.length < 3 + 8 + 1 + 1 + 2 + 32) throw new Error('payload too short');
  if (payload[0] !== VERSION) throw new Error(`unsupported version ${payload[0]}`);
  const flag = payload[1];
  if (flag !== 0 && flag !== 1) throw new Error(`unsupported chunk flag ${flag}`);

  const slot = readBe64(payload, 2);
  const body = payload.subarray(0, payload.length - 32);
  const expected = hmacSha256(key, concat(asciiBytes('payload-integrity'), body));
  const actual = payload.subarray(payload.length - 32);
  if (!bytesEqual(expected, actual)) throw new Error('HMAC integrity check failed');

  const codeLen = payload[10];
  const obf = payload.subarray(11, 11 + codeLen);
  const codeBuf = deobfuscateCodes(obf, wireMask(key, slot));
  const count = codeBuf[0];
  if (count + 1 !== codeLen) throw new Error('layer count mismatch');

  let off = 11 + codeLen;
  const keysLen = readBe16(payload, off);
  off += 2;
  const end = off + keysLen;
  if (end > payload.length - 32) throw new Error('key table truncated');
  const keys: Uint8Array[] = [];
  while (off < end) {
    const kl = readBe16(payload, off);
    off += 2;
    if (off + kl > end) throw new Error('key truncated');
    keys.push(payload.subarray(off, off + kl));
    off += kl;
  }
  if (keys.length !== count) throw new Error('key table mismatch');

  const data = payload.subarray(end, payload.length - 32);
  if (flag === 0) return applyDec(codeBuf, keys, data);

  if (data.length < 12) throw new Error('chunk header truncated');
  const magic = [0x45, 0x43, 0x53, 0x4d, 0x00, 0x01];
  for (let i = 0; i < 6; i++) {
    if (data[i] !== magic[i]) throw new Error('bad chunk magic');
  }
  const nChunks = readBe32(data, 8);
  let p = 12;
  const out: Uint8Array[] = [];
  for (let i = 0; i < nChunks; i++) {
    if (p + 4 > data.length) throw new Error('chunk table truncated');
    const clen = readBe32(data, p);
    p += 4;
    if (p + clen > data.length) throw new Error('chunk data truncated');
    out.push(applyDec(codeBuf, keys, data.subarray(p, p + clen)));
    p += clen;
  }
  if (p !== data.length) throw new Error('trailing bytes after chunks');
  return concatAll(...out);
}

/** deviceKey = UTF8(hex(HMAC-SHA256(UTF8(masterSecret), "device:" + id)))。 */
export function deriveDeviceKey(masterSecret: string, deviceId: string): Uint8Array {
  const mac = hmacSha256(utf8Bytes(masterSecret), utf8Bytes(`device:${deviceId}`));
  return asciiBytes(hex(mac));
}

function be32(v: number): Uint8Array {
  const out = new Uint8Array(4);
  writeBe32(out, 0, v);
  return out;
}
