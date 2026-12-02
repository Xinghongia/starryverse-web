/**
 * MP4 CENC（cenc-aes-ctr）解密。
 *
 * 番茄听书返回的 m4a/mp4 是标准 CENC 加密：`stbl/senc` 里每个样本带 8 或
 * 16 字节 IV，样本数据用 AES-CTR 加密；`enca` 样本描述要换回 `mp4a`，
 * `sinf` 盒要抹成 `free`，否则解码器会继续按加密轨处理。
 *
 * 这里移植自 fqapp 的 Rust 实现（`build_cenc_index` / `apply_cenc_index`），
 * 只做整文件解密：听书单章通常 3–12MB，服务端下载后一次性解密再落盘缓存，
 * 比按 Range 维护随机访问索引简单，也足够快。
 */

import crypto from 'node:crypto';

interface Mp4Box {
  off: number;
  size: number;
  header: number;
  type: string;
}

interface StscEntry {
  firstChunk: number;
  samplesPerChunk: number;
}

interface SampleRange {
  off: number;
  size: number;
}

interface SubsampleRange {
  clear: number;
  encrypted: number;
}

interface SencEntry {
  iv: Buffer;
  subsamples: SubsampleRange[];
}

export interface CencPatch {
  off: number;
  bytes: Buffer;
}

export interface CencRange {
  off: number;
  size: number;
  counter0: Buffer;
  base: number;
}

export interface CencIndex {
  patches: CencPatch[];
  ranges: CencRange[];
}

const MAX_STSZ_SAMPLES = 10_000_000;

function u16be(data: Buffer, off: number): number {
  return off + 2 > data.length ? 0 : data.readUInt16BE(off);
}

function u32be(data: Buffer, off: number): number {
  return off + 4 > data.length ? 0 : data.readUInt32BE(off);
}

function u64be(data: Buffer, off: number): number {
  if (off + 8 > data.length) return 0;
  const value = data.readBigUInt64BE(off);
  return value > BigInt(Number.MAX_SAFE_INTEGER) ? 0 : Number(value);
}

function iterBoxes(data: Buffer, start: number, rawEnd: number): Mp4Box[] {
  const end = Math.min(rawEnd, data.length);
  const boxes: Mp4Box[] = [];
  let off = start;
  while (off + 8 <= end) {
    let size = u32be(data, off);
    const type = data.toString('latin1', off + 4, off + 8);
    let header = 8;
    if (size === 1) {
      if (off + 16 > end) break;
      const size64 = u64be(data, off + 8);
      if (!size64) break;
      size = size64;
      header = 16;
    } else if (size === 0) {
      size = end - off;
    }
    if (size < header || off + size > end) break;
    boxes.push({ off, size, header, type });
    off += size;
  }
  return boxes;
}

function boxChildrenStart(type: string, off: number, header: number): number | null {
  switch (type) {
    case 'moov':
    case 'trak':
    case 'mdia':
    case 'minf':
    case 'stbl':
    case 'dinf':
    case 'edts':
    case 'udta':
      return off + header;
    case 'stsd':
      return off + header + 8;
    case 'encv':
    case 'avc1':
    case 'hvc1':
    case 'hev1':
      return off + header + 78;
    case 'enca':
    case 'mp4a':
      return off + header + 28;
    default:
      return null;
  }
}

function walkBoxes(
  data: Buffer,
  childStart: number,
  childEnd: number,
  found: Map<string, Mp4Box[]>,
): void {
  for (const box of iterBoxes(data, childStart, childEnd)) {
    const list = found.get(box.type);
    if (list) list.push(box);
    else found.set(box.type, [box]);
    const nestedStart = boxChildrenStart(box.type, box.off, box.header);
    if (nestedStart !== null && nestedStart < box.off + box.size) {
      walkBoxes(data, nestedStart, box.off + box.size, found);
    }
  }
}

