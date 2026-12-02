import type { DatabaseSync } from 'node:sqlite';

export type UpstreamProvider = 'myuko' | 'jm' | 'wenku8';

export interface UpstreamCredentialRow {
  user_id: number;
  provider: UpstreamProvider;
  credentials_enc: string;
  created_at: number;
  updated_at: number;
}

export function getUpstreamCredentials(
  db: DatabaseSync,
  userId: number,
  provider: UpstreamProvider,
): UpstreamCredentialRow | null {
  const row = db
    .prepare(
      `SELECT * FROM upstream_credentials
        WHERE user_id = ? AND provider = ?`,
    )
    .get(userId, provider) as UpstreamCredentialRow | undefined;
  return row ?? null;
}

export function hasUpstreamCredentials(
  db: DatabaseSync,
  userId: number,
  provider: UpstreamProvider,
): boolean {
  const row = db
    .prepare(
      `SELECT 1 AS ok FROM upstream_credentials
        WHERE user_id = ? AND provider = ?`,
    )
    .get(userId, provider) as { ok: number } | undefined;
  return Boolean(row);
}

export function upsertUpstreamCredentials(
  db: DatabaseSync,
  input: {
    userId: number;
    provider: UpstreamProvider;
    credentialsEnc: string;
  },
): void {
  const now = Date.now();
  db.prepare(
    `INSERT INTO upstream_credentials
      (user_id, provider, credentials_enc, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(user_id, provider) DO UPDATE SET
       credentials_enc = excluded.credentials_enc,
       updated_at = excluded.updated_at`,
  ).run(input.userId, input.provider, input.credentialsEnc, now, now);
}

export function deleteUpstreamCredentials(
  db: DatabaseSync,
  userId: number,
  provider: UpstreamProvider,
): void {
  db.prepare(
    'DELETE FROM upstream_credentials WHERE user_id = ? AND provider = ?',
  ).run(userId, provider);
}
