/**
 * 番茄音频流的 CENC 内容密钥推导。
 *
 * `encrypt_info.spade_a` 不是直接的密钥，而是一段经过替换/异或混淆的
 * base64；算法来自 fqapp 的 Rust 实现（`derive_spade_content_key`），
 * 属于魔改协议，不能用标准库替代。输出是 16 字节 AES 密钥。
 */

function bitCount(value: number): number {
  let count = 0;
  let n = value >>> 0;
  while (n) {
    count += n & 1;
    n >>>= 1;
  }
  return count;
}

export function deriveSpadeContentKey(value: string): Buffer | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  let raw: Buffer;
  try {
    raw = Buffer.from(trimmed, 'base64');
  } catch {
    return null;
  }
  if (raw.length < 3) return null;
  const outLen = raw.length - (raw[0]! ^ raw[1]! ^ raw[2]!) + 0x2f;
  if (outLen < 33 || outLen + 1 > raw.length) return null;
  const buf = Buffer.from(raw.subarray(1, 1 + outLen));
  const src = Buffer.from(buf);
  let prevA = 0x55;
  let prevB = 0xf6;
  for (let i = 0; i < src.length; i += 1) {
    const cur = src[i]!;
    let keep: number;
    if (i & 1) {
      keep = cur;
    } else {
      keep = prevA;
      prevA = prevB;
      prevB = cur;
    }
    buf[i] = ((prevA ^ cur) - bitCount(i) - 0x15) & 0xff;
    prevA = keep;
  }
  const keyHex = buf.subarray(1, 33).toString('latin1');
  if (!/^[0-9a-f]{32}$/.test(keyHex)) return null;
  return Buffer.from(keyHex, 'hex');
}