function mp4TrackBoxes(data: Buffer): Map<string, Mp4Box[]>[] {
  const tracks: Map<string, Mp4Box[]>[] = [];
  for (const box of iterBoxes(data, 0, data.length)) {
    if (box.type !== 'moov') continue;
    for (const child of iterBoxes(data, box.off + box.header, box.off + box.size)) {
      if (child.type !== 'trak') continue;
      const found = new Map<string, Mp4Box[]>();
      walkBoxes(data, child.off + child.header, child.off + child.size, found);
      tracks.push(found);
    }
  }
  return tracks;
}

function hasEncryptedEntry(boxes: Map<string, Mp4Box[]>): boolean {
  return Boolean(boxes.get('encv')?.length || boxes.get('enca')?.length);
}

function parseStsz(data: Buffer, box: Mp4Box): number[] {
  let p = box.off + 12;
  if (p + 8 > data.length) return [];
  const sampleSize = u32be(data, p);
  const sampleCount = u32be(data, p + 4);
  p += 8;
  const sizes: number[] = [];
  if (sampleSize !== 0) {
    if (sampleCount > MAX_STSZ_SAMPLES) return [];
    if (sampleCount * sampleSize > data.length) return [];
    for (let i = 0; i < sampleCount; i += 1) sizes.push(sampleSize);
    return sizes;
  }
  for (let i = 0; i < sampleCount && p + i * 4 + 4 <= data.length; i += 1) {
    sizes.push(u32be(data, p + i * 4));
  }
  return sizes;
}

function parseChunkOffsets(data: Buffer, box: Mp4Box): number[] {
  let p = box.off + 12;
  if (p + 4 > data.length) return [];
  const entryCount = u32be(data, p);
  p += 4;
  const offsets: number[] = [];
  if (box.type === 'co64') {
    for (let i = 0; i < entryCount && p + i * 8 + 8 <= data.length; i += 1) {
      offsets.push(u64be(data, p + i * 8));
    }
    return offsets;
  }
  for (let i = 0; i < entryCount && p + i * 4 + 4 <= data.length; i += 1) {
    offsets.push(u32be(data, p + i * 4));
  }
  return offsets;
}

function parseStsc(data: Buffer, box: Mp4Box): StscEntry[] {
  let p = box.off + 12;
  if (p + 4 > data.length) return [];
  const entryCount = u32be(data, p);
  p += 4;
  const entries: StscEntry[] = [];
  for (let i = 0; i < entryCount && p + i * 12 + 12 <= data.length; i += 1) {
    entries.push({
      firstChunk: u32be(data, p + i * 12),
      samplesPerChunk: u32be(data, p + i * 12 + 4),
    });
  }
  return entries;
}

function sampleOffsets(
  stsc: StscEntry[],
  chunkOffsets: number[],
  sampleSizes: number[],
): SampleRange[] {
  const offsets: SampleRange[] = [];
  let sampleIndex = 0;
  let stscIndex = 0;
  for (let chunkIndex = 0; chunkIndex < chunkOffsets.length; chunkIndex += 1) {
    const oneBasedChunk = chunkIndex + 1;
    while (
      stscIndex + 1 < stsc.length &&
      stsc[stscIndex + 1]!.firstChunk <= oneBasedChunk
    ) {
      stscIndex += 1;
    }
    if (stscIndex >= stsc.length) break;
    let off = chunkOffsets[chunkIndex]!;
    const perChunk = stsc[stscIndex]!.samplesPerChunk;
    for (let i = 0; i < perChunk; i += 1) {
      if (sampleIndex >= sampleSizes.length) return offsets;
      const size = sampleSizes[sampleIndex]!;
      offsets.push({ off, size });
      off += size;
      sampleIndex += 1;
    }
  }
  return offsets;
}

function trackIvSize(data: Buffer, boxes: Map<string, Mp4Box[]>): number {
  const list = boxes.get('tenc');
  if (!list) return 0;
  for (const box of list) {
    if (box.size >= 32 && box.off + 16 <= data.length) {
      return data[box.off + 15]!;
    }
  }
  return 0;
}

