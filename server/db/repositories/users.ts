import type { DatabaseSync } from 'node:sqlite';

export type UserRole = 'admin' | 'user';
export type UserStatus = 'active' | 'disabled';

export interface UserRow {
  id: number;
  username: string;
  username_norm: string;
  nickname: string;
  password_hash: string;
  role: UserRole;
  status: UserStatus;
  must_change_password: number;
  created_at: number;
  updated_at: number;
  last_login_at: number | null;
  avatar_url: string;
  avatar_file_id: string;
  bio: string;
  last_login_ip: string;
  last_login_user_agent: string;
  manga_nsfw: number;
  manga_age_confirmed_at: number | null;
  manga_jm_writeback: number;
  manga_jm_history_sync: number;
  gallery_nsfw: number;
  gallery_age_confirmed_at: number | null;
  galgame_nsfw: number;
  galgame_age_confirmed_at: number | null;
}

export interface PublicUser {
  id: number;
  username: string;
  nickname: string;
  role: UserRole;
  status: UserStatus;
  mustChangePassword: boolean;
  createdAt: number;
  updatedAt: number;
  lastLoginAt: number | null;
  avatarUrl: string;
  bio: string;
  lastLoginIp: string;
  lastLoginUserAgent: string;
}

export interface CreateUserInput {
  username: string;
  usernameNorm: string;
  nickname: string;
  passwordHash: string;
  role?: UserRole;
  status?: UserStatus;
  mustChangePassword?: boolean;
}

export function toPublicUser(user: UserRow): PublicUser {
  return {
    id: user.id,
    username: user.username,
    nickname: user.nickname || user.username,
    role: user.role,
    status: user.status,
    mustChangePassword: user.must_change_password === 1,
    createdAt: user.created_at,
    updatedAt: user.updated_at,
    lastLoginAt: user.last_login_at,
    avatarUrl: user.avatar_url,
    bio: user.bio,
    lastLoginIp: user.last_login_ip,
    lastLoginUserAgent: user.last_login_user_agent,
  };
}

export function findUserById(
  db: DatabaseSync,
  id: number,
): UserRow | null {
  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  return (row as UserRow | undefined) ?? null;
}

export function findUserByUsernameNorm(
  db: DatabaseSync,
  usernameNorm: string,
): UserRow | null {
  const row = db
    .prepare('SELECT * FROM users WHERE username_norm = ?')
    .get(usernameNorm);
  return (row as UserRow | undefined) ?? null;
}

