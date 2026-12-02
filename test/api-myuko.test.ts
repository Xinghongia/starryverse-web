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

async function setup() {
  const admin = await api('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username: 'admin', password: 'admin12345' }),
  });
  const adminCookie = admin.cookie;
  const adminCsrf = String(admin.body.csrfToken ?? '');
  const invites = await api('/api/admin/invites', {
    method: 'POST',
    cookie: adminCookie,
    csrf: adminCsrf,
    body: JSON.stringify({ count: 2, expiresInDays: 7 }),
  });
  const codes = (invites.body.items as { code: string }[]).map(
    (item) => item.code,
  );
  const userA = await api('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      username: 'myukoa',
      password: 'myukoa12345',
      inviteCode: codes[0],
    }),
  });
  const userB = await api('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      username: 'myukob',
      password: 'myukob12345',
      inviteCode: codes[1],
    }),
  });
  return {
    adminCookie,
    userA: {
      cookie: userA.cookie,
      csrf: String(userA.body.csrfToken ?? ''),
      id: (userA.body.user as { id: number }).id,
    },
    userB: {
      cookie: userB.cookie,
      csrf: String(userB.body.csrfToken ?? ''),
    },
  };
}

const session = {
  token: 'upstream-token',
  refreshToken: 'upstream-refresh',
  expireTime: Date.now() + 86_400_000,
  refreshExpireTime: Date.now() + 172_800_000,
  userId: 'up-1',
  nickname: '上游账号',
  avatar: '',
  email: '',
};

