import type { DatabaseSync } from 'node:sqlite';

export type JmLinkStatus = 'linked' | 'needs_relogin';

export interface JmLinkRow {
  user_id: number;
  avs_enc: string;
  origin: string;
  upstream_user_id: string;
  username: string;
  avatar: string;
  profile_json: string;
  status: JmLinkStatus;
  last_verified_at: number | null;
  created_at: number;
  updated_at: number;
}

export interface JmProfile {
  uid: string;
  username: string;
  avatar: string;
  level: number;
  levelName: string;
  exp: number;
  nextLevelExp: number;
  expPercent: number;
  coin: number;
  favoriteCount: number;
  favoriteMax: number;
}

export interface PublicJmLink {
  status: 'none' | JmLinkStatus;
  username: string;
  avatar: string;
  linkedAt: number | null;
  upstreamUserId: string;
  profile: JmProfile | null;
}

export interface MangaAccountSettings {
  enabled: boolean;
  ageConfirmedAt: number | null;
  writeback: boolean;
  historySync: boolean;
  imageShunt: number;
  apiOrigin: string;
}

export function getJmLink(db: DatabaseSync, userId: number): JmLinkRow | null {
  const row = db
    .prepare('SELECT * FROM jm_links WHERE user_id = ?')
    .get(userId) as JmLinkRow | undefined;
  return row ?? null;
}

export function findJmLinkByUpstreamId(
  db: DatabaseSync,
  upstreamUserId: string,
): JmLinkRow | null {
  const row = db
    .prepare('SELECT * FROM jm_links WHERE upstream_user_id = ?')
    .get(upstreamUserId) as JmLinkRow | undefined;
  return row ?? null;
}

function safeText(value: unknown, max: number): string {
  return typeof value === 'string' ? value.slice(0, max) : '';
}

function safeNumber(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? Math.trunc(parsed) : 0;
}

/** 只接受已知字段，避免把登录回包里的认证字段写进资料 JSON。 */
export function sanitizeJmProfile(value: unknown): JmProfile | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  const uid = safeText(raw.uid, 20);
  if (!/^\d{1,20}$/.test(uid)) return null;
  const exp = safeNumber(raw.exp);
  const nextLevelExp = safeNumber(raw.nextLevelExp);
  const rawPercent = Number(raw.expPercent);
  const expPercent = Number.isFinite(rawPercent)
    ? Math.min(100, Math.max(0, Math.round(rawPercent)))
    : nextLevelExp > 0
      ? Math.min(100, Math.round((exp / nextLevelExp) * 100))
      : 0;
  return {
    uid,
    username: safeText(raw.username, 80),
    avatar: safeText(raw.avatar, 300),
    level: safeNumber(raw.level) || 1,
    levelName: safeText(raw.levelName, 40),
    exp,
    nextLevelExp,
    expPercent,
    coin: safeNumber(raw.coin),
    favoriteCount: safeNumber(raw.favoriteCount),
    favoriteMax: safeNumber(raw.favoriteMax),
  };
}

export function readJmProfile(link: JmLinkRow | null): JmProfile | null {
  if (!link?.profile_json) return null;
  try {
    return sanitizeJmProfile(JSON.parse(link.profile_json));
  } catch {
    return null;
  }
}

export function upsertJmLink(
  db: DatabaseSync,
  input: {
    userId: number;
    avsEnc: string;
    origin: string;
    upstreamUserId: string;
    username: string;
    avatar: string;
    profile?: JmProfile | null;
  },
): void {
  const now = Date.now();
  const safeProfile = input.profile ? sanitizeJmProfile(input.profile) : null;
  const profileJson = safeProfile ? JSON.stringify(safeProfile) : '{}';
  db.prepare(
    `INSERT INTO jm_links
      (user_id, avs_enc, origin, upstream_user_id, username, avatar, profile_json,
       status, last_verified_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'linked', ?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET
       avs_enc = excluded.avs_enc,
       origin = excluded.origin,
       upstream_user_id = excluded.upstream_user_id,
       username = excluded.username,
       avatar = excluded.avatar,
       profile_json = excluded.profile_json,
       status = 'linked',
       last_verified_at = excluded.last_verified_at,
       updated_at = excluded.updated_at`,
  ).run(
    input.userId,
    input.avsEnc,
    input.origin,
    input.upstreamUserId,
    input.username,
    input.avatar,
    profileJson,
    now,
    now,
    now,
  );
}

