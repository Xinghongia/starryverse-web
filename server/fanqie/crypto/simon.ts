const U64 = (1n << 64n) - 1n;
const SIMON_Z = 0x3dc94c3a046d678bn;

function u64(value: bigint): bigint {
  return value & U64;
}

function rotl(value: bigint, bits: number): bigint {
  const shift = BigInt(bits % 64);
  return u64((value << shift) | (value >> (64n - shift)));
}

function rotr(value: bigint, bits: number): bigint {
  const shift = BigInt(bits % 64);
  return u64((value >> shift) | (value << (64n - shift)));
}

export function simonKeyExpansion(key: bigint[]): bigint[] {
  const expanded = new Array<bigint>(72).fill(0n);
  expanded[0] = key[0] ?? 0n;
  expanded[1] = key[1] ?? 0n;
  expanded[2] = key[2] ?? 0n;
  expanded[3] = key[3] ?? 0n;
  for (let i = 4; i < 72; i += 1) {
    let tmp = rotr(expanded[i - 1]!, 3);
    tmp ^= expanded[i - 3]!;
    tmp ^= rotr(tmp, 1);
    const notValue = u64(~expanded[i - 4]!);
    const bitValue = (SIMON_Z >> BigInt((i - 4) % 62)) & 1n;
    expanded[i] = u64(notValue ^ tmp ^ bitValue ^ 3n);
  }
  return expanded;
}

export function simonEncrypt(
  plaintext: [bigint, bigint],
  key: [bigint, bigint, bigint, bigint],
): [bigint, bigint] {
  const roundKeys = simonKeyExpansion(key);
  let left = plaintext[0];
  let right = plaintext[1];
  for (const roundKey of roundKeys) {
    const previousRight = right;
    const f = u64(rotl(right, 1) & rotl(right, 8));
    right = u64(left ^ f ^ rotl(right, 2) ^ roundKey);
    left = previousRight;
  }
  return [left, right];
}

export function simonDecrypt(
  ciphertext: [bigint, bigint],
  key: [bigint, bigint, bigint, bigint],
): [bigint, bigint] {
  const roundKeys = simonKeyExpansion(key);
  let left = ciphertext[0];
  let right = ciphertext[1];
  for (let i = 71; i >= 0; i -= 1) {
    const previousLeft = left;
    const f = u64(rotl(left, 1) & rotl(left, 8));
    left = u64(right ^ f ^ rotl(left, 2) ^ roundKeys[i]!);
    right = previousLeft;
  }
  return [left, right];
}
