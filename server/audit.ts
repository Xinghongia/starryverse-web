import type { DatabaseSync } from 'node:sqlite';

export interface AuditInput {
  actorUserId?: number | null;
  actorUsername?: string;
  action: string;
  targetType?: string;
  targetId?: string | number | null;
  ip?: string;
  userAgent?: string;
  metadata?: Record<string, unknown>;
}

/** 只记录操作和账号信息；调用方不得把密码、token、密文放进 metadata。 */
export function writeAudit(db: DatabaseSync, input: AuditInput): void {
  let metadata = '{}';
  if (input.metadata) {
    try {
      metadata = JSON.stringify(input.metadata);
    } catch {
      metadata = '{}';
    }
    if (metadata.length > 4000) metadata = metadata.slice(0, 4000);
  }
  db.prepare(
    `INSERT INTO audit_logs
      (actor_user_id, actor_username, action, target_type, target_id,
       ip, user_agent, metadata_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    input.actorUserId ?? null,
    input.actorUsername ?? '',
    input.action,
    input.targetType ?? '',
    input.targetId === null || input.targetId === undefined
      ? ''
      : String(input.targetId),
    input.ip ?? '',
    (input.userAgent ?? '').slice(0, 300),
    metadata,
    Date.now(),
  );
}

export interface AuditLogRow {
  id: number;
  actor_user_id: number | null;
  actor_username: string;
  action: string;
  target_type: string;
  target_id: string;
  ip: string;
  user_agent: string;
  metadata_json: string;
  created_at: number;
}

export function listAuditLogs(
  db: DatabaseSync,
  options: {
    action: string;
    actor: string;
    query: string;
    from: number | null;
    to: number | null;
    page: number;
    pageSize: number;
  },
): { items: AuditLogRow[]; total: number; page: number; pageSize: number } {
  const clauses: string[] = [];
  const params: (string | number)[] = [];
  if (options.action) {
    clauses.push('action LIKE ?');
    params.push(`${options.action}%`);
  }
  if (options.actor.trim()) {
    const like = `%${options.actor.trim()}%`;
    clauses.push('(actor_username LIKE ? OR CAST(actor_user_id AS TEXT) = ?)');
    params.push(like, options.actor.trim());
  }
  if (options.query.trim()) {
    const like = `%${options.query.trim()}%`;
    clauses.push('(target_id LIKE ? OR target_type LIKE ? OR metadata_json LIKE ?)');
    params.push(like, like, like);
  }
  if (options.from !== null) {
    clauses.push('created_at >= ?');
    params.push(options.from);
  }
  if (options.to !== null) {
    clauses.push('created_at <= ?');
    params.push(options.to);
  }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const countRow = db
    .prepare(`SELECT COUNT(*) AS count FROM audit_logs ${where}`)
    .get(...params) as { count: number };
  const total = Number(countRow.count);
  const offset = (options.page - 1) * options.pageSize;
  const items = db
    .prepare(
      `SELECT * FROM audit_logs ${where}
       ORDER BY created_at DESC, id DESC
       LIMIT ? OFFSET ?`,
    )
    .all(...params, options.pageSize, offset) as unknown as AuditLogRow[];
  return { items, total, page: options.page, pageSize: options.pageSize };
}
