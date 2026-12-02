import { describe, expect, it } from 'vitest';
import {
  hashPassword,
  passwordProblem,
  randomPassword,
  verifyPassword,
} from '../server/auth/password.js';

describe('密码哈希', () => {
  it('正确密码可以通过，错误密码不行', async () => {
    const stored = await hashPassword('correct horse battery staple');
    expect(stored.startsWith('scrypt$')).toBe(true);
    await expect(verifyPassword('correct horse battery staple', stored)).resolves.toBe(
      true,
    );
    await expect(verifyPassword('wrong password', stored)).resolves.toBe(false);
  });

  it('损坏或未知格式直接失败，不抛异常', async () => {
    await expect(verifyPassword('anything', '')).resolves.toBe(false);
    await expect(verifyPassword('anything', 'bcrypt$1$2$3$4$5')).resolves.toBe(
      false,
    );
    await expect(verifyPassword('anything', 'scrypt$x$8$1$bad$bad')).resolves.toBe(
      false,
    );
  });

  it('长度规则和临时密码', () => {
    expect(passwordProblem('short')).toBe('密码至少 8 位');
    expect(passwordProblem('a'.repeat(129))).toBe('密码最多 128 位');
    expect(passwordProblem('12345678')).toBeNull();
    const temporary = randomPassword();
    expect(temporary).toHaveLength(14);
    expect(temporary).toMatch(/^[A-Za-z0-9]+$/);
  });
});
