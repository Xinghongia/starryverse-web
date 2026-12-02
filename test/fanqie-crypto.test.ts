import { describe, expect, it } from 'vitest';
import {
  aesCbcDecrypt,
  aesCbcEncrypt,
  base64ToBytes,
  bytesToHex,
  hexToBytes,
  md5Hex,
  pkcs7Unpad,
} from '../server/fanqie/crypto/bytes';
import { ProtoBuf } from '../server/fanqie/crypto/protobuf';
import { simonDecrypt, simonEncrypt, simonKeyExpansion } from '../server/fanqie/crypto/simon';
import { sm3Hash } from '../server/fanqie/crypto/sm3';
import {
  argusBodyHash,
  argusEncrypt,
  argusEncryptEncPb,
  argusGetSign,
  argusQueryHash,
} from '../server/fanqie/sign/argus';
import { ladonEncrypt, ladonEncryptRaw } from '../server/fanqie/sign/ladon';
import {
  decryptRegisterKey,
  encryptRegisterKeyRequest,
  reverseHex,
  ttEncrypt,
} from '../server/fanqie/device/crypto';

const ARGUS_SIGN_KEY = hexToBytes(
  'fc78e0a9657a0c748ce51559903ccf03510e51d3cff232d71343e88a321c5304',
);
const ARGUS_AES_KEY = hexToBytes('d31e3718288a1027baab59f146a09a9c');
const ARGUS_AES_IV = hexToBytes('ea180a0336ed352fcd24e4d50018ae54');

function readVarint(data: Buffer, offset: number): [bigint, number] {
  let value = 0n;
  let shift = 0n;
  let cursor = offset;
  while (cursor < data.length) {
    const byte = data[cursor]!;
    value |= BigInt(byte & 0x7f) << shift;
    cursor += 1;
    if ((byte & 0x80) === 0) return [value, cursor];
    shift += 7n;
  }
  throw new Error('truncated varint');
}

function recoverArgusField3(encoded: string): number {
  const raw = base64ToBytes(encoded);
  const plaintext = aesCbcDecrypt(
    raw.subarray(2),
    ARGUS_AES_KEY,
    ARGUS_AES_IV,
  );
  const unpadded = pkcs7Unpad(plaintext, 16, true);
  const body = unpadded.subarray(0, unpadded.length - 2);
  const reversed = Buffer.from(body).reverse();
  const un = Buffer.alloc(reversed.length);
  reversed.copy(un, 0, 0, 8);
  for (let i = 8; i < reversed.length; i += 1) {
    un[i] = reversed[i]! ^ reversed[i % 8]!;
  }
  const encrypted = un.subarray(8);
  const aligned = encrypted.subarray(0, Math.floor(encrypted.length / 16) * 16);
  const key = [
    ARGUS_SIGN_KEY.readBigUInt64LE(0),
    ARGUS_SIGN_KEY.readBigUInt64LE(8),
    ARGUS_SIGN_KEY.readBigUInt64LE(16),
    ARGUS_SIGN_KEY.readBigUInt64LE(24),
  ] as [bigint, bigint, bigint, bigint];
  const protobuf = Buffer.alloc(aligned.length);
  for (let offset = 0; offset < aligned.length; offset += 16) {
    const block = aligned.subarray(offset, offset + 16);
    const decrypted = simonDecrypt(
      [block.readBigUInt64LE(0), block.readBigUInt64LE(8)],
      key,
    );
    protobuf.writeBigUInt64LE(decrypted[0], offset);
    protobuf.writeBigUInt64LE(decrypted[1], offset + 8);
  }
  let offset = 0;
  while (offset < protobuf.length) {
    const [tag, next] = readVarint(protobuf, offset);
    offset = next;
    const field = Number(tag >> 3n);
    const wire = Number(tag & 7n);
    if (wire === 0) {
      const [value, after] = readVarint(protobuf, offset);
      offset = after;
      if (field === 3) return Number(BigInt.asIntN(32, value));
    } else if (wire === 2) {
      const [length, after] = readVarint(protobuf, offset);
      offset = after + Number(length);
    } else if (wire === 5) {
      offset += 4;
    } else if (wire === 1) {
      offset += 8;
    } else {
      break;
    }
  }
  throw new Error('field 3 not found');
}

