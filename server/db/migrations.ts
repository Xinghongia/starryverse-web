import type { DatabaseSync } from 'node:sqlite';

export interface Migration {
  version: number;
  name: string;
  sql: string;
}

/**
 * 表结构全部写在代码里，Docker 只复制编译后的 server-dist，不额外带 .sql 文件。
 * 每次升级只追加新版本，不改旧版本；旧库按 version 顺序补齐。
 */
export const MIGRATIONS: Migration[] = [
  {
    version: 1,
    name: 'initial',
    sql: `
      CREATE TABLE users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT NOT NULL,
        username_norm TEXT NOT NULL UNIQUE,
        nickname TEXT NOT NULL DEFAULT '',
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('admin', 'user')),
        status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disabled')),
        must_change_password INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        last_login_at INTEGER
      );

      CREATE TABLE sessions (
        token_hash TEXT PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        csrf_hash TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        last_seen_at INTEGER NOT NULL,
        expires_at INTEGER NOT NULL,
        ip TEXT NOT NULL DEFAULT '',
        user_agent TEXT NOT NULL DEFAULT '',
        revoked_at INTEGER
      );
      CREATE INDEX idx_sessions_user ON sessions(user_id, expires_at);

      CREATE TABLE invite_codes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        code TEXT NOT NULL UNIQUE,
        note TEXT NOT NULL DEFAULT '',
        created_by INTEGER NOT NULL REFERENCES users(id),
        created_at INTEGER NOT NULL,
        expires_at INTEGER,
        revoked_at INTEGER,
        used_by INTEGER REFERENCES users(id),
        used_at INTEGER,
        used_ip TEXT NOT NULL DEFAULT '',
        used_user_agent TEXT NOT NULL DEFAULT ''
      );
      CREATE INDEX idx_invite_created_by ON invite_codes(created_by, created_at);

      CREATE TABLE invite_redemptions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        code_id INTEGER NOT NULL REFERENCES invite_codes(id),
        user_id INTEGER NOT NULL REFERENCES users(id),
        redeemed_at INTEGER NOT NULL,
        ip TEXT NOT NULL DEFAULT '',
        user_agent TEXT NOT NULL DEFAULT '',
        UNIQUE(code_id, user_id)
      );

      CREATE TABLE audit_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        actor_user_id INTEGER,
        actor_username TEXT NOT NULL DEFAULT '',
        action TEXT NOT NULL,
        target_type TEXT NOT NULL DEFAULT '',
        target_id TEXT NOT NULL DEFAULT '',
        ip TEXT NOT NULL DEFAULT '',
        user_agent TEXT NOT NULL DEFAULT '',
        metadata_json TEXT NOT NULL DEFAULT '{}',
        created_at INTEGER NOT NULL
      );
      CREATE INDEX idx_audit_created ON audit_logs(created_at);
      CREATE INDEX idx_audit_action ON audit_logs(action, created_at);
      CREATE INDEX idx_audit_actor ON audit_logs(actor_user_id, created_at);

      CREATE TABLE collection_items (
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        kind TEXT NOT NULL,
        item_key TEXT NOT NULL,
        payload_json TEXT,
        updated_at INTEGER NOT NULL,
        deleted INTEGER NOT NULL DEFAULT 0,
        deleted_at INTEGER,
        server_seq INTEGER NOT NULL,
        PRIMARY KEY (user_id, kind, item_key)
      );
      CREATE INDEX idx_collections_user_kind
        ON collection_items(user_id, kind, updated_at);
      CREATE INDEX idx_collections_seq ON collection_items(user_id, server_seq);

      CREATE TABLE collection_snapshots (
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        kind TEXT NOT NULL,
        fetched_at INTEGER NOT NULL,
        complete INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (user_id, kind)
      );

      CREATE TABLE sync_counter (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        value INTEGER NOT NULL
      );
      INSERT INTO sync_counter (id, value) VALUES (1, 0);

      CREATE TABLE myuko_links (
        user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        session_enc TEXT NOT NULL,
        upstream_user_id TEXT NOT NULL UNIQUE,
        nickname TEXT NOT NULL DEFAULT '',
        avatar TEXT NOT NULL DEFAULT '',
        expire_time INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'linked'
          CHECK (status IN ('linked', 'needs_relogin')),
        last_verified_at INTEGER,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
    `,
  },
  {
    version: 2,
    name: 'profile-and-login-meta',
    sql: `
      ALTER TABLE users ADD COLUMN avatar_url TEXT NOT NULL DEFAULT '';
      ALTER TABLE users ADD COLUMN avatar_file_id TEXT NOT NULL DEFAULT '';
      ALTER TABLE users ADD COLUMN bio TEXT NOT NULL DEFAULT '';
      ALTER TABLE users ADD COLUMN last_login_ip TEXT NOT NULL DEFAULT '';
      ALTER TABLE users ADD COLUMN last_login_user_agent TEXT NOT NULL DEFAULT '';
    `,
  },
  {
    version: 3,
    name: 'manga-jm',
    sql: `
      ALTER TABLE users ADD COLUMN manga_nsfw INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE users ADD COLUMN manga_age_confirmed_at INTEGER;
      ALTER TABLE users ADD COLUMN manga_jm_writeback INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE users ADD COLUMN manga_jm_history_sync INTEGER NOT NULL DEFAULT 0;

      CREATE TABLE jm_links (
        user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        avs_enc TEXT NOT NULL,
        origin TEXT NOT NULL,
        upstream_user_id TEXT NOT NULL UNIQUE,
        username TEXT NOT NULL DEFAULT '',
        avatar TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'linked'
          CHECK (status IN ('linked', 'needs_relogin')),
        last_verified_at INTEGER,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
    `,
  },
  {
    version: 4,
    name: 'manga-jm-account',
    sql: `
      ALTER TABLE users ADD COLUMN manga_jm_image_shunt INTEGER NOT NULL DEFAULT 1;
      ALTER TABLE users ADD COLUMN manga_jm_api_origin TEXT NOT NULL DEFAULT '';
      ALTER TABLE jm_links ADD COLUMN profile_json TEXT NOT NULL DEFAULT '{}';
    `,
  },
  {
    version: 5,
    name: 'upstream-credentials',
    sql: `
      CREATE TABLE upstream_credentials (
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        provider TEXT NOT NULL CHECK (provider IN ('myuko', 'jm')),
        credentials_enc TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (user_id, provider)
      );
      CREATE INDEX idx_upstream_credentials_provider
        ON upstream_credentials(provider);
    `,
  },
  {
    version: 6,
    name: 'gallery-and-app-settings',
    sql: `
      ALTER TABLE users ADD COLUMN gallery_nsfw INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE users ADD COLUMN gallery_age_confirmed_at INTEGER;

      CREATE TABLE app_settings (
        key TEXT PRIMARY KEY,
        value_json TEXT NOT NULL DEFAULT '{}',
        updated_at INTEGER NOT NULL
      );
    `,
  },
  {
    version: 7,
    name: 'wenku8-lightnovel',
    sql: `
      CREATE TABLE wenku8_links (
        user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        cookies_enc TEXT NOT NULL,
        upstream_user_id TEXT NOT NULL UNIQUE,
        username TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'linked'
          CHECK (status IN ('linked', 'needs_relogin')),
        writeback INTEGER NOT NULL DEFAULT 0,
        last_verified_at INTEGER,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE wenku8_service_account (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        username TEXT NOT NULL DEFAULT '',
        credentials_enc TEXT,
        cookies_enc TEXT,
        status TEXT NOT NULL DEFAULT 'none'
          CHECK (status IN ('none', 'linked', 'needs_relogin')),
        last_verified_at INTEGER,
        last_login_at INTEGER,
        updated_by INTEGER,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE wenku8_shelf_cache (
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        bid INTEGER NOT NULL,
        aid INTEGER NOT NULL,
        class_id INTEGER NOT NULL DEFAULT 0,
        title TEXT NOT NULL DEFAULT '',
        author TEXT NOT NULL DEFAULT '',
        cover TEXT NOT NULL DEFAULT '',
        cid INTEGER,
        chapter_title TEXT NOT NULL DEFAULT '',
        sort_order INTEGER NOT NULL DEFAULT 0,
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (user_id, aid)
      );
      CREATE INDEX idx_wenku8_shelf_class
        ON wenku8_shelf_cache(user_id, class_id, sort_order);

      CREATE TABLE upstream_credentials_new (
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        provider TEXT NOT NULL CHECK (provider IN ('myuko', 'jm', 'wenku8')),
        credentials_enc TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (user_id, provider)
      );
      INSERT INTO upstream_credentials_new
        (user_id, provider, credentials_enc, created_at, updated_at)
        SELECT user_id, provider, credentials_enc, created_at, updated_at
          FROM upstream_credentials;
      DROP TABLE upstream_credentials;
      ALTER TABLE upstream_credentials_new RENAME TO upstream_credentials;
      CREATE INDEX idx_upstream_credentials_provider
        ON upstream_credentials(provider);
    `,
  },
  {
    version: 8,
    name: 'reading-stats',
    sql: `
      CREATE TABLE user_stats_daily (
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        device_id TEXT NOT NULL,
        day TEXT NOT NULL,
        module TEXT NOT NULL,
        seconds INTEGER NOT NULL DEFAULT 0,
        hours_json TEXT NOT NULL DEFAULT '[]',
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (user_id, device_id, day, module)
      );
      CREATE INDEX idx_user_stats_daily_day
        ON user_stats_daily(user_id, day);
      CREATE INDEX idx_user_stats_daily_global
        ON user_stats_daily(day);

      CREATE TABLE user_stats_works (
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        device_id TEXT NOT NULL,
        day TEXT NOT NULL,
        module TEXT NOT NULL,
        work_id TEXT NOT NULL,
        seconds INTEGER NOT NULL DEFAULT 0,
        title TEXT NOT NULL DEFAULT '',
        cover TEXT NOT NULL DEFAULT '',
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (user_id, device_id, day, module, work_id)
      );
      CREATE INDEX idx_user_stats_works_day
        ON user_stats_works(user_id, day);
      CREATE INDEX idx_user_stats_works_work
        ON user_stats_works(user_id, module, work_id);
    `,
  },
  {
    version: 9,
    name: 'galgame-nsfw',
    sql: `
      ALTER TABLE users ADD COLUMN galgame_nsfw INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE users ADD COLUMN galgame_age_confirmed_at INTEGER;
    `,
  },
];

export function runMigrations(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at INTEGER NOT NULL
    );
  `);
  const row = db
    .prepare('SELECT MAX(version) AS version FROM schema_migrations')
    .get() as { version: number | null } | undefined;
  const current = Number(row?.version ?? 0);

  for (const migration of MIGRATIONS) {
    if (migration.version <= current) continue;
    db.exec('BEGIN IMMEDIATE');
    try {
      db.exec(migration.sql);
      db.prepare(
        'INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)',
      ).run(migration.version, migration.name, Date.now());
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }
}
