/**
 * 用服务端下发的 X.509/SPKI PEM 公钥做 RSA/ECB/PKCS1Padding 加密，
 * 输出 Base64。与旧 Kotlin 版 `rsaEncrypt` 行为一致。
 *
 * 只用于登录/注册/改密时的密码字段；密码不会写入本地。
 * 纯 BigInt 实现，浏览器与 Node 通用，不依赖 node-forge。
 */
import { stdBase64Decode, stdBase64Encode, utf8Bytes } from './int-utils';

interface RsaPublicKey {
  n: bigint;
  e: bigint;
}

class DerReader {
  private off = 0;
  private readonly data: Uint8Array;
  constructor(data: Uint8Array) {
    this.data = data;
  }

  readTlv(): { tag: number; value: Uint8Array } {
    const tag = this.data[this.off++];
    let len = this.data[this.off++];
    if (len & 0x80) {
      const n = len & 0x7f;
      len = 0;
      for (let i = 0; i < n; i++) len = (len << 8) | this.data[this.off++];
    }
    const value = this.data.subarray(this.off, this.off + len);
    this.off += len;
    return { tag, value };
  }

  readSequence(): DerReader {
    const { tag, value } = this.readTlv();
    if (tag !== 0x30) throw new Error('公钥不是 ASN.1 SEQUENCE');
    return new DerReader(value);
  }

  readInteger(): bigint {
    const { tag, value } = this.readTlv();
    if (tag !== 0x02) throw new Error('公钥参数不是 ASN.1 INTEGER');
    let hex = '';
    for (const b of value) hex += b.toString(16).padStart(2, '0');
    return BigInt(`0x${hex || '0'}`);
  }

  readBitString(): Uint8Array {
    const { tag, value } = this.readTlv();
    if (tag !== 0x03) throw new Error('公钥缺少 BIT STRING');
    if (value.length === 0 || value[0] !== 0) throw new Error('不支持的 BIT STRING');
    return value.subarray(1);
  }
}

function parsePublicKey(pem: string): RsaPublicKey {
  const body = pem
    .replaceAll('-----BEGIN PUBLIC KEY-----', '')
    .replaceAll('-----END PUBLIC KEY-----', '')
    .replace(/\s/g, '');
  if (!body) throw new Error('公钥为空');
  const der = stdBase64Decode(body);
  const top = new DerReader(der).readSequence();
  top.readSequence(); // AlgorithmIdentifier
  const rsaDer = top.readBitString();
  const rsaSeq = new DerReader(rsaDer).readSequence();
  const n = rsaSeq.readInteger();
  const e = rsaSeq.readInteger();
  if (n <= 0n || e <= 0n) throw new Error('公钥参数缺失');
  return { n, e };
}

function modPow(base: bigint, exp: bigint, mod: bigint): bigint {
  let result = 1n;
  let b = base % mod;
  let e = exp;
  while (e > 0n) {
    if (e & 1n) result = (result * b) % mod;
    b = (b * b) % mod;
    e >>= 1n;
  }
  return result;
}

function bigintToBytes(value: bigint, length: number): Uint8Array {
  const out = new Uint8Array(length);
  let v = value;
  for (let i = length - 1; i >= 0; i--) {
    out[i] = Number(v & 0xffn);
    v >>= 8n;
  }
  if (v !== 0n) throw new Error('RSA 结果超出模长');
  return out;
}

function bytesToBigint(bytes: Uint8Array): bigint {
  let v = 0n;
  for (const b of bytes) v = (v << 8n) | BigInt(b);
  return v;
}

export function rsaPkcs1Encrypt(publicKeyPem: string, plaintext: string): string {
  const { n, e } = parsePublicKey(publicKeyPem);
  const k = Math.ceil(n.toString(16).length / 2);
  const message = utf8Bytes(plaintext);
  if (message.length > k - 11) throw new Error('明文过长，超出 RSA PKCS#1 限制');

  const psLength = k - 3 - message.length;
  const em = new Uint8Array(k);
  em[0] = 0x00;
  em[1] = 0x02;
  const ps = new Uint8Array(psLength);
  for (let i = 0; i < psLength; i++) {
    let b = 0;
    while (b === 0) {
      const r = new Uint8Array(1);
      crypto.getRandomValues(r);
      b = r[0];
    }
    ps[i] = b;
  }
  em.set(ps, 2);
  em[2 + psLength] = 0x00;
  em.set(message, 3 + psLength);

  const c = modPow(bytesToBigint(em), e, n);
  return stdBase64Encode(bigintToBytes(c, k));
}
