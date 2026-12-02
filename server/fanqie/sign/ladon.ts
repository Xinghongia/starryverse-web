import { bytesToBase64, md5Hex, utf8 } from '../crypto/bytes.js';

const U64 = (1n << 64n) - 1n;

function u64(value: bigint): bigint {
  return value & U64;
}

function rotr(value: bigint, bits: number): bigint {
  const shift = BigInt(bits);
  return u64((value >> shift) | (value << (64n - shift)));
}

function rotl(value: bigint, bits: number): bigint {
  const shift = BigInt(bits);
  return u64((value << shift) | (value >> (64n - shift)));
}

function loadU64(data: Uint8Array, offset: number): bigint {
  let value = 0n;
  for (let i = 0; i < 8; i += 1) {
    value |= BigInt(data[offset + i] ?? 0) << BigInt(i * 8);
  }
  return value;
}

function storeU64(data: Buffer, offset: number, value: bigint): void {
  for (let i = 0; i < 8; i += 1) {
    data[offset + i] = Number((value >> BigInt(i * 8)) & 0xffn);
  }
}

export function ladonExpandHashTable(md5HexValue: string): Buffer {
  const table = Buffer.alloc(288);
  Buffer.from(md5HexValue, 'ascii').copy(table, 0, 0, 32);

  const temporary = [
    loadU64(table, 0),
    loadU64(table, 8),
    loadU64(table, 16),
    loadU64(table, 24),
  ];
  let buffer0 = temporary[0]!;
  let buffer8 = temporary[1]!;
  temporary.splice(0, 2);

  for (let i = 0; i < 34; i += 1) {
    const previous0 = buffer0;
    let next = buffer8;
    next = rotr(next, 8);
    next = u64(next + previous0);
    next ^= BigInt(i);
    temporary.push(next);
    next ^= rotl(previous0, 3);
    storeU64(table, (i + 1) * 8, next);
    buffer0 = next;
    buffer8 = temporary[0]!;
    temporary.shift();
  }
  return table;
}

export function ladonEncryptBlock(table: Buffer, block: Uint8Array): Buffer {
  let data0 = loadU64(block, 0);
  let data1 = loadU64(block, 8);
  for (let i = 0; i < 34; i += 1) {
    const hash = loadU64(table, i * 8);
    const rotated = rotr(data1, 8);
    const sum = u64(data0 + rotated);
    data1 = hash ^ sum;
    data0 = data1 ^ rotl(data0, 3);
  }
  const out = Buffer.alloc(16);
  storeU64(out, 0, data0);
  storeU64(out, 8, data1);
  return out;
}

export function ladonEncryptRaw(md5HexValue: string, data: Uint8Array): Buffer {
  const table = ladonExpandHashTable(md5HexValue);
  const input = Buffer.from(data);
  const newSize = input.length + (16 - (input.length % 16));
  const padded = Buffer.alloc(newSize, newSize - input.length);
  input.copy(padded, 0);

  const output = Buffer.alloc(newSize);
  for (let offset = 0; offset < newSize; offset += 16) {
    ladonEncryptBlock(table, padded.subarray(offset, offset + 16)).copy(
      output,
      offset,
    );
  }
  return output;
}

export function ladonEncrypt(
  khronos: number,
  licenseId: number,
  aid: number,
  randomBytes: Uint8Array,
): string {
  const data = `${khronos}-${licenseId}-${aid}`;
  const keygen = Buffer.concat([Buffer.from(randomBytes), utf8(String(aid))]);
  const md5 = md5Hex(keygen);
  const encrypted = ladonEncryptRaw(md5, utf8(data));
  return bytesToBase64(
    Buffer.concat([Buffer.from(randomBytes), encrypted]),
  );
}