export function setJmStatus(
  db: DatabaseSync,
  userId: number,
  status: JmLinkStatus,
): void {
  db.prepare(
    'UPDATE jm_links SET status = ?, updated_at = ? WHERE user_id = ?',
  ).run(status, Date.now(), userId);
}

export function touchJmLink(db: DatabaseSync, userId: number): void {
  db.prepare(
    "UPDATE jm_links SET status = 'linked', last_verified_at = ?, updated_at = ? WHERE user_id = ?",
  ).run(Date.now(), Date.now(), userId);
}

export function deleteJmLink(db: DatabaseSync, userId: number): void {
  db.prepare('DELETE FROM jm_links WHERE user_id = ?').run(userId);
}

export function toPublicJmLink(link: JmLinkRow | null): PublicJmLink {
  if (!link) {
    return {
      status: 'none',
      username: '',
      avatar: '',
      linkedAt: null,
      upstreamUserId: '',
      profile: null,
    };
  }
  return {
    status: link.status === 'needs_relogin' ? 'needs_relogin' : 'linked',
    username: link.username,
    avatar: link.avatar,
    linkedAt: link.updated_at,
    upstreamUserId: link.upstream_user_id,
    profile: readJmProfile(link),
  };
}

export function readMangaSettings(
  db: DatabaseSync,
  userId: number,
): MangaAccountSettings {
  const row = db
    .prepare(
      `SELECT manga_nsfw, manga_age_confirmed_at, manga_jm_writeback,
              manga_jm_history_sync, manga_jm_image_shunt, manga_jm_api_origin
         FROM users WHERE id = ?`,
    )
    .get(userId) as
    | {
        manga_nsfw: number;
        manga_age_confirmed_at: number | null;
        manga_jm_writeback: number;
        manga_jm_history_sync: number;
        manga_jm_image_shunt: number;
        manga_jm_api_origin: string;
      }
    | undefined;
  return {
    enabled: row?.manga_nsfw === 1,
    ageConfirmedAt: row?.manga_age_confirmed_at ?? null,
    writeback: row?.manga_jm_writeback === 1,
    historySync: row?.manga_jm_history_sync === 1,
    imageShunt:
      row && row.manga_jm_image_shunt >= 1 && row.manga_jm_image_shunt <= 4
        ? row.manga_jm_image_shunt
        : 1,
    apiOrigin: typeof row?.manga_jm_api_origin === 'string' ? row.manga_jm_api_origin : '',
  };
}

export function updateMangaSettings(
  db: DatabaseSync,
  userId: number,
  changes: {
    enabled?: boolean;
    ageConfirmedAt?: number;
    writeback?: boolean;
    historySync?: boolean;
    imageShunt?: number;
    apiOrigin?: string;
  },
): void {
  const sets: string[] = [];
  const values: (number | string | null)[] = [];
  if (changes.enabled !== undefined) {
    sets.push('manga_nsfw = ?');
    values.push(changes.enabled ? 1 : 0);
  }
  if (changes.ageConfirmedAt !== undefined) {
    sets.push('manga_age_confirmed_at = ?');
    values.push(changes.ageConfirmedAt);
  }
  if (changes.writeback !== undefined) {
    sets.push('manga_jm_writeback = ?');
    values.push(changes.writeback ? 1 : 0);
  }
  if (changes.historySync !== undefined) {
    sets.push('manga_jm_history_sync = ?');
    values.push(changes.historySync ? 1 : 0);
  }
  if (changes.imageShunt !== undefined) {
    sets.push('manga_jm_image_shunt = ?');
    values.push(changes.imageShunt);
  }
  if (changes.apiOrigin !== undefined) {
    sets.push('manga_jm_api_origin = ?');
    values.push(changes.apiOrigin);
  }
  if (!sets.length) return;
  sets.push('updated_at = ?');
  values.push(Date.now());
  values.push(userId);
  db.prepare(`UPDATE users SET ${sets.join(', ')} WHERE id = ?`).run(...values);
}
