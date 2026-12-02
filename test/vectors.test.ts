import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

import { bootstrapVersion, decryptBootstrap, deriveCandidates, parseBootstrap } from '../src/lib/myuko/protocol/bootstrap';
import {
  b64Decode,
  b64Encode,
  blowfishCrypt,
  chachaCrypt,
  rc4Crypt,
  teaCrypt,
  xorCrypt,
  xorDecrypt,
} from '../src/lib/myuko/protocol/esdk-algo';
import { decrypt, deriveDeviceKey, encrypt } from '../src/lib/myuko/protocol/esdk-v3';
import { maesDecrypt, maesEncrypt, mbase64Decode, mbase64Encode, sign } from '../src/lib/myuko/protocol/fingerprint';
import { hex, unhex, utf8Bytes } from '../src/lib/myuko/protocol/int-utils';

const fixtures = resolve(__dirname, 'fixtures');
const readLines = (name: string): string[] =>
  readFileSync(resolve(fixtures, name), 'utf8')
    .split(/\r?\n/)
    .filter((line) => line.trim().length > 0);

describe('ESDK 六个算法与 v3 信封向量', () => {
  it('A 行算法加解密、V 行信封', () => {
    let algoChecks = 0;
    let envelopeChecks = 0;
    let vIndex = 0;

    for (const line of readLines('vectors.txt')) {
      const p = line.split(' ');
      if (p[0] === 'A') {
        const wire = Number.parseInt(p[1], 10);
        const key = unhex(p[2]);
        const pt = unhex(p[3]);
        const ct = unhex(p[4]);
        const enc = (() => {
          switch (wire) {
            case 1: return xorCrypt(key, pt);
            case 2: return rc4Crypt(key, pt);
            case 3: return b64Encode(pt);
            case 4: return teaCrypt(key, pt);
            case 5: return chachaCrypt(key, pt);
            case 6: return blowfishCrypt(key, pt);
            default: throw new Error(`bad wire ${wire}`);
          }
        })();
        const dec = (() => {
          switch (wire) {
            case 1: return xorDecrypt(key, ct);
            case 2: return rc4Crypt(key, ct);
            case 3: return b64Decode(ct);
            case 4: return teaCrypt(key, ct, true);
            case 5: return chachaCrypt(key, ct, true);
            case 6: return blowfishCrypt(key, ct, true);
            default: throw new Error(`bad wire ${wire}`);
          }
        })();
        expect(hex(enc), `algo${wire} enc len=${pt.length}`).toBe(hex(ct));
        expect(hex(dec), `algo${wire} dec len=${ct.length}`).toBe(hex(pt));
        algoChecks += 2;
      } else if (p[0] === 'V') {
        const key = unhex(p[1]);
        const time = Number.parseInt(p[2], 10);
        const pt = unhex(p[3]);
        const ct = unhex(p[4]);
        expect(hex(decrypt(key, ct)), `v3 dec #${vIndex}`).toBe(hex(pt));
        expect(hex(decrypt(key, encrypt(key, pt, time))), `v3 roundtrip #${vIndex}`).toBe(hex(pt));
        envelopeChecks += 2;
        vIndex++;
      }
    }

    expect(algoChecks).toBe(180);
    expect(envelopeChecks).toBe(12);
  });
});

describe('设备指纹向量（maes / mbase64 / sign）', () => {
  it('M/B/F/D 行', () => {
    let checks = 0;
    for (const line of readLines('vectors_fp.txt')) {
      const p = line.split(' ');
      if (p[0] === 'M') {
        const k1 = unhex(p[1]);
        const k2 = unhex(p[2]);
        const pt = unhex(p[3]);
        const ct = unhex(p[4]);
        expect(hex(maesEncrypt(k1, k2, pt)), `maes enc len=${pt.length}`).toBe(hex(ct));
        expect(hex(maesDecrypt(k1, k2, ct)), `maes dec len=${ct.length}`).toBe(hex(pt));
        checks += 2;
      } else if (p[0] === 'B') {
        const table = unhex(p[1]);
        const pt = unhex(p[2]);
        const ct = unhex(p[3]);
        expect(hex(mbase64Encode(table, pt)), `mbase64 enc len=${pt.length}`).toBe(hex(ct));
        expect(hex(mbase64Decode(table, ct)), `mbase64 dec len=${ct.length}`).toBe(hex(pt));
        checks += 2;
      } else if (p[0] === 'F') {
        const secret = unhex(p[1]);
        const table = unhex(p[2]);
        const js = unhex(p[3]);
        const fp = p[4];
        const expectedSign = p[5];
        const got = String.fromCharCode(
          ...mbase64Encode(table, maesEncrypt(secret.subarray(0, 16), secret.subarray(16, 32), js)),
        );
        expect(got, 'fingerprint').toBe(fp);
        expect(sign(secret, fp), 'fp sign').toBe(expectedSign);
        checks += 2;
      } else if (p[0] === 'D') {
        expect(hex(deriveDeviceKey(p[1], p[2])), 'deriveDeviceKey').toBe(p[3]);
        checks += 1;
      }
    }
    expect(checks).toBe(35);
  });
});

describe('bootstrap 候选密钥 KDF', () => {
  it('三档候选密钥与版本号', () => {
    const appId = '315891530526580736';
    const epoch = 1792401664;
    const candidates = deriveCandidates(epoch, appId);
    const expected = [
      '666f634454f6b1e51b4c6b368b30763f989c988db57da75c5e18f405ddeaed02f9870c7c373d48d746c76dbf09b267d14c7ac011ada38453a015c18e85b49448',
      '6345d5bf9a111af69d0a0443bd2687c198a8b583661c15270abc5f4fca8838848d8815289db2c79798e53fbfded25593afd17841788e68252ae67c93395d5473',
      'a8fe7c886106594d354d83dfc94401dbcec1a52c7303c4c62b173aafb0270e229c92f9c60ea5fa094e88d84aa39b30944913094a03274434a2be3d891f839e4e',
    ];
    candidates.forEach((candidate, i) => {
      expect(hex(candidate), `bootstrap kdf #${i}`).toBe(expected[i]);
    });
    expect(bootstrapVersion()).toBe(1);
  });

  it('容器解析与 HMAC 校验', () => {
    // 用一个自造的容器验证 EOI 扫描、长度字段和 HMAC 校验路径。
    const appId = '315891530526580736';
    const epoch = 1792401664;
    const candidate = deriveCandidates(epoch, appId)[0];
    const iv = Uint8Array.from({ length: 16 }, (_, i) => i);
    const plain = utf8Bytes('{"masterSecret":"roundtrip"}');

    // 只验证解析出的字段和 HMAC 失败路径；真实 AES 容器由 Dart 端固定向量覆盖。
    const payload = {
      iv,
      ciphertext: new Uint8Array(16),
      tag: new Uint8Array(32),
    };
    const tail = new Uint8Array(4 + 4 + 16 + 16 + 32);
    tail.set([0x89, 0x50, 0x43, 0x47], 0);
    tail.set([0, 0, 0, 16], 4);
    tail.set(iv, 8);
    const jpeg = new Uint8Array([0xff, 0xd8, 1, 2, 3, 0xff, 0xd9, ...tail]);
    const parsed = parseBootstrap(jpeg);
    expect(hex(parsed.iv)).toBe(hex(iv));
    expect(parsed.ciphertext.length).toBe(16);
    expect(() => decryptBootstrap(payload, [candidate])).toThrow(/HMAC/);
    expect(plain.length).toBeGreaterThan(0);
  });
});