export function createUser(db: DatabaseSync, input: CreateUserInput): UserRow {
  const now = Date.now();
  const result = db
    .prepare(
      `INSERT INTO users
        (username, username_norm, nickname, password_hash, role, status,
         must_change_password, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      input.username,
      input.usernameNorm,
      input.nickname,
      input.passwordHash,
      input.role ?? 'user',
      input.status ?? 'active',
      input.mustChangePassword ? 1 : 0,
      now,
      now,
    );
  const id = Number(result.lastInsertRowid);
  const user = findUserById(db, id);
  if (!user) throw new Error('用户创建后读取失败');
  return user;
}

export function updateUserLogin(
  db: DatabaseSync,
  id: number,
  ip = '',
  userAgent = '',
  at = Date.now(),
): void {
  db.prepare(
    `UPDATE users
        SET last_login_at = ?, last_login_ip = ?,
            last_login_user_agent = ?, updated_at = ?
      WHERE id = ?`,
  ).run(at, ip, userAgent.slice(0, 300), at, id);
}

export interface UpdateUserProfileInput {
  username?: string;
  usernameNorm?: string;
  nickname?: string;
  bio?: string;
}

export function updateUserProfile(
  db: DatabaseSync,
  id: number,
  input: UpdateUserProfileInput,
): UserRow {
  const sets: string[] = [];
  const params: (string | number)[] = [];
  if (input.username !== undefined) {
    sets.push('username = ?');
    params.push(input.username);
  }
  if (input.usernameNorm !== undefined) {
    sets.push('username_norm = ?');
    params.push(input.usernameNorm);
  }
  if (input.nickname !== undefined) {
    sets.push('nickname = ?');
    params.push(input.nickname);
  }
  if (input.bio !== undefined) {
    sets.push('bio = ?');
    params.push(input.bio);
  }
  if (sets.length > 0) {
    sets.push('updated_at = ?');
    params.push(Date.now(), id);
    db.prepare(`UPDATE users SET ${sets.join(', ')} WHERE id = ?`).run(
      ...params,
    );
  }
  const user = findUserById(db, id);
  if (!user) throw new Error('用户不存在');
  return user;
}

export function updateUserAvatar(
  db: DatabaseSync,
  id: number,
  avatarUrl: string,
  avatarFileId: string,
): UserRow {
  db.prepare(
    `UPDATE users
        SET avatar_url = ?, avatar_file_id = ?, updated_at = ?
      WHERE id = ?`,
  ).run(avatarUrl, avatarFileId, Date.now(), id);
  const user = findUserById(db, id);
  if (!user) throw new Error('用户不存在');
  return user;
}

export function updateUserPassword(
  db: DatabaseSync,
  id: number,
  passwordHash: string,
  mustChangePassword = false,
): void {
  const now = Date.now();
  db.prepare(
    `UPDATE users
        SET password_hash = ?, must_change_password = ?, updated_at = ?
      WHERE id = ?`,
  ).run(passwordHash, mustChangePassword ? 1 : 0, now, id);
}

export function setUserRole(db: DatabaseSync, id: number, role: UserRole): void {
  db.prepare('UPDATE users SET role = ?, updated_at = ? WHERE id = ?').run(
    role,
    Date.now(),
    id,
  );
}

export function setUserStatus(
  db: DatabaseSync,
  id: number,
  status: UserStatus,
): void {
  db.prepare('UPDATE users SET status = ?, updated_at = ? WHERE id = ?').run(
    status,
    Date.now(),
    id,
  );
}

export function countUsers(db: DatabaseSync): number {
  const row = db.prepare('SELECT COUNT(*) AS count FROM users').get() as {
    count: number;
  };
  return Number(row.count);
}

export function countAdmins(db: DatabaseSync): number {
  const row = db
    .prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'admin' AND status = 'active'")
    .get() as { count: number };
  return Number(row.count);
}

export function countRecentUsers(db: DatabaseSync, since: number): number {
  const row = db
    .prepare('SELECT COUNT(*) AS count FROM users WHERE created_at >= ?')
    .get(since) as { count: number };
  return Number(row.count);
}

export interface UserListOptions {
  query: string;
  role: UserRole | 'all';
  status: UserStatus | 'all';
  page: number;
  pageSize: number;
}

export interface UserListResult {
  items: UserRow[];
  total: number;
  page: number;
  pageSize: number;
}

export function listUsers(
  db: DatabaseSync,
  options: UserListOptions,
): UserListResult {
  const clauses: string[] = [];
  const params: (string | number)[] = [];
  const query = options.query.trim().toLowerCase();
  if (query) {
    clauses.push('(username_norm LIKE ? OR nickname LIKE ? OR CAST(id AS TEXT) = ?)');
    params.push(`%${query}%`, `%${options.query.trim()}%`, options.query.trim());
  }
  if (options.role !== 'all') {
    clauses.push('role = ?');
    params.push(options.role);
  }
  if (options.status !== 'all') {
    clauses.push('status = ?');
    params.push(options.status);
  }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const countRow = db
    .prepare(`SELECT COUNT(*) AS count FROM users ${where}`)
    .get(...params) as { count: number };
  const total = Number(countRow.count);
  const offset = (options.page - 1) * options.pageSize;
  const items = db
    .prepare(
      `SELECT * FROM users ${where}
       ORDER BY created_at DESC, id DESC
       LIMIT ? OFFSET ?`,
    )
    .all(...params, options.pageSize, offset) as unknown as UserRow[];
  return { items, total, page: options.page, pageSize: options.pageSize };
}
