import { createServer, type Server } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { handleApi } from '../server/api/routes.js';
import { resetSecretCacheForTests } from '../server/auth/crypto.js';
import { resetRateLimitsForTests } from '../server/auth/rate-limit.js';
import { ensureAdminUser } from '../server/db/bootstrap.js';
import { closeDatabase, getDatabase } from '../server/db/database.js';
import {
  addStatsDays,
  statsToday,
} from '../server/db/repositories/stats.js';

let server: Server | null = null;
let base = '';
let tempDir = '';

function cookieFrom(response: Response): string {
  const values =
    typeof response.headers.getSetCookie === 'function'
      ? response.headers.getSetCookie()
      : [];
  return values[0]?.split(';')[0] ?? '';
}

async function api(
  pathname: string,
  init: RequestInit & { cookie?: string; csrf?: string } = {},
): Promise<{ response: Response; body: Record<string, unknown>; cookie: string }> {
  const headers = new Headers(init.headers);
  headers.set('origin', base);
  if (init.cookie) headers.set('cookie', init.cookie);
  if (init.csrf) headers.set('x-csrf-token', init.csrf);
  if (init.body && !headers.has('content-type')) {
    headers.set('content-type', 'application/json');
  }
  const response = await fetch(`${base}${pathname}`, { ...init, headers });
  const body = (await response.json().catch(() => ({}))) as Record<
    string,
    unknown
  >;
  return { response, body, cookie: cookieFrom(response) };
}

async function setupUser(): Promise<{
  adminCookie: string;
  adminCsrf: string;
  userCookie: string;
  userCsrf: string;
  userId: number;
}> {
  const admin = await api('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username: 'admin', password: 'admin12345' }),
  });
  const adminCookie = admin.cookie;
  const adminCsrf = String(admin.body.csrfToken ?? '');
  const invite = await api('/api/admin/invites', {
    method: 'POST',
    cookie: adminCookie,
    csrf: adminCsrf,
    body: JSON.stringify({ count: 1, expiresInDays: 7 }),
  });
  const code = (invite.body.items as { code: string }[])[0]!.code;
  const registered = await api('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      username: 'statsuser',
      nickname: '统计用户',
      password: 'statsuser12345',
      inviteCode: code,
    }),
  });
  return {
    adminCookie,
    adminCsrf,
    userCookie: registered.cookie,
    userCsrf: String(registered.body.csrfToken ?? ''),
    userId: (registered.body.user as { id: number }).id,
  };
}

function pushBody(
  deviceId: string,
  day: string,
  seconds: number,
  module = 'anime',
): Record<string, unknown> {
  return {
    deviceId,
    days: [
      {
        day,
        modules: [
          {
            module,
            seconds,
            hours: Array.from({ length: 24 }, (_, index) =>
              index === 12 ? Math.min(3600, seconds) : 0,
            ),
          },
        ],
        works: [
          {
            module,
            workId: `${module}-work`,
            seconds,
            title: '测试作品',
            cover: 'https://example.com/a.jpg',
          },
        ],
      },
    ],
  };
}

beforeEach(async () => {
  tempDir = mkdtempSync(path.join(tmpdir(), 'anime-republic-stats-api-'));
  process.env.APP_DB_PATH = path.join(tempDir, 'app.sqlite');
  process.env.APP_SECRET = 'test-secret-'.padEnd(32, 's');
  process.env.ADMIN_USERNAME = 'admin';
  process.env.ADMIN_PASSWORD = 'admin12345';
  resetSecretCacheForTests();
  resetRateLimitsForTests();
  closeDatabase();
  await ensureAdminUser(getDatabase());
  server = createServer((req, res) => {
    void handleApi(req, res);
  });
  await new Promise<void>((resolve) => {
    server!.listen(0, '127.0.0.1', () => resolve());
  });
  const address = server.address() as AddressInfo;
  base = `http://127.0.0.1:${address.port}`;
});

