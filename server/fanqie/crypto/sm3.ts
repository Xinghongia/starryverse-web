const SM3_IV = [
  0x7380166f, 0x4914b2b9, 0x172442d7, 0xda8a0600,
  0xa96f30bc, 0x163138aa, 0xe38dee4d, 0xb0fb0e4e,
] as const;

function rotl(value: number, bits: number): number {
  const shift = bits % 32;
  if (shift === 0) return value >>> 0;
  return ((value << shift) | (value >>> (32 - shift))) >>> 0;
}

function add(...values: number[]): number {
  let sum = 0;
  for (const value of values) sum = (sum + (value >>> 0)) >>> 0;
  return sum;
}

function tj(index: number): number {
  return index < 16 ? 0x79cc4519 : 0x7a879d8a;
}

function ff(x: number, y: number, z: number, index: number): number {
  return index < 16 ? (x ^ y ^ z) >>> 0 : ((x & y) | (x & z) | (y & z)) >>> 0;
}

function gg(x: number, y: number, z: number, index: number): number {
  return index < 16 ? (x ^ y ^ z) >>> 0 : ((x & y) | (~x & z)) >>> 0;
}

function p0(x: number): number {
  return (x ^ rotl(x, 9) ^ rotl(x, 17)) >>> 0;
}

function p1(x: number): number {
  return (x ^ rotl(x, 15) ^ rotl(x, 23)) >>> 0;
}

function compress(v: readonly number[], block: Buffer): number[] {
  const w = new Array<number>(68).fill(0);
  for (let i = 0; i < 16; i += 1) {
    w[i] = block.readUInt32BE(i * 4);
  }
  for (let j = 16; j < 68; j += 1) {
    w[j] =
      p1((w[j - 16] ^ w[j - 9] ^ rotl(w[j - 3], 15)) >>> 0) ^
      rotl(w[j - 13], 7) ^
      w[j - 6];
    w[j] >>>= 0;
  }
  const w1 = new Array<number>(64).fill(0);
  for (let j = 0; j < 64; j += 1) w1[j] = (w[j] ^ w[j + 4]) >>> 0;

  let [a, b, c, d] = [v[0]!, v[1]!, v[2]!, v[3]!];
  let [e, f, g, h] = [v[4]!, v[5]!, v[6]!, v[7]!];

  for (let j = 0; j < 64; j += 1) {
    const ss1 = rotl(add(rotl(a, 12), e, rotl(tj(j), j)), 7);
    const ss2 = (ss1 ^ rotl(a, 12)) >>> 0;
    const tt1 = add(ff(a, b, c, j), d, ss2, w1[j]!);
    const tt2 = add(gg(e, f, g, j), h, ss1, w[j]!);
    d = c;
    c = rotl(b, 9);
    b = a;
    a = tt1;
    h = g;
    g = rotl(f, 19);
    f = e;
    e = p0(tt2);
  }

  return [
    (a ^ v[0]!) >>> 0,
    (b ^ v[1]!) >>> 0,
    (c ^ v[2]!) >>> 0,
    (d ^ v[3]!) >>> 0,
    (e ^ v[4]!) >>> 0,
    (f ^ v[5]!) >>> 0,
    (g ^ v[6]!) >>> 0,
    (h ^ v[7]!) >>> 0,
  ];
}

export function sm3Hash(message: Uint8Array): Buffer {
  const input = Buffer.from(message);
  const padded = Buffer.alloc(
    Math.ceil((input.length + 9) / 64) * 64,
  );
  input.copy(padded, 0);
  padded[input.length] = 0x80;
  const bitLength = BigInt(input.length) * 8n;
  padded.writeBigUInt64BE(bitLength, padded.length - 8);

  let state: number[] = [...SM3_IV];
  for (let offset = 0; offset < padded.length; offset += 64) {
    state = compress(state, padded.subarray(offset, offset + 64));
  }

  const out = Buffer.alloc(32);
  for (let i = 0; i < 8; i += 1) {
    out.writeUInt32BE(state[i]!, i * 4);
  }
  return out;
}

export function sm3Hex(message: Uint8Array): string {
  return sm3Hash(message).toString('hex');
}
