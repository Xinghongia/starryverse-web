import { describe, expect, it } from 'vitest';
import { cbc } from '@noble/ciphers/aes.js';
import { hmac } from '@noble/hashes/hmac.js';
import { sha256 } from '@noble/hashes/sha2.js';

import {
  decryptBootstrap,
  deriveCandidates,
  parseBootstrap,
} from '../src/lib/myuko/protocol/bootstrap';
import { desktopProfile } from '../src/lib/myuko/protocol/device-profile';
import { maesDecrypt, mbase64Decode, mbase64Encode } from '../src/lib/myuko/protocol/fingerprint';
import { buildFingerprintHeaders } from '../src/lib/myuko/protocol/fingerprint-headers';
import { asciiBytes, concat, concatAll, hex, utf8Bytes, utf8String } from '../src/lib/myuko/protocol/int-utils';

const APP_ID = '315891530526580736';

function pkcs7Pad(data: Uint8Array): Uint8Array {
  const padn = 16 - (data.length & 0xf);
  const out = new Uint8Array(data.length + padn);
  out.set(data, 0);
  out.fill(padn, data.length);
  return out;
}

describe('bootstrap 容器完整往返', () => {
  it('自造 JPEG 尾部容器可被解出', () => {
    const iv = Uint8Array.from({ length: 16 }, (_, i) => i);
    const plain = utf8Bytes('{"masterSecret":"roundtrip","signSecret":"x"}');

    // parseBootstrap 与 Dart 实现一致：从后往前找最后一个 FF D9。
    // 因此测试要挑一个 tag/密文里不含 FF D9 的时间槽，避免把载荷误当 EOI。
    let epoch = 1792401664;
    let container: Uint8Array;
    for (;;) {
      const candidate = deriveCandidates(epoch, APP_ID)[0];
      const ciphertext = cbc(candidate.subarray(0, 32), iv, {
        disablePadding: true,
      }).encrypt(pkcs7Pad(plain));
      const tag = hmac(sha256, candidate.subarray(32, 64), concat(iv, ciphertext));
      container = concatAll(
        Uint8Array.of(0x89, 0x50, 0x43, 0x47),
        Uint8Array.of(
          (ciphertext.length >>> 24) & 0xff,
          (ciphertext.length >>> 16) & 0xff,
          (ciphertext.length >>> 8) & 0xff,
          ciphertext.length & 0xff,
        ),
        iv,
        ciphertext,
        tag,
      );
      let hasEoi = false;
      for (let i = 0; i < container.length - 1; i++) {
        if (container[i] === 0xff && container[i + 1] === 0xd9) hasEoi = true;
      }
      if (!hasEoi) break;
      epoch++;
    }

    const jpeg = concat(Uint8Array.of(0xff, 0xd8, 1, 2, 3, 0xff, 0xd9), container);
    const decoded = decryptBootstrap(parseBootstrap(jpeg), deriveCandidates(epoch, APP_ID));
    expect(utf8String(decoded)).toBe(utf8String(plain));
  });
});

describe('设备指纹头', () => {
  it('字段顺序与零宽标记与官方客户端一致', () => {
    const secret = Uint8Array.from({ length: 32 }, (_, i) => i);
    const table = asciiBytes(
      'ghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789+/abcdef',
    );
    const device = desktopProfile('00112233445566778899aabbccddeeff');
    const headers = buildFingerprintHeaders({
      device,
      fpSecret: secret,
      mbase64Table: table,
      fpAlgoVersion: 1,
      now: new Date(1700000000000),
    });

    expect(headers['X-Device-Id']).toBe(device.deviceId);
    expect(headers['X-FP-Algo']).toBe('1');
    expect(headers['X-FP-Sign']).toMatch(/^[0-9a-f]{64}$/);

    const fingerprint = asciiBytes(headers['X-Device-Fingerprint']);
    const plain = maesDecrypt(
      secret.subarray(0, 16),
      secret.subarray(16, 32),
      mbase64Decode(table, fingerprint),
    );
    const ctx = JSON.parse(utf8String(plain)) as Record<string, unknown>;
    expect(Object.keys(ctx)).toEqual([
      'fp', 'dn', 'dm', 'os', 'osv', 'av', 'avc', 'pkg', 'asig',
      'hv', 'pt', 'dt', 'sw', 'sh', 'lang', 'tz', 'net', 'ts', 'bi',
    ]);
    expect(ctx.fp).toBe(device.deviceId);
    expect(ctx.bi).toBe('1.0.8-109\u200b\u200b\u200b\u200b');
    expect(ctx.ts).toBe(1700000000000);

    // mbase64 往返
    const raw = utf8Bytes('hello');
    expect(hex(mbase64Decode(table, mbase64Encode(table, raw)))).toBe(hex(raw));
  });
});
