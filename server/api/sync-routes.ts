import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import { withTransaction } from '../db/database.js';
import {
  applyCollectionChange,
  enforceCollectionCaps,
  isCollectionKind,
  listCollectionChanges,
  purgeOldTombstones,
  type CollectionChange,
} from '../db/repositories/collections.js';
import { methodNotAllowed, sendJson } from '../http/respond.js';
import {
  ApiError,
  assertCsrf,
  assertSameOrigin,
  readBody,
  requireUser,
} from './http.js';

const MAX_CHANGES = 1000;
const MAX_KEY_LENGTH = 200;
const MAX_PAYLOAD_LENGTH = 16_384;
const MAX_FUTURE_SKEW = 5 * 60 * 1000;

function parseChange(value: unknown, now: number): CollectionChange {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new ApiError(400, 'invalid_change', '同步数据格式不正确');
  }
  const map = value as Record<string, unknown>;
  if (!isCollectionKind(map.kind)) {
    throw new ApiError(400, 'invalid_kind', '同步数据类型不正确');
  }
  const key = typeof map.key === 'string' ? map.key.trim() : '';
  if (!key || key.length > MAX_KEY_LENGTH) {
    throw new ApiError(400, 'invalid_key', '同步数据编号不正确');
  }
  const rawTime = typeof map.updatedAt === 'number' ? map.updatedAt : 0;
  if (!Number.isFinite(rawTime) || rawTime <= 0) {
    throw new ApiError(400, 'invalid_time', '同步数据时间不正确');
  }
  const updatedAt = Math.min(Math.trunc(rawTime), now + MAX_FUTURE_SKEW);
  const deleted = map.deleted === true;
  let payload: Record<string, unknown> | null = null;
  if (!deleted) {
    if (
      typeof map.payload !== 'object' ||
      map.payload === null ||
      Array.isArray(map.payload)
    ) {
      throw new ApiError(400, 'invalid_payload', '同步数据内容不正确');
    }
    payload = map.payload as Record<string, unknown>;
    if (JSON.stringify(payload).length > MAX_PAYLOAD_LENGTH) {
      throw new ApiError(400, 'payload_too_large', '单条同步数据太大');
    }
  }
  return { kind: map.kind, key, updatedAt, deleted, payload };
}

export async function handleSyncRoutes(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  db: DatabaseSync,
): Promise<boolean> {
  if (url.pathname !== '/api/sync') return false;
  const method = (req.method ?? 'GET').toUpperCase();
  if (method !== 'POST') {
    methodNotAllowed(res, 'POST');
    return true;
  }
  assertSameOrigin(req);
  const session = requireUser(req, db);
  assertCsrf(req, session.session);
  const body = await readBody(req, 256 * 1024);
  const rawChanges = Array.isArray(body.changes) ? body.changes : [];
  if (rawChanges.length > MAX_CHANGES) {
    throw new ApiError(400, 'too_many_changes', '一次同步的数据太多');
  }
  const since =
    typeof body.since === 'number' && Number.isFinite(body.since) && body.since > 0
      ? Math.trunc(body.since)
      : 0;
  const now = Date.now();
  const changes = rawChanges.map((value) => parseChange(value, now));

  withTransaction(db, () => {
    for (const change of changes) {
      applyCollectionChange(db, session.user.id, change);
    }
    enforceCollectionCaps(db, session.user.id, now);
    purgeOldTombstones(db, session.user.id, now);
  });

  const result = listCollectionChanges(db, session.user.id, since, 500);
  sendJson(res, 200, {
    items: result.items,
    cursor: result.cursor,
    hasMore: result.hasMore,
    serverTime: now,
  });
  return true;
}