function parseSenc(data: Buffer, box: Mp4Box, ivSize: number): SencEntry[] {
  if (box.off + 16 > data.length) return [];
  const flags =
    (data[box.off + 9]! << 16) |
    (data[box.off + 10]! << 8) |
    data[box.off + 11]!;
  const sampleCount = u32be(data, box.off + 12);
  let p = box.off + 16;
  const end = Math.min(box.off + box.size, data.length);
  const entries: SencEntry[] = [];
  for (let i = 0; i < sampleCount; i += 1) {
    if (p + ivSize > end) break;
    const iv = Buffer.from(data.subarray(p, p + ivSize));
    p += ivSize;
    const subsamples: SubsampleRange[] = [];
    if (flags & 0x02) {
      if (p + 2 > end) break;
      const subsampleCount = u16be(data, p);
      p += 2;
      for (let j = 0; j < subsampleCount; j += 1) {
        if (p + 6 > end) break;
        subsamples.push({
          clear: u16be(data, p),
          encrypted: u32be(data, p + 2),
        });
        p += 6;
      }
    }
    entries.push({ iv, subsamples });
  }
  return entries;
}

function sampleEntryFormat(data: Buffer, entry: Mp4Box): string | null {
  const childStart = boxChildrenStart(entry.type, entry.off, entry.header);
  if (childStart === null) return null;
  for (const child of iterBoxes(data, childStart, entry.off + entry.size)) {
    if (child.type !== 'sinf') continue;
    for (const grand of iterBoxes(data, child.off + child.header, child.off + child.size)) {
      if (grand.type !== 'frma' || grand.off + 12 > data.length) continue;
      const format = data.toString('latin1', grand.off + 8, grand.off + 12);
      if (/^[\x20-\x7e]{4}$/.test(format)) return format;
    }
  }
  return null;
}

function collectSampleEntryPatches(
  data: Buffer,
  boxes: Map<string, Mp4Box[]>,
  baseOff: number,
  out: CencPatch[],
): void {
  for (const [type, fallback] of [
    ['encv', 'hvc1'],
    ['enca', 'mp4a'],
  ] as const) {
    const list = boxes.get(type);
    if (!list) continue;
    for (const box of list) {
      if (box.off + 8 <= data.length) {
        const replacement = sampleEntryFormat(data, box) ?? fallback;
        out.push({
          off: baseOff + box.off + 4,
          bytes: Buffer.from(replacement, 'latin1'),
        });
      }
      const childStart = boxChildrenStart(type, box.off, box.header);
      if (childStart === null) continue;
      for (const child of iterBoxes(data, childStart, box.off + box.size)) {
        if (child.type !== 'sinf') continue;
        out.push({
          off: baseOff + child.off,
          bytes: Buffer.from([0, 0, 0, 8, 0x66, 0x72, 0x65, 0x65]),
        });
        const start = child.off + 8;
        const end = Math.min(child.off + child.size, data.length);
        if (start < end) {
          out.push({ off: baseOff + start, bytes: Buffer.alloc(end - start) });
        }
        break;
      }
    }
  }
}

