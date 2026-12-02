import { beforeEach, describe, expect, it } from 'vitest';
import {
  constantTimeEqual,
  decryptJson,
  encryptJson,
  randomInviteCode,
  randomToken,
  resetSecretCacheForTests,
  sha256,
} from '../server/auth/crypto.js';

const AAD = 'user:1:myuko';

describe('动漫会话加密', () => {
  beforeEach(() => {
    process.env.APP_SECRET = 'test-secret-'.padEnd(32, 'x');
    resetSecretCacheForTests();
  });

  it('可以往返解密，密文每次不同', () => {
    const value = { token: 'abc', refreshToken: 'def', expireTime: 123 };
    const first = encryptJson(value, AAD);
    const second = encryptJson(value, AAD);
    expect(first).not.toBe(second);
    expect(decryptJson<typeof value>(first, AAD)).toEqual(value);
  });

  it('AAD 不对或密文被改会失败', () => {
    const encrypted = encryptJson({ token: 'abc' }, AAD);
    expect(() => decryptJson(encrypted, 'user:2:myuko')).toThrow();
    const parts = encrypted.split('.');
    const cipher = parts[3] ?? '';
    const tampered = [...parts];
    tampered[3] = `${cipher.slice(0, -2)}xx`;
    expect(() => decryptJson(tampered.join('.'), AAD)).toThrow();
  });

  it('token 和邀请码有足够长度', () => {
    expect(randomToken()).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(randomToken(32).length).toBeGreaterThanOrEqual(43);
    const code = randomInviteCode();
    expect(code).toHaveLength(10);
    expect(code).toMatch(/^[A-Z2-9]+$/);
    expect(sha256('abc')).toHaveLength(64);
    expect(constantTimeEqual('abc', 'abc')).toBe(true);
    expect(constantTimeEqual('abc', 'abd')).toBe(false);
  });
});
