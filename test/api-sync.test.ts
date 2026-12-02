import { createServer, type Server } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { handleApi } from '../server/api/routes.js';
import { resetSecretCacheForTests } from '../server/auth/crypto.js';
import { resetRateLimitsForTests } from '../server/auth/rate-limit.js';
import { closeDatabase, getDatabase } from '../server/db/database.js';
import { ensureAdminUser } from '../server/db/bootstrap.js';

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
      username: 'syncuser',
      nickname: '同步用户',
      password: 'syncuser12345',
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

beforeEach(async () => {
  tempDir = mkdtempSync(path.join(tmpdir(), 'anime-republic-sync-api-'));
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

describe('云端同步 API', () => {
  it('推送、拉取、删除墓碑和旧数据防复活', async () => {
    const { adminCookie, userCookie, userCsrf, userId } = await setupUser();

    const unauthorized = await api('/api/sync', {
      method: 'POST',
      body: JSON.stringify({ since: 0, changes: [] }),
    });
    expect(unauthorized.response.status).toBe(401);

    const noCsrf = await api('/api/sync', {
      method: 'POST',
      cookie: userCookie,
      body: JSON.stringify({ since: 0, changes: [] }),
    });
    expect(noCsrf.response.status).toBe(403);

    const now = Date.now();
    const first = await api('/api/sync', {
      method: 'POST',
      cookie: userCookie,
      csrf: userCsrf,
      body: JSON.stringify({
        since: 0,
        changes: [
          {
            kind: 'shelf',
            key: 'novel:1',
            updatedAt: now,
            deleted: false,
            payload: { title: '测试书' },
          },
          {
            kind: 'novel_progress',
            key: 'book:1',
            updatedAt: now,
            deleted: false,
            payload: { bookTitle: '测试书', index: 3 },
          },
          {
            kind: 'audio_progress',
            key: 'audio:1',
            updatedAt: now,
            deleted: false,
            payload: {
              title: '测试听书',
              chapterId: 'c1',
              index: 2,
              position: 12.5,
            },
          },
        ],
      }),
    });
    expect(first.response.status).toBe(200);
    const firstItems = first.body.items as { key: string; seq: number }[];
    expect(firstItems).toHaveLength(3);
    const cursor = Number(first.body.cursor);
    expect(cursor).toBeGreaterThan(0);

    const adminCollections = await api(
      `/api/admin/users/${userId}/collections?kind=shelf`,
      { cookie: adminCookie },
    );
    expect(adminCollections.response.status).toBe(200);
    expect(
      (adminCollections.body.items as { payload: { title: string } }[])[0]
        ?.payload.title,
    ).toBe('测试书');

    const adminAudio = await api(
      `/api/admin/users/${userId}/collections?kind=audio_progress`,
      { cookie: adminCookie },
    );
    expect(adminAudio.response.status).toBe(200);
    expect(
      (adminAudio.body.items as { payload: { title: string } }[])[0]?.payload
        .title,
    ).toBe('测试听书');

    const adminAll = await api(
      `/api/admin/users/${userId}/collections?kind=all`,
      { cookie: adminCookie },
    );
    expect(adminAll.response.status).toBe(200);
    const results = adminAll.body.results as {
      kind: string;
      items: { key: string }[];
    }[];
    expect(results.map((result) => result.kind)).toEqual(
      expect.arrayContaining([
        'shelf',
        'novel_progress',
        'audio_progress',
        'anime_history',
        'anime_favorites',
      ]),
    );
    expect(
      results
        .find((result) => result.kind === 'audio_progress')
        ?.items.map((item) => item.key),
    ).toContain('audio:1');

    const nothing = await api('/api/sync', {
      method: 'POST',
      cookie: userCookie,
      csrf: userCsrf,
      body: JSON.stringify({ since: cursor, changes: [] }),
    });
    expect(nothing.response.status).toBe(200);
    expect(nothing.body.items).toHaveLength(0);

    const deletion = await api('/api/sync', {
      method: 'POST',
      cookie: userCookie,
      csrf: userCsrf,
      body: JSON.stringify({
        since: cursor,
        changes: [
          {
            kind: 'shelf',
            key: 'novel:1',
            updatedAt: now + 1000,
            deleted: true,
          },
        ],
      }),
    });
    expect(deletion.response.status).toBe(200);
    const deletionItems = deletion.body.items as { key: string; deleted: boolean }[];
    expect(deletionItems.find((item) => item.key === 'novel:1')?.deleted).toBe(
      true,
    );
    const deletionCursor = Number(deletion.body.cursor);

    const stale = await api('/api/sync', {
      method: 'POST',
      cookie: userCookie,
      csrf: userCsrf,
      body: JSON.stringify({
        since: deletionCursor,
        changes: [
          {
            kind: 'shelf',
            key: 'novel:1',
            updatedAt: now,
            deleted: false,
            payload: { title: '旧设备' },
          },
        ],
      }),
    });
    expect(stale.response.status).toBe(200);
    expect(stale.body.items).toHaveLength(0);

    const full = await api('/api/sync', {
      method: 'POST',
      cookie: userCookie,
      csrf: userCsrf,
      body: JSON.stringify({ since: 0, changes: [] }),
    });
    const shelf = (full.body.items as { key: string; deleted: boolean }[]).find(
      (item) => item.key === 'novel:1',
    );
    expect(shelf?.deleted).toBe(true);

    const invalid = await api('/api/sync', {
      method: 'POST',
      cookie: userCookie,
      csrf: userCsrf,
      body: JSON.stringify({
        since: 0,
        changes: [
          { kind: 'nope', key: 'x', updatedAt: now, deleted: false, payload: {} },
        ],
      }),
    });
    expect(invalid.response.status).toBe(400);
  });

  it('短剧历史和收藏可以同步并出现在后台', async () => {
    const { adminCookie, userCookie, userCsrf, userId } = await setupUser();
    const now = Date.now();
    const push = await api('/api/sync', {
      method: 'POST',
      cookie: userCookie,
      csrf: userCsrf,
      body: JSON.stringify({
        since: 0,
        changes: [
          {
            kind: 'drama_history',
            key: 'series:1',
            updatedAt: now,
            deleted: false,
            payload: {
              seriesId: 'series:1',
              kind: 'manju',
              title: '测试漫剧',
              cover: '',
              episodeIndex: 3,
              episodeCount: 20,
              vid: 'vid-4',
              position: 30,
              duration: 120,
              updatedAt: now,
            },
          },
          {
            kind: 'drama_favorites',
            key: 'series:1',
            updatedAt: now,
            deleted: false,
            payload: {
              seriesId: 'series:1',
              kind: 'manju',
              title: '测试漫剧',
              cover: '',
              episodeCount: 20,
              createdAt: now,
              updatedAt: now,
            },
          },
        ],
      }),
    });
    expect(push.response.status).toBe(200);
    expect(push.body.items).toHaveLength(2);

    const history = await api(
      `/api/admin/users/${userId}/collections?kind=drama_history`,
      { cookie: adminCookie },
    );
    expect(history.response.status).toBe(200);
    expect(
      (history.body.items as { payload: { title: string; kind: string } }[])[0]
        ?.payload,
    ).toMatchObject({ title: '测试漫剧', kind: 'manju' });

    const favorites = await api(
      `/api/admin/users/${userId}/collections?kind=drama_favorites`,
      { cookie: adminCookie },
    );
    expect(favorites.response.status).toBe(200);
    expect(
      (favorites.body.items as { payload: { title: string } }[])[0]?.payload
        .title,
    ).toBe('测试漫剧');

    const all = await api(
      `/api/admin/users/${userId}/collections?kind=all`,
      { cookie: adminCookie },
    );
    const kinds = (all.body.results as { kind: string }[]).map(
      (result) => result.kind,
    );
    expect(kinds).toEqual(
      expect.arrayContaining(['drama_history', 'drama_favorites']),
    );
  });
});
