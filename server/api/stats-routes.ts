import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import {
  addStatsDays,
  getAdminStats,
  getUserStats,
  isStatsDay,
  isStatsModule,
  normalizeStatsRange,
  pushStats,
  statsToday,
  type StatsPushDay,
  type StatsPushDayModule,
  type StatsPushDayWork,
  type StatsPushPayload,
} from '../db/repositories/stats.js';
import { methodNotAllowed, sendJson } from '../http/respond.js';
import {
  ApiError,
  assertCsrf,
  assertSameOrigin,
  readBody,
  requireAdmin,
  requireUser,
} from './http.js';

const MAX_PUSH_DAYS = 31;
const MAX_WORKS_PER_DAY = 200;
const DEVICE_ID_PATTERN = /^[A-Za-z0-9-]{8,64}$/;
const MAX_FUTURE_DAYS = 1;
const MAX_PAST_DAYS = 1095;

function asRecord(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new ApiError(400, 'invalid_stats', '统计数据格式不正确');
  }
  return value as Record<string, unknown>;
}

function parseModule(value: unknown): StatsPushDayModule {
  const record = asRecord(value);
  const module = record.module;
  if (!isStatsModule(module)) {
    throw new ApiError(400, 'invalid_module', '统计模块不正确');
  }
  const seconds = Number(record.seconds);
  if (!Number.isFinite(seconds) || seconds < 0 || seconds > 86_400) {
    throw new ApiError(400, 'invalid_seconds', '统计时长不正确');
  }
  let hours = Array.from({ length: 24 }, () => 0);
  if (record.hours !== undefined) {
    if (!Array.isArray(record.hours) || record.hours.length !== 24) {
      throw new ApiError(400, 'invalid_hours', '时段统计格式不正确');
    }
    hours = record.hours.map((item) => {
      const hourValue = Number(item);
      if (
        !Number.isFinite(hourValue) ||
        hourValue < 0 ||
        hourValue > 3600
      ) {
        throw new ApiError(400, 'invalid_hours', '时段统计格式不正确');
      }
      return Math.round(hourValue);
    });
  }
  return { module, seconds: Math.round(seconds), hours };
}

function parseWork(value: unknown): StatsPushDayWork {
  const record = asRecord(value);
  const module = record.module;
  if (!isStatsModule(module)) {
    throw new ApiError(400, 'invalid_module', '统计模块不正确');
  }
  const workId =
    typeof record.workId === 'string' ? record.workId.trim() : '';
  if (!workId || workId.length > 64) {
    throw new ApiError(400, 'invalid_work', '作品编号不正确');
  }
  const seconds = Number(record.seconds);
  if (!Number.isFinite(seconds) || seconds < 0 || seconds > 86_400) {
    throw new ApiError(400, 'invalid_seconds', '作品时长不正确');
  }
  return {
    module,
    workId,
    seconds: Math.round(seconds),
    title:
      typeof record.title === 'string' ? record.title.slice(0, 120) : '',
    cover:
      typeof record.cover === 'string' ? record.cover.slice(0, 500) : '',
  };
}

function parseDay(value: unknown, today: string): StatsPushDay {
  const record = asRecord(value);
  const day = record.day;
  if (!isStatsDay(day)) {
    throw new ApiError(400, 'invalid_day', '统计日期不正确');
  }
  if (
    day < addStatsDays(today, -MAX_PAST_DAYS) ||
    day > addStatsDays(today, MAX_FUTURE_DAYS)
  ) {
    throw new ApiError(400, 'day_out_of_range', '统计日期超出范围');
  }
  const rawModules = record.modules === undefined ? [] : record.modules;
  if (!Array.isArray(rawModules) || rawModules.length > 7) {
    throw new ApiError(400, 'invalid_modules', '模块统计格式不正确');
  }
  const rawWorks = record.works === undefined ? [] : record.works;
  if (!Array.isArray(rawWorks) || rawWorks.length > MAX_WORKS_PER_DAY) {
    throw new ApiError(400, 'invalid_works', '作品统计格式不正确');
  }
  return {
    day,
    modules: rawModules.map(parseModule),
    works: rawWorks.map(parseWork),
  };
}

function parsePushPayload(
  body: Record<string, unknown>,
  today: string,
): StatsPushPayload {
  const deviceId =
    typeof body.deviceId === 'string' ? body.deviceId.trim() : '';
  if (!DEVICE_ID_PATTERN.test(deviceId)) {
    throw new ApiError(400, 'invalid_device', '设备编号不正确');
  }
  if (!Array.isArray(body.days) || body.days.length === 0) {
    throw new ApiError(400, 'invalid_days', '统计日期不能为空');
  }
  if (body.days.length > MAX_PUSH_DAYS) {
    throw new ApiError(400, 'too_many_days', '一次推送的天数太多');
  }
  return {
    deviceId,
    days: body.days.map((item) => parseDay(item, today)),
  };
}

export async function handleStatsRoutes(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  db: DatabaseSync,
): Promise<boolean> {
  if (url.pathname === '/api/stats/push') {
    const method = (req.method ?? 'GET').toUpperCase();
    if (method !== 'POST') {
      methodNotAllowed(res, 'POST');
      return true;
    }
    assertSameOrigin(req);
    const session = requireUser(req, db);
    assertCsrf(req, session.session);
    const body = await readBody(req, 256 * 1024);
    const payload = parsePushPayload(body, statsToday());
    const updated = pushStats(db, session.user.id, payload);
    sendJson(res, 200, { ok: true, updated });
    return true;
  }

  if (url.pathname === '/api/stats/summary') {
    if ((req.method ?? 'GET').toUpperCase() !== 'GET') {
      methodNotAllowed(res, 'GET');
      return true;
    }
    const session = requireUser(req, db);
    const range = normalizeStatsRange(
      url.searchParams.get('from'),
      url.searchParams.get('to'),
    );
    const todayParam = url.searchParams.get('today');
    const today = isStatsDay(todayParam) ? todayParam : statsToday();
    sendJson(
      res,
      200,
      getUserStats(db, session.user.id, range.from, range.to, today),
    );
    return true;
  }

  if (url.pathname === '/api/admin/stats') {
    if ((req.method ?? 'GET').toUpperCase() !== 'GET') {
      methodNotAllowed(res, 'GET');
      return true;
    }
    requireAdmin(req, db);
    const range = normalizeStatsRange(
      url.searchParams.get('from'),
      url.searchParams.get('to'),
    );
    sendJson(res, 200, getAdminStats(db, range.from, range.to));
    return true;
  }

  return false;
}
