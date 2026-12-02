import { md5, randomBytes } from '../crypto/bytes.js';

function u32(value: number): number {
  return value >>> 0;
}

export function generateXGorgon(param: string): string {
  const timestamp = Math.floor(Date.now() / 1000) >>> 0;
  const timeBytes = Buffer.alloc(4);
  timeBytes.writeUInt32BE(timestamp, 0);

  const md5Prefix = md5(Buffer.from(param, 'utf8')).subarray(0, 4);
  const data = Buffer.concat([
    md5Prefix,
    Buffer.from([0, 0, 0, 0, 0, 1, 7, 4]),
    timeBytes,
  ]);

  const table = Array.from({ length: 256 }, (_, index) => index);
  const random = randomBytes(2);
  const r1 = random[0]!;
  const r2 = random[1]!;
  const key = [74, 0, 22, r2, 71, 108, 0, r1];

  let j = 0;
  for (let i = 0; i < 256; i += 1) {
    j = u32(j + table[i]! + key[i & 7]!) & 255;
    table[i] = table[j]!;
  }

  const length = data.length;
  let k = 0;
  for (let i = 1; i <= length; i += 1) {
    const index = ((((i - 1) ^ 1) + ((i - 1) & 1)) << 1) & 255;
    const tableValue = table[index]!;
    const xorValue = u32(k ^ tableValue);
    k = u32(((k | tableValue) << 1) - xorValue);

    const index2 = k & 255;
    const tableValue2 = table[index2]!;
    table[index] = tableValue2;
    table[index2] = tableValue2;

    const encodedIndex = ((tableValue2 | tableValue2) + (tableValue2 & tableValue2)) & 255;
    data[i - 1] = data[i - 1]! ^ table[encodedIndex]!;
  }

  const W2 = 0xffff_ffaa;
  const W3 = 85;
  const W4 = 51;
  const lengthInverse = u32(~length);

  for (let i = 1; i <= length; i += 1) {
    let value = data[i - 1]!;
    value = ((value >> 4) & 15) | ((value & 15) << 4);
    data[i - 1] = value & 255;

    if (i === length) {
      data[i - 1] = value ^ data[0]!;
    } else {
      const next = data[i]!;
      data[i - 1] = (value | next) - (value & next);
    }

    value = data[i - 1]!;
    const t1 = u32(W2 & (value << 1));
    const t2 = u32(W3 & (value >> 1));
    value = u32(t1 | t2);

    const t3 = u32(value << 2);
    const t4 = u32(W4 & (value >> 2));
    let mixed = u32((t3 & 0xffff_ffcf) | t4);

    const high = (mixed >> 4) & 15;
    const low = mixed & 268_435_455;
    mixed = u32((low << 4) | high);

    value = u32(mixed ^ lengthInverse);
    data[i - 1] = value & 255;
  }

  return Buffer.concat([
    Buffer.from([0x84, 0x04, r1, r2, 0, 0]),
    data,
  ]).toString('hex');
}
