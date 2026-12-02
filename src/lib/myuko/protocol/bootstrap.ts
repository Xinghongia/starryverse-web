/**
 * Bootstrap 配置下发与解密，对应官方客户端
 * `nativeBootstrapDeriveCandidateKeys` / `nativeBootstrapAssembleVersion`
 * 以及 JPEG 隐写解析。
 *
 * 服务器把 masterSecret / signSecret / 指纹参数放在 bootstrap.jpg 的 JPEG EOI 之后：
 *   89 50 43 47            magic "PCG"
 *   00 00 01 B0            载荷长度（大端）
 *   <16 字节 IV>
 *   <载荷长度字节的密文>   AES-256-CBC + PKCS5Padding
 *   <32 字节 HMAC-SHA256>  覆盖 IV + 密文
 */
import { cbc } from '@noble/ciphers/aes.js';
import { hmac } from '@noble/hashes/hmac.js';
import { sha256, sha512 } from '@noble/hashes/sha2.js';
import {
  asciiBytes,
  bytesEqual,
  concat,
  readBe32,
  unhex,
  utf8String,
} from './int-utils';

const PAYLOAD = unhex('3a881c742789416a997ade9f1b84679a60b97b4906521e31859a046e3fe1b4ab');
const MASK_A = unhex('21caab4890ce93bbb7a4231991fff4dd');
const MASK_B = unhex('b434ed91730345e330f13b6a3c670fbf');
const VERSION_PAYLOAD = unhex('9b538b49');
const VERSION_MASK = [0x9b, 0x53, 0x8b, 0x48];

export const SLOT_SECONDS = 2592000; // 30 天

export interface BootstrapPayload {
  iv: Uint8Array;
  ciphertext: Uint8Array;
  tag: Uint8Array;
}

/** `nativeBootstrapAssembleVersion(payloadV)`，当前官方配置为 1。 */
export function bootstrapVersion(): number {
  let v = 0;
  for (let i = 0; i < 4; i++) v = (v << 8) | (VERSION_PAYLOAD[i] ^ VERSION_MASK[i]);
  return v >>> 0;
}

/** 从 bootstrap.jpg 尾部取出 IV、密文和 HMAC。 */
export function parseBootstrap(jpeg: Uint8Array): BootstrapPayload {
  let eoi = -1;
  for (let i = jpeg.length - 2; i >= 0; i--) {
    if (jpeg[i] === 0xff && jpeg[i + 1] === 0xd9) {
      eoi = i;
      break;
    }
  }
  if (eoi < 0) throw new Error('不是有效的 JPEG 图片（未找到 EOI FF D9）');
  const tail = jpeg.subarray(eoi + 2);
  if (tail.length < 56) {
    throw new Error(`图片不含 Bootstrap 数据（尾部 ${tail.length} < 56）`);
  }
  if (tail[0] !== 0x89 || tail[1] !== 0x50 || tail[2] !== 0x43 || tail[3] !== 0x47) {
    throw new Error('无效的隐写标记（magic 不匹配）');
  }
  const len = readBe32(tail, 4);
  if (len <= 0 || tail.length < len + 56) {
    throw new Error(`载荷数据不完整（payloadLen=${len}，尾部 ${tail.length} < ${len + 56}）`);
  }
  return {
    iv: tail.subarray(8, 24),
    ciphertext: tail.subarray(24, 24 + len),
    tag: tail.subarray(24 + len, 56 + len),
  };
}

/** 三个候选密钥，顺序与 native 一致：slot、slot-1、slot+1。 */
export function deriveCandidates(epochSeconds: number, appId: string): Uint8Array[] {
  const keyMaterial = new Uint8Array(32);
  for (let i = 0; i < 32; i++) {
    keyMaterial[i] = PAYLOAD[i] ^ (i < 16 ? MASK_A[i] : MASK_B[i - 16]);
  }
  const slot = Math.floor(epochSeconds / SLOT_SECONDS);
  return [slot, slot - 1, slot + 1].map((s) =>
    hmac(sha512, keyMaterial, asciiBytes(`bootstrap:${appId}:${s}`)),
  );
}

/** 用第一个 HMAC 校验通过的候选解出配置 JSON。 */
export function decryptBootstrap(
  payload: BootstrapPayload,
  candidates: Uint8Array[],
): Uint8Array {
  for (const candidate of candidates) {
    if (candidate.length !== 64) {
      throw new Error(`candidate key 必须为 64 字节，实际 ${candidate.length}`);
    }
    const hmacKey = candidate.subarray(32, 64);
    const expected = hmac(sha256, hmacKey, concat(payload.iv, payload.ciphertext));
    if (!bytesEqual(expected, payload.tag)) continue;
    const aesKey = candidate.subarray(0, 32);
    return aesCbcDecrypt(aesKey, payload.iv, payload.ciphertext);
  }
  throw new Error(`HMAC 校验失败 — 全部 ${candidates.length} 个候选密钥都不匹配`);
}

/** 一步完成解析 + 解密，返回配置 JSON 文本。 */
export function decryptBootstrapConfig(
  jpeg: Uint8Array,
  epochSeconds: number,
  appId: string,
): string {
  return utf8String(decryptBootstrap(parseBootstrap(jpeg), deriveCandidates(epochSeconds, appId)));
}

function aesCbcDecrypt(key: Uint8Array, iv: Uint8Array, ciphertext: Uint8Array): Uint8Array {
  if (ciphertext.length % 16 !== 0) throw new Error('AES ciphertext not block aligned');
  const out = cbc(key, iv, { disablePadding: true }).decrypt(ciphertext);
  const padn = out[out.length - 1];
  if (padn < 1 || padn > 16) throw new Error('bad PKCS5 padding');
  for (let i = out.length - padn; i < out.length; i++) {
    if (out[i] !== padn) throw new Error('bad PKCS5 padding');
  }
  return out.subarray(0, out.length - padn);
}
