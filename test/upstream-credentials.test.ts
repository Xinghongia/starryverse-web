import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  decryptUpstreamJson,
  encryptUpstreamJson,
  resetSecretCacheForTests,
} from '../server/auth/crypto';
import { closeDatabase, getDatabase } from '../server/db/database';
import {
  deleteUpstreamCredentials,
  getUpstreamCredentials,
  hasUpstreamCredentials,
  upsertUpstreamCredentials,
} from '../server/db/repositories/upstream-credentials';

let tempDir = '';
let db: DatabaseSync;

beforeEach(() => {
  tempDir = mkdtempSync(path.join(tmpdir(), 'anime-republic-credentials-'));
  process.env.APP_DB_PATH = path.join(tempDir, 'app.sqlite');
  process.env.APP_SECRET = 'test-secret-'.padEnd(32, 'z');
  resetSecretCacheForTests();
  closeDatabase();
  db = getDatabase();
  const now = Date.now();
  db.prepare(
    `INSERT INTO users
      (username, username_norm, nickname, password_hash, role, status,
       created_at, updated_at)
     VALUES ('tester', 'tester', '', 'hash', 'user', 'active', ?, ?)`,
  ).run(now, now);
});

afterEach(() => {
  closeDatabase();
  rmSync(tempDir, { recursive: true, force: true });
  delete process.env.APP_DB_PATH;
  delete process.env.APP_SECRET;
  resetSecretCacheForTests();
});

describe('上游凭据加密', () => {
  it('可以往返解密，且 AAD 绑定用户和平台', () => {
    const aad = 'upstream-credential:myuko:1';
    const token = encryptUpstreamJson(
      { account: 'user@example.com', password: 'p@ssw0rd' },
      aad,
    );
    expect(token).not.toContain('user@example.com');
    expect(token).not.toContain('p@ssw0rd');
    expect(
      decryptUpstreamJson(token, aad),
    ).toEqual({ account: 'user@example.com', password: 'p@ssw0rd' });
    expect(() =>
      decryptUpstreamJson(token, 'upstream-credential:jm:1'),
    ).toThrow();
  });
});

describe('上游凭据仓库', () => {
  it('保存、读取、覆盖和删除', () => {
    upsertUpstreamCredentials(db, {
      userId: 1,
      provider: 'myuko',
      credentialsEnc: 'first',
    });
    expect(getUpstreamCredentials(db, 1, 'myuko')?.credentials_enc).toBe('first');
    expect(hasUpstreamCredentials(db, 1, 'myuko')).toBe(true);

    upsertUpstreamCredentials(db, {
      userId: 1,
      provider: 'myuko',
      credentialsEnc: 'second',
    });
    expect(getUpstreamCredentials(db, 1, 'myuko')?.credentials_enc).toBe(
      'second',
    );
    expect(getUpstreamCredentials(db, 1, 'jm')).toBeNull();

    deleteUpstreamCredentials(db, 1, 'myuko');
    expect(getUpstreamCredentials(db, 1, 'myuko')).toBeNull();
    expect(hasUpstreamCredentials(db, 1, 'myuko')).toBe(false);
  });
});