afterEach(async () => {
  if (server) {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) => {
      server!.close((error) => (error ? reject(error) : resolve()));
    });
    server = null;
  }
  closeDatabase();
  rmSync(tempDir, { recursive: true, force: true });
  delete process.env.APP_DB_PATH;
  delete process.env.APP_SECRET;
  delete process.env.ADMIN_USERNAME;
  delete process.env.ADMIN_PASSWORD;
});

describe('统计 API', () => {
  it('推送幂等、按设备取 MAX、多设备求和，并返回 summary 与后台聚合', async () => {
    const { adminCookie, userCookie, userCsrf } = await setupUser();
    const today = statsToday();
    const from = addStatsDays(today, -6);

    const push = (deviceId: string, seconds: number) =>
      api('/api/stats/push', {
        method: 'POST',
        cookie: userCookie,
        csrf: userCsrf,
        body: JSON.stringify(pushBody(deviceId, today, seconds)),
      });

    const first = await push('device-a-1234', 600);
    expect(first.response.status).toBe(200);

    const summaryOne = await api(
      `/api/stats/summary?from=${from}&to=${today}&today=${today}`,
      { cookie: userCookie },
    );
    expect(summaryOne.response.status).toBe(200);
    expect(Number(summaryOne.body.totalSeconds)).toBe(600);
    expect(summaryOne.body.currentStreak).toBe(1);
    expect(
      (summaryOne.body.works as { title: string }[])[0].title,
    ).toBe('测试作品');
    expect(
      (summaryOne.body.moduleHours as { anime: number[] }).anime[12],
    ).toBe(600);

    // 同一设备重复推送同一绝对值，不重复累加。
    await push('device-a-1234', 600);
    const summarySame = await api(
      `/api/stats/summary?from=${from}&to=${today}&today=${today}`,
      { cookie: userCookie },
    );
    expect(Number(summarySame.body.totalSeconds)).toBe(600);

    // 同一设备增长到 900，取 MAX 而不是相加。
    await push('device-a-1234', 900);
    const summaryGrow = await api(
      `/api/stats/summary?from=${from}&to=${today}&today=${today}`,
      { cookie: userCookie },
    );
    expect(Number(summaryGrow.body.totalSeconds)).toBe(900);

    // 第二台设备相加。
    await push('device-b-5678', 300);
    const summaryMulti = await api(
      `/api/stats/summary?from=${from}&to=${today}&today=${today}`,
      { cookie: userCookie },
    );
    expect(Number(summaryMulti.body.totalSeconds)).toBe(1200);

    const adminStats = await api(
      `/api/admin/stats?from=${from}&to=${today}`,
      { cookie: adminCookie },
    );
    expect(adminStats.response.status).toBe(200);
    expect(Number(adminStats.body.totalSeconds)).toBe(1200);
    expect(Number(adminStats.body.activeUsers)).toBe(1);
    expect(Number(adminStats.body.previousTotalSeconds)).toBe(0);
    expect(Number(adminStats.body.previousActiveUsers)).toBe(0);
    expect(Number(adminStats.body.activeWorks)).toBe(1);
    expect(Number(adminStats.body.avgActiveDays)).toBe(1);
    expect(
      (adminStats.body.topWorks as { title: string }[])[0].title,
    ).toBe('测试作品');
    expect(
      (adminStats.body.topUsers as { activeDays: number }[])[0].activeDays,
    ).toBe(1);

    const forbidden = await api(
      `/api/admin/stats?from=${from}&to=${today}`,
      { cookie: userCookie },
    );
    expect(forbidden.response.status).toBe(403);
  });

  it('管理员可查看单个用户统计，普通用户被拒绝', async () => {
    const { adminCookie, userCookie, userCsrf, userId } = await setupUser();
    const today = statsToday();
    const from = addStatsDays(today, -6);

    await api('/api/stats/push', {
      method: 'POST',
      cookie: userCookie,
      csrf: userCsrf,
      body: JSON.stringify(pushBody('device-a-1234', today, 600)),
    });

    const stats = await api(
      `/api/admin/users/${userId}/stats?from=${from}&to=${today}`,
      { cookie: adminCookie },
    );
    expect(stats.response.status).toBe(200);
    expect(Number(stats.body.totalSeconds)).toBe(600);
    expect(
      (stats.body.works as { title: string }[])[0].title,
    ).toBe('测试作品');

    const forbidden = await api(
      `/api/admin/users/${userId}/stats?from=${from}&to=${today}`,
      { cookie: userCookie },
    );
    expect(forbidden.response.status).toBe(403);

    const missing = await api(
      `/api/admin/users/99999/stats?from=${from}&to=${today}`,
      { cookie: adminCookie },
    );
    expect(missing.response.status).toBe(404);
  });

  it('活跃日阈值与连续天数', async () => {
    const { userCookie, userCsrf } = await setupUser();
    const today = statsToday();
    const yesterday = addStatsDays(today, -1);
    const twoDaysAgo = addStatsDays(today, -2);

    const push = (day: string, seconds: number) =>
      api('/api/stats/push', {
        method: 'POST',
        cookie: userCookie,
        csrf: userCsrf,
        body: JSON.stringify(pushBody('device-a-1234', day, seconds)),
      });

    await push(today, 120);
    await push(yesterday, 120);
    await push(twoDaysAgo, 30);

    const summary = await api(
      `/api/stats/summary?from=${twoDaysAgo}&to=${today}&today=${today}`,
      { cookie: userCookie },
    );
    expect(Number(summary.body.activeDays)).toBe(2);
    expect(summary.body.currentStreak).toBe(2);
    expect(summary.body.longestStreak).toBe(2);
    expect(
      (summary.body.moduleHours as { anime: number[] }).anime[12],
    ).toBe(270);

    const oneDay = await api(
      `/api/stats/summary?from=${today}&to=${today}&today=${today}`,
      { cookie: userCookie },
    );
    expect(
      (oneDay.body.previousModules as { anime?: number }).anime,
    ).toBe(120);
  });

  it('校验设备、日期、模块和天数上限', async () => {
    const { userCookie, userCsrf } = await setupUser();
    const today = statsToday();
    const push = (body: unknown, csrf = true) =>
      api('/api/stats/push', {
        method: 'POST',
        cookie: userCookie,
        csrf: csrf ? userCsrf : undefined,
        body: JSON.stringify(body),
      });

    expect(
      (await push({ deviceId: 'bad', days: [] })).response.status,
    ).toBe(400);
    expect(
      (await push({ deviceId: 'device-a-1234', days: [] })).response.status,
    ).toBe(400);
    expect(
      (
        await push({
          deviceId: 'device-a-1234',
          days: Array.from({ length: 32 }, () => ({
            day: today,
            modules: [],
            works: [],
          })),
        })
      ).response.status,
    ).toBe(400);
    expect(
      (
        await push({
          deviceId: 'device-a-1234',
          days: [
            {
              day: '2026-13-01',
              modules: [],
              works: [],
            },
          ],
        })
      ).response.status,
    ).toBe(400);
    expect(
      (
        await push({
          deviceId: 'device-a-1234',
          days: [
            {
              day: addStatsDays(today, 2),
              modules: [],
              works: [],
            },
          ],
        })
      ).response.status,
    ).toBe(400);
    expect(
      (
        await push({
          deviceId: 'device-a-1234',
          days: [
            {
              day: today,
              modules: [
                { module: 'unknown', seconds: 60, hours: [] },
              ],
              works: [],
            },
          ],
        })
      ).response.status,
    ).toBe(400);

    const noCsrf = await push(
      pushBody('device-a-1234', today, 60),
      false,
    );
    expect(noCsrf.response.status).toBe(403);
  });
});