describe('fanqie crypto vectors', () => {
  it('matches SM3 vectors', () => {
    expect(bytesToHex(sm3Hash(Buffer.alloc(0)))).toBe(
      '1ab21d8355cfa17f8e61194831e81a8f22bec8c728fefb747ed035eb5082aa2b',
    );
    expect(bytesToHex(sm3Hash(Buffer.from('abc')))).toBe(
      '66c7f0f462eeedd9d1f2d46bdc10e4e24167c4875cf2f7a2297da02b8f4ba8e0',
    );
    expect(bytesToHex(sm3Hash(Buffer.alloc(16)))).toBe(
      '106e34a2b8c7bb13156cfdd0d91379dcc47543dcf9787c68ae5eb582620ae6e8',
    );
    expect(bytesToHex(sm3Hash(Buffer.from('a'.repeat(100))))).toBe(
      '0c105d5a46a65fdf0a0938283db2517ea87f176de84786f443cb78802aaa03de',
    );
    expect(
      bytesToHex(sm3Hash(Buffer.from('aid=1967&device_id=123&iid=456'))),
    ).toBe('81c65adb29f5b7912512e81103813432471e6f72311425a111741459d03eee5f');
  });

  it('matches Simon vectors', () => {
    const plaintext: [bigint, bigint] = [1234567890123456789n, 9876543210987654321n];
    const key: [bigint, bigint, bigint, bigint] = [
      1111111111111111111n,
      2222222222222222222n,
      3333333333333333333n,
      4444444444444444444n,
    ];
    const ciphertext = simonEncrypt(plaintext, key);
    expect(ciphertext).toEqual([6071150433487837324n, 2027321285990159935n]);
    expect(simonDecrypt(ciphertext, key)).toEqual(plaintext);
    const expanded = simonKeyExpansion(key);
    expect(expanded.slice(68)).toEqual([
      13679004903447286117n,
      6988159389011166349n,
      12845848347567849394n,
      14469362449063813004n,
    ]);
  });

  it('matches Ladon vectors', () => {
    expect(
      ladonEncrypt(1700000000, 1611921764, 1967, Buffer.from('01020304', 'hex')),
    ).toBe('AQIDBKM7Y7bWnOIUXmTybD6/MpGbuge4sBwUJsyHVivhtMsH');
    expect(
      bytesToHex(
        ladonEncryptRaw(
          '53136271c432a1af377c3806c3112ddf',
          Buffer.from('hello-world-data'),
        ),
      ),
    ).toBe('995103f804b4fa834266bf7ff4e382563c5745c587456a7ca3cb861c00f487e3');
  });

  it('matches Argus hashes and legacy encryption', () => {
    expect(bytesToHex(argusBodyHash(''))).toBe('106e34a2b8c7');
    expect(bytesToHex(argusQueryHash(''))).toBe('106e34a2b8c7');
    expect(bytesToHex(argusQueryHash('aid=1967&device_id=123'))).toBe(
      '925b8d86b20f',
    );
    expect(
      bytesToHex(
        argusEncryptEncPb(
          Buffer.from('1122334411223344112233441122334411223344112233441122334411223344', 'hex'),
          40,
        ),
      ),
    ).toBe(
      '44332211443322110000000000000000000000000000000000000000000000004433221144332211',
    );

    const bean = new ProtoBuf();
    bean.putVarint(1, 1_077_940_818);
    bean.putVarint(2, 2);
    bean.putVarint(3, 305_419_896);
    bean.putUtf8(4, '1967');
    bean.putUtf8(5, 'test_device_id');
    bean.putUtf8(6, '1611921764');
    bean.putUtf8(7, '');
    bean.putUtf8(8, '');
    bean.putVarint(9, 0);
    bean.putUtf8(10, '');
    bean.putUtf8(11, '');
    bean.putVarint(12, 1_700_000_000 << 1);
    bean.putBytes(13, argusBodyHash(''));
    bean.putBytes(14, argusQueryHash('aid=1967&device_id=test_device_id&iid=456'));
    const sub15 = new ProtoBuf();
    sub15.putVarint(1, 1);
    sub15.putVarint(2, 1);
    sub15.putVarint(3, 1);
    sub15.putVarint(7, 0xc792_eccc);
    bean.putProtobuf(15, sub15);
    bean.putUtf8(16, '');
    bean.putUtf8(20, 'none');
    bean.putVarint(21, 738);
    const sub23 = new ProtoBuf();
    sub23.putUtf8(1, 'NX551J');
    sub23.putVarint(2, 8196);
    sub23.putVarint(4, 0x80e0_d800);
    bean.putProtobuf(23, sub23);
    bean.putVarint(25, 2);

    expect(bytesToHex(bean.toBuffer())).toBe(
      '08d2a4808204100218f8acd191012204313936372a0e746573745f6465766963655f6964320a313631313932313736343a004200480052005a006080c49fd50c6a06106e34a2b8c77206ac5095fc674e7a0c08011001180138ccd9cbbc0c820100a201046e6f6e65a801e205ba01110a064e583535314a1084402080b0838708c80102',
    );
    expect(argusEncrypt(bean)).toBe(
      'CenCagJvoxTUWE5EKHSREum5XvTccRUiQ6zMVQ+ukI60LEAcPfL4G+G7JQ+PQUf1N/GhJZfgDbrDQz6bB5hu2WHD6Jhk+ZJa5OVOITddXAmdw03KsxjyGgg59eQAw/3C77PsT/y36u1YWD9aqegf30VVgrG4doDhNoPZoaTbx4qAzXrwY/gAsrW3zXEgEP2RgepRfPugDCNZPoqFu76/8g==',
    );
  });

  it('matches Argus 551 golden vectors', () => {
    const vectors: Array<[string, number, string]> = [
      [
        'aid=1967&device_id=dev_aaaaaaaa&iid=111',
        1_700_000_000,
        '8oHyrVYEy1xDCDlx64ko40qC6JC9VYY/ZkjJzEl50iSFDw8Yfph1hupLxfKrA9GswSEz0Yi4goA7OQ4u+H8ECdOaQDL4GduQ3LULSq9Q4iSEGbS3L6G24GXChtnmPr6n46M2PLlKpXvF7uE0lhH4yD+X69FpdM41gQwx5Y5U3NdwXFaxlqYFszyp7dlUE6BEBWqwDsiAH8Jk9TGKr/jfHt4fVmMc9zRyNRdGeV0x6aP//x7aV+8Po8a/9KK3UNG5KEpmIgzRT6NUttkBP9gRNUh3',
      ],
      [
        'aid=1967&device_id=dev_bbbbbbbbbbbbbbbb&iid=222',
        1_700_000_001,
        '8oGWgilKQHD4eCdd0VB0vBSbTAkv/3xWE2YWJkxic35CgXkxrUlMTz05HJAak5b5Xx9yxohnoAAcEX//MI9t7XBBtnPwOTaJzkJgBLaYOOotfI7YuqhsEbE5BB363bhKz/Qw/+MI5gH6pgdAXfsRj68u7Qwu3gqCY1NYstqNZFFVrph7dWtXDBYM1aoVEyfkYD2haoaOr9D/gl1zdzAAzbW7we6lr9/zFApbuNsbr2dagdUrQc51QNN0HBOtIkpVBVunDwXM8qR271Ei+Pa4EgKy',
      ],
      [
        'aid=1967&device_id=X&iid=333',
        1_234_567_890,
        '8oEOCRTb0LQf+M+MsliYu4M9kBzAlzXvFgL/Ub198hyoBGxYfNXLAENmH+K/10JQ+Rbhm2zRxNtNv5wVd885xcb6C6F10zp/9jVeGHGz8plz8W3UXHHNrFKjJptjQElGDbyaVLSKt56+HfwO7ENYMfjVv/5PNi1upVciiHqyOPDDAtwi/fZkwBoU1kC7RolMOuedn4lCg/s0CjnNvxFT0QpF/K0yoW3Zpu30tkadIET7WbZ3+7KT3c1yAA6RKWI4mmw=',
      ],
      [
        'aid=1967&device_id=test_device_id&iid=456&version_name=6.5.1.32',
        1_700_000_000,
        '8oHu8LnZm0OtJJIaSr1427D+yeH70h5aZTVjoSW7MfFi/hk1LhjTqsEEWYpwcHfK4/2SXuJxTtopRcPeHzVpeFpUD4B4yxEG7REejpCZ1OqeAaLsw/lMebwUjUHrUjnAZCKq0QyimnwdiTiYIsH3GfiK/xlPcFcARqwX7RkI1qnnWUgiJVDEacSm8yhBat6MvDVOa7+U2MgcLu7Q26pFzX8VX5F+ryP76ETs1nRGLmlhHkwyiKb6CETstvGQnJgocgZBNNvlHD2/P+4LWjFMvhNK',
      ],
    ];
    for (const [query, timestamp, expected] of vectors) {
      const randField = recoverArgusField3(expected);
      const deviceId = new URLSearchParams(query).get('device_id') ?? '';
      expect(
        argusGetSign({
          queryString: query,
          stubHex: '',
          timestamp,
          deviceId,
          randField,
        }),
      ).toBe(expected);
    }
  });

  it('matches device crypto vectors', () => {
    expect(reverseHex('7276663560427471412')).toBe(
      '34024f6df4e6fb640000000000000000',
    );
    expect(reverseHex('123456')).toBe(
      '40e20100000000000000000000000000',
    );
    expect(
      encryptRegisterKeyRequest(
        '7276663560427471412',
        Buffer.from('0123456789abcdef', 'utf8'),
      ),
    ).toBe(
      'MDEyMzQ1Njc4OWFiY2RlZvVb0lAf40euDsfvj1ILUK9jAhLCs8plve4qa3UqkHsj',
    );
    expect(
      bytesToHex(
        decryptRegisterKey(
          'ABEiM0RVZneImaq7zN3u//NnA1PPLklvy0VWJ2Qnd45A/zarUCjsToTdr+Zm34ab',
        ),
      ),
    ).toBe('5345435245544b45595f313662797465');

    const random32 = hexToBytes(
      '000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f',
    );
    expect(
      bytesToHex(ttEncrypt(Buffer.from('hello-tt-encrypt-payload'), random32)),
    ).toBe(
      '746305100000000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f9c2938fa4a012faf0ecd9d31020e00f9748841c73838f76c10a9f9084bcfc717bc3cb6085a81a491f6e9b3d47a574b96bd818707ca911fc89bfad9a68edc174aa2f2dbc4ea60415c1e06b7525320a6451dbebd0a552028b5e70653d538c39842',
    );
  });

  it('round-trips AES-CBC padding', () => {
    const key = Buffer.alloc(16, 7);
    const iv = Buffer.alloc(16, 9);
    const plain = Buffer.from('fanqie');
    const padded = Buffer.concat([
      plain,
      Buffer.alloc(16 - (plain.length % 16), 16 - (plain.length % 16)),
    ]);
    const encrypted = aesCbcEncrypt(padded, key, iv);
    expect(pkcs7Unpad(aesCbcDecrypt(encrypted, key, iv), 16, true)).toEqual(
      plain,
    );
  });

  it('keeps md5 helpers consistent', () => {
    expect(md5Hex('abc')).toBe('900150983cd24fb0d6963f7d28e17f72');
  });
});
