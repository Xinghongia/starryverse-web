import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { openDatabase, withTransaction } from '../server/db/database.js';
import { MIGRATIONS } from '../server/db/migrations.js';

const tempDirs: string[] = [];

function tempDatabase(): {
  db: ReturnType<typeof openDatabase>;
  dbPath: string;
  dir: string;
} {
  const dir = mkdtempSync(path.join(tmpdir(), 'anime-republic-db-'));
  tempDirs.push(dir);
  const dbPath = path.join(dir, 'app.sqlite');
  return { db: openDatabase(dbPath), dbPath, dir };
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe('SQLite 迁移', () => {
  it('建表、写入用户和邀请码，重复打开不会重复迁移', () => {
    const { db, dbPath } = tempDatabase();
    const now = Date.now();
    db.prepare(
      `INSERT INTO users
        (username, username_norm, nickname, password_hash, role, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run('Admin', 'admin', '管理员', 'scrypt$fake', 'admin', 'active', now, now);
    const user = db
      .prepare('SELECT id, username, role FROM users WHERE username_norm = ?')
      .get('admin') as { id: number; username: string; role: string };
    expect(user.username).toBe('Admin');
    expect(user.role).toBe('admin');

    db.prepare(
      `INSERT INTO invite_codes (code, note, created_by, created_at)
       VALUES (?, ?, ?, ?)`,
    ).run('ABCDEFGHJK', '测试', user.id, now);

    const migrations = db
      .prepare('SELECT COUNT(*) AS count FROM schema_migrations')
      .get() as { count: number };
    expect(migrations.count).toBe(MIGRATIONS.length);
    db.close();

    const reopened = openDatabase(dbPath);
    const again = reopened
      .prepare('SELECT COUNT(*) AS count FROM schema_migrations')
      .get() as { count: number };
    expect(again.count).toBe(MIGRATIONS.length);
    reopened.close();
  });

  it('事务失败会回滚', () => {
    const { db } = tempDatabase();
    const before = db
      .prepare('SELECT COUNT(*) AS count FROM users')
      .get() as { count: number };
    expect(() =>
      withTransaction(db, () => {
        db.prepare(
          `INSERT INTO users
            (username, username_norm, nickname, password_hash, role, status, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        ).run(
          'Rollback',
          'rollback',
          '',
          'scrypt$fake',
          'user',
          'active',
          Date.now(),
          Date.now(),
        );
        throw new Error('rollback');
      }),
    ).toThrow('rollback');
    const after = db
      .prepare('SELECT COUNT(*) AS count FROM users')
      .get() as { count: number };
    expect(after.count).toBe(before.count);
    db.close();
  });
});