export function buildCencIndex(
  data: Buffer,
  baseOff: number,
  fileLen: number,
): CencIndex | null {
  const index: CencIndex = { patches: [], ranges: [] };
  let anyEncryptedEntry = false;
  for (const boxes of mp4TrackBoxes(data)) {
    if (hasEncryptedEntry(boxes)) anyEncryptedEntry = true;
    collectSampleEntryPatches(data, boxes, baseOff, index.patches);
    const sencBoxes = boxes.get('senc');
    const stszBoxes = boxes.get('stsz');
    const stscBoxes = boxes.get('stsc');
    if (!sencBoxes?.length || !stszBoxes?.length || !stscBoxes?.length) continue;
    const chunkBox = boxes.get('stco')?.[0] ?? boxes.get('co64')?.[0];
    if (!chunkBox) continue;
    const sampleSizes = parseStsz(data, stszBoxes[0]!);
    const chunkOffsets = parseChunkOffsets(data, chunkBox);
    const stsc = parseStsc(data, stscBoxes[0]!);
    const samples = sampleOffsets(stsc, chunkOffsets, sampleSizes);
    let ivSize = trackIvSize(data, boxes);
    if (ivSize === 0) ivSize = 8;
    const senc = parseSenc(data, sencBoxes[0]!, ivSize);
    const count = Math.min(samples.length, senc.length);
    for (let i = 0; i < count; i += 1) {
      const sample = samples[i]!;
      const entry = senc[i]!;
      if (sample.size === 0) continue;
      const needsKeystream =
        entry.subsamples.length === 0 ||
        entry.subsamples.some((sub) => sub.encrypted > 0);
      if (needsKeystream && entry.iv.length !== 8 && entry.iv.length !== 16) {
        return null;
      }
      const counter0 = Buffer.alloc(16);
      entry.iv.copy(counter0, 0, 0, Math.min(entry.iv.length, 16));
      let base = 0;
      if (entry.subsamples.length) {
        let pos = sample.off;
        for (const sub of entry.subsamples) {
          pos += sub.clear;
          if (sub.encrypted > 0) {
            if (pos + sub.encrypted <= fileLen) {
              index.ranges.push({
                off: pos,
                size: sub.encrypted,
                counter0,
                base,
              });
              base += sub.encrypted;
            }
          }
          pos += sub.encrypted;
        }
      } else if (sample.off + sample.size <= fileLen) {
        index.ranges.push({
          off: sample.off,
          size: sample.size,
          counter0,
          base: 0,
        });
      }
    }
  }
  if (!anyEncryptedEntry) return null;
  index.patches.sort((a, b) => a.off - b.off);
  index.ranges.sort((a, b) => a.off - b.off);
  return index;
}

function ctrCounterPlus(counter0: Buffer, blocks: bigint): Buffer {
  let value = counter0.readBigUInt64BE(8) + blocks;
  let hi = counter0.readBigUInt64BE(0);
  if (value > 0xffffffffffffffffn) {
    value &= 0xffffffffffffffffn;
    hi = (hi + 1n) & 0xffffffffffffffffn;
  }
  const out = Buffer.alloc(16);
  out.writeBigUInt64BE(hi, 0);
  out.writeBigUInt64BE(value, 8);
  return out;
}

export function applyCencIndex(
  buf: Buffer,
  bufOff: number,
  index: CencIndex,
  contentKey: Buffer,
): void {
  if (contentKey.length !== 16 && contentKey.length !== 24 && contentKey.length !== 32) {
    throw new Error('invalid CENC content key length');
  }
  const bufStart = bufOff;
  const bufEnd = bufOff + buf.length;
  for (const patch of index.patches) {
    const patchEnd = patch.off + patch.bytes.length;
    const start = Math.max(patch.off, bufStart);
    const end = Math.min(patchEnd, bufEnd);
    if (start >= end) continue;
    patch.bytes.copy(
      buf,
      start - bufStart,
      start - patch.off,
      end - patch.off,
    );
  }
  for (const range of index.ranges) {
    const rangeEnd = range.off + range.size;
    const start = Math.max(range.off, bufStart);
    const end = Math.min(rangeEnd, bufEnd);
    if (start >= end) continue;
    const streamPos = BigInt(range.base + (start - range.off));
    const counter = ctrCounterPlus(range.counter0, streamPos / 16n);
    const skip = Number(streamPos % 16n);
    const cipher = crypto.createCipheriv('aes-128-ctr', contentKey, counter);
    const keystream = cipher.update(Buffer.alloc(skip + (end - start)));
    const dst = start - bufStart;
    for (let i = 0; i < end - start; i += 1) {
      buf[dst + i] ^= keystream[skip + i]!;
    }
  }
}

/**
 * 整文件解密。返回新 Buffer；没有加密轨时返回原数据。
 */
export function decryptCencMp4(data: Buffer, contentKey: Buffer): Buffer {
  const out = Buffer.from(data);
  const index = buildCencIndex(out, 0, out.length);
  if (!index) return out;
  applyCencIndex(out, 0, index, contentKey);
  return out;
}
