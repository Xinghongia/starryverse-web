import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { runMigrations } from './migrations.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));

export const PROJECT_ROOT = path.resolve(HERE, '..', '..');
export const DEFAULT_DB_PATH = path.join(PROJECT_ROOT, 'data', 'db', 'app.sqlite');

export function resolveDbPath(): string {
  const configured = process.env.APP_DB_PATH?.trim();
  if (!configured) return DEFAULT_DB_PATH;
  return path.isAbsolute(configured)
    ? configured
    : path.resolve(PROJECT_ROOT, configured);
}

export function openDatabase(dbPath = resolveDbPath()): DatabaseSync {
  mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA synchronous = NORMAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');
  runMigrations(db);
  return db;
}

interface DatabaseGlobal {
  __animeRepublicDatabase?: DatabaseSync;
}

const globalObject = globalThis as typeof globalThis & DatabaseGlobal;

/** 开发期 Vite 热重载会重复 import，用 globalThis 保证同一个连接。 */
export function getDatabase(): DatabaseSync {
  globalObject.__animeRepublicDatabase ??= openDatabase();
  return globalObject.__animeRepublicDatabase;
}

export function closeDatabase(): void {
  const db = globalObject.__animeRepublicDatabase;
  if (!db) return;
  db.close();
  delete globalObject.__animeRepublicDatabase;
}

export function withTransaction<T>(db: DatabaseSync, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