beforeEach(async () => {
  tempDir = mkdtempSync(path.join(tmpdir(), 'anime-republic-myuko-api-'));
  process.env.APP_DB_PATH = path.join(tempDir, 'app.sqlite');
  process.env.APP_SECRET = 'test-secret-'.padEnd(32, 'm');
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

describe('动漫共和国绑定与收藏镜像', () => {
  it('加密保存会话、防止重复绑定、收藏镜像和解除绑定', async () => {
    const { adminCookie, userA, userB } = await setup();

    const noCsrf = await api('/api/myuko/link', {
      method: 'PUT',
      cookie: userA.cookie,
      body: JSON.stringify({ session, device: { deviceId: 'dev-1' } }),
    });
    expect(noCsrf.response.status).toBe(403);

    const linked = await api('/api/myuko/link', {
      method: 'PUT',
      cookie: userA.cookie,
      csrf: userA.csrf,
      body: JSON.stringify({
        session,
        device: { deviceId: 'dev-1', negotiatedDeviceId: 'dev-2' },
      }),
    });
    expect(linked.response.status).toBe(200);
    expect(linked.body.myuko).toMatchObject({
      status: 'linked',
      upstreamUserId: 'up-1',
    });

    const meAfterLink = await api('/api/auth/me', { cookie: userA.cookie });
    expect(meAfterLink.body.myuko).toMatchObject({
      status: 'linked',
      upstreamUserId: 'up-1',
    });

    const restored = await api('/api/myuko/session', { cookie: userA.cookie });
    expect(restored.response.status).toBe(200);
    expect(restored.body.session).toMatchObject({ token: 'upstream-token' });
    expect(restored.body.device).toMatchObject({ deviceId: 'dev-1' });

    const updatedSession = { ...session, token: 'upstream-token-2' };
    const update = await api('/api/myuko/session', {
      method: 'PUT',
      cookie: userA.cookie,
      csrf: userA.csrf,
      body: JSON.stringify({
        session: updatedSession,
        device: { deviceId: 'dev-1', negotiatedDeviceId: 'dev-2' },
      }),
    });
    expect(update.response.status).toBe(200);
    const restoredAgain = await api('/api/myuko/session', {
      cookie: userA.cookie,
    });
    expect(restoredAgain.body.session).toMatchObject({
      token: 'upstream-token-2',
    });

    const wrongUser = await api('/api/myuko/session', {
      method: 'PUT',
      cookie: userA.cookie,
      csrf: userA.csrf,
      body: JSON.stringify({
        session: { ...session, userId: 'up-other' },
      }),
    });
    expect(wrongUser.response.status).toBe(409);
    expect(wrongUser.body.error).toBe('myuko_session_user_mismatch');

    const conflict = await api('/api/myuko/link', {
      method: 'PUT',
      cookie: userB.cookie,
      csrf: userB.csrf,
      body: JSON.stringify({ session }),
    });
    expect(conflict.response.status).toBe(409);
    expect(conflict.body.error).toBe('myuko_already_linked');

    const mirror = await api('/api/myuko/favorites-mirror', {
      method: 'PUT',
      cookie: userA.cookie,
      csrf: userA.csrf,
      body: JSON.stringify({
        complete: true,
        items: [
          {
            videoId: 'v1',
            videoName: '收藏一',
            coverUrl: '',
            createdAt: Date.now(),
          },
          {
            videoId: 'v2',
            videoName: '收藏二',
            coverUrl: '',
            createdAt: Date.now(),
          },
        ],
      }),
    });
    expect(mirror.response.status).toBe(200);
    expect(mirror.body.count).toBe(2);

    const adminFavorites = await api(
      `/api/admin/users/${userA.id}/collections?kind=anime_favorites`,
      { cookie: adminCookie },
    );
    expect(
      (adminFavorites.body.items as { key: string }[]).map((item) => item.key),
    ).toEqual(expect.arrayContaining(['v1', 'v2']));

    const partial = await api('/api/myuko/favorites-mirror', {
      method: 'PUT',
      cookie: userA.cookie,
      csrf: userA.csrf,
      body: JSON.stringify({
        complete: false,
        items: [
          {
            videoId: 'v1',
            videoName: '收藏一',
            coverUrl: '',
            createdAt: Date.now(),
          },
        ],
      }),
    });
    expect(partial.response.status).toBe(200);
    const stillTwo = await api(
      `/api/admin/users/${userA.id}/collections?kind=anime_favorites`,
      { cookie: adminCookie },
    );
    expect((stillTwo.body.items as unknown[]).length).toBe(2);

    const complete = await api('/api/myuko/favorites-mirror', {
      method: 'PUT',
      cookie: userA.cookie,
      csrf: userA.csrf,
      body: JSON.stringify({
        complete: true,
        items: [
          {
            videoId: 'v1',
            videoName: '收藏一',
            coverUrl: '',
            createdAt: Date.now(),
          },
        ],
      }),
    });
    expect(complete.response.status).toBe(200);
    const one = await api(
      `/api/admin/users/${userA.id}/collections?kind=anime_favorites`,
      { cookie: adminCookie },
    );
    expect((one.body.items as unknown[]).length).toBe(1);

    const needsRelogin = await api('/api/myuko/link/status', {
      method: 'PUT',
      cookie: userA.cookie,
      csrf: userA.csrf,
    });
    expect(needsRelogin.response.status).toBe(200);
    const me = await api('/api/auth/me', { cookie: userA.cookie });
    expect(me.body.myuko).toMatchObject({ status: 'needs_relogin' });

    const unlink = await api('/api/myuko/link', {
      method: 'DELETE',
      cookie: userA.cookie,
      csrf: userA.csrf,
    });
    expect(unlink.response.status).toBe(200);
    expect(unlink.body.myuko).toMatchObject({ status: 'none' });
    const noSession = await api('/api/myuko/session', {
      cookie: userA.cookie,
    });
    expect(noSession.response.status).toBe(404);
  });

  it('保存、取消和换绑时清理上游账号密码', async () => {
    const { userA } = await setup();
    await api('/api/myuko/link', {
      method: 'PUT',
      cookie: userA.cookie,
      csrf: userA.csrf,
      body: JSON.stringify({ session }),
    });

    const saved = await api('/api/myuko/credentials', {
      method: 'PUT',
      cookie: userA.cookie,
      csrf: userA.csrf,
      body: JSON.stringify({
        account: 'myuko-user@example.com',
        password: 'myuko-pass-123',
        save: true,
      }),
    });
    expect(saved.response.status).toBe(200);
    expect(saved.body.saved).toBe(true);
    const row = getDatabase()
      .prepare(
        `SELECT credentials_enc FROM upstream_credentials
          WHERE user_id = ? AND provider = 'myuko'`,
      )
      .get(userA.id) as { credentials_enc: string } | undefined;
    expect(row?.credentials_enc).toBeTruthy();
    expect(row?.credentials_enc).not.toContain('myuko-user@example.com');
    expect(row?.credentials_enc).not.toContain('myuko-pass-123');

    const me = await api('/api/auth/me', { cookie: userA.cookie });
    expect(me.body.myuko).toMatchObject({ credentialsSaved: true });

    const removed = await api('/api/myuko/credentials', {
      method: 'PUT',
      cookie: userA.cookie,
      csrf: userA.csrf,
      body: JSON.stringify({ save: false }),
    });
    expect(removed.body.saved).toBe(false);
    const afterRemove = getDatabase()
      .prepare(
        `SELECT 1 AS ok FROM upstream_credentials
          WHERE user_id = ? AND provider = 'myuko'`,
      )
      .get(userA.id);
    expect(afterRemove).toBeUndefined();

    await api('/api/myuko/credentials', {
      method: 'PUT',
      cookie: userA.cookie,
      csrf: userA.csrf,
      body: JSON.stringify({
        account: 'myuko-user@example.com',
        password: 'myuko-pass-123',
        save: true,
      }),
    });
    const switched = await api('/api/myuko/link', {
      method: 'PUT',
      cookie: userA.cookie,
      csrf: userA.csrf,
      body: JSON.stringify({
        session: { ...session, userId: 'up-2', token: 'upstream-token-2' },
      }),
    });
    expect(switched.response.status).toBe(200);
    const afterSwitch = getDatabase()
      .prepare(
        `SELECT 1 AS ok FROM upstream_credentials
          WHERE user_id = ? AND provider = 'myuko'`,
      )
      .get(userA.id);
    expect(afterSwitch).toBeUndefined();

    await api('/api/myuko/credentials', {
      method: 'PUT',
      cookie: userA.cookie,
      csrf: userA.csrf,
      body: JSON.stringify({
        account: 'myuko-user@example.com',
        password: 'myuko-pass-123',
        save: true,
      }),
    });
    await api('/api/myuko/link', {
      method: 'DELETE',
      cookie: userA.cookie,
      csrf: userA.csrf,
    });
    const afterUnlink = getDatabase()
      .prepare(
        `SELECT 1 AS ok FROM upstream_credentials
          WHERE user_id = ? AND provider = 'myuko'`,
      )
      .get(userA.id);
    expect(afterUnlink).toBeUndefined();
  });
});
