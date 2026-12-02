import {
  aesCbcEncrypt,
  bytesToBase64,
  hexToBytes,
  pkcs7Pad,
  queryParam,
  randomInt32,
  utf8,
} from '../crypto/bytes.js';
import { ProtoBuf } from '../crypto/protobuf.js';
import { simonEncrypt } from '../crypto/simon.js';
import { sm3Hash } from '../crypto/sm3.js';

const SIGN_KEY = hexToBytes(
  'fc78e0a9657a0c748ce51559903ccf03510e51d3cff232d71343e88a321c5304',
);
const AES_KEY = hexToBytes('d31e3718288a1027baab59f146a09a9c');
const AES_IV = hexToBytes('ea180a0336ed352fcd24e4d50018ae54');

const ARGUS_551_PREFIX = Buffer.from([0xf2, 0x81]);
const ARGUS_551_MAGIC8 = Buffer.from([
  0xf2, 0xf7, 0xfc, 0xff, 0xf2, 0xf7, 0xfc, 0xff,
]);
const ARGUS_551_TAIL9 = Buffer.from([
  0xea, 0xfb, 0x2c, 0xfe, 0x85, 0x68, 0x51, 0x91, 0x54,
]);

function sm3Prefix6(message: Uint8Array): Buffer {
  return sm3Hash(message).subarray(0, 6);
}

export function argusBodyHash(stubHex: string): Buffer {
  if (!stubHex) return sm3Prefix6(Buffer.alloc(16));
  return sm3Prefix6(hexToBytes(stubHex));
}

export function argusQueryHash(query: string): Buffer {
  if (!query) return sm3Prefix6(Buffer.alloc(16));
  return sm3Prefix6(utf8(query));
}

export function argusEncryptEncPb(data: Uint8Array, length: number): Buffer {
  const buffer = Buffer.alloc(length);
  const input = Buffer.from(data);
  input.copy(buffer, 0, 0, Math.min(input.length, length));
  const xorKey = input.subarray(0, 8);
  for (let i = 8; i < length; i += 1) {
    const source = i < input.length ? input[i]! : 0;
    buffer[i] = source ^ xorKey[i % 8]!;
  }
  return buffer.reverse();
}

function simonKeyList(): [bigint, bigint, bigint, bigint] {
  return [
    SIGN_KEY.readBigUInt64LE(0),
    SIGN_KEY.readBigUInt64LE(8),
    SIGN_KEY.readBigUInt64LE(16),
    SIGN_KEY.readBigUInt64LE(24),
  ];
}

function simonEncryptPadded(protobuf: Buffer): Buffer {
  const key = simonKeyList();
  const output = Buffer.alloc(protobuf.length);
  for (let offset = 0; offset < protobuf.length; offset += 16) {
    const block = protobuf.subarray(offset, offset + 16);
    const encrypted = simonEncrypt(
      [block.readBigUInt64LE(0), block.readBigUInt64LE(8)],
      key,
    );
    output.writeBigUInt64LE(encrypted[0], offset);
    output.writeBigUInt64LE(encrypted[1], offset + 8);
  }
  return output;
}

function align(buffer: Buffer): Buffer {
  return pkcs7Pad(buffer, 16);
}

export function argusEncrypt(bean: ProtoBuf): string {
  const protobuf = align(bean.toBuffer());
  const encrypted = simonEncryptPadded(protobuf);
  const framed = Buffer.concat([
    argusEncryptEncPb(encrypted, protobuf.length + 8),
    Buffer.from('ao'),
  ]);
  const ciphertext = aesCbcEncrypt(align(framed), AES_KEY, AES_IV);
  return bytesToBase64(ciphertext);
}

export function argusEncrypt551(bean: ProtoBuf): string {
  const protobuf = align(bean.toBuffer());
  const encrypted = simonEncryptPadded(protobuf);
  const un = Buffer.concat([ARGUS_551_MAGIC8, encrypted, ARGUS_551_TAIL9]);
  const framed = Buffer.alloc(un.length);
  ARGUS_551_MAGIC8.copy(framed, 0);
  for (let i = 8; i < un.length; i += 1) {
    framed[i] = un[i]! ^ ARGUS_551_MAGIC8[i % 8]!;
  }
  const reversed = Buffer.concat([framed.reverse(), Buffer.from('ao')]);
  const ciphertext = aesCbcEncrypt(align(reversed), AES_KEY, AES_IV);
  return bytesToBase64(Buffer.concat([ARGUS_551_PREFIX, ciphertext]));
}

export interface ArgusParams {
  queryString: string;
  stubHex: string;
  timestamp: number;
  aid?: number;
  licenseId?: number;
  deviceId: string;
  installId?: string;
  randField?: number;
}

export function argusGetSign(params: ArgusParams): string {
  const aid = params.aid || 1967;
  const licenseId = params.licenseId || 1_611_921_764;
  const randField = params.randField || randomInt32();

  const bean = new ProtoBuf();
  bean.putVarint(1, 1_077_940_818);
  bean.putVarint(2, 2);
  bean.putVarint(3, randField);
  bean.putUtf8(4, String(aid));
  bean.putUtf8(5, params.deviceId);
  bean.putUtf8(6, String(licenseId));
  bean.putUtf8(7, queryParam(params.queryString, 'version_name'));
  bean.putUtf8(8, 'v04.04.05-ov-android');
  bean.putVarint(9, 134_744_640);
  bean.putBytes(10, Buffer.alloc(8));
  bean.putVarint(11, 0);
  bean.putVarint(12, BigInt(params.timestamp) << 1n);
  bean.putBytes(13, argusBodyHash(params.stubHex));
  bean.putBytes(14, argusQueryHash(params.queryString));

  const sub15 = new ProtoBuf();
  sub15.putVarint(1, 1);
  sub15.putVarint(2, 1);
  sub15.putVarint(3, 1);
  sub15.putVarint(7, 0xc792_eccc);
  bean.putProtobuf(15, sub15);

  bean.putUtf8(16, params.installId ?? '');
  bean.putUtf8(20, 'none');
  bean.putVarint(21, 738);

  const sub23 = new ProtoBuf();
  sub23.putUtf8(1, 'NX551J');
  sub23.putVarint(2, 8196);
  sub23.putVarint(4, 0x80e0_d800);
  bean.putProtobuf(23, sub23);

  bean.putVarint(25, 2);

  return argusEncrypt551(bean);
}
