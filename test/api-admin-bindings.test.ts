import { createServer, type Server } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { handleApi } from '../server/api/routes.js';
import { saveUpstreamCredentials } from '../server/api/upstream-credentials.js';
import { encryptJson, resetSecretCacheForTests } from '../server/auth/crypto.js';
import { resetRateLimitsForTests } from '../server/auth/rate-limit.js';
import { closeDatabase, getDatabase } from '../server/db/database.js';
import { ensureAdminUser } from '../server/db/bootstrap.js';
import { upsertJmLink } from '../server/db/repositories/jm.js';
import { upsertMyukoLink } from '../server/db/repositories/myuko.js';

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
): Promise<{
  response: Response;
  body: Record<string, unknown>;
  cookie: string;
}> {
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

async function adminLogin(): Promise<{ cookie: string; csrf: string }> {
  const login = await api('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username: 'admin', password: 'admin12345' }),
  });
  return {
    cookie: login.cookie,
    csrf: String(login.body.csrfToken ?? ''),
  };
}

async function createUser(
  admin: { cookie: string; csrf: string },
  username: string,
  password: string,
): Promise<number> {
  const created = await api('/api/admin/users', {
    method: 'POST',
    cookie: admin.cookie,
    csrf: admin.csrf,
    body: JSON.stringify({ username, password, role: 'user' }),
  });
  expect(created.response.status).toBe(201);
  return Number((created.body.user as { id: number }).id);
}

function seedBindings(userId: number): void {
  const db = getDatabase();
  const now = Date.now();
  const myukoSession = {
    token: 'myuko-token',
    refreshToken: 'myuko-refresh',
    expireTime: now + 86_400_000,
    refreshExpireTime: now + 172_800_000,
    userId: 'up-myuko-1',
    nickname: '上游账号',
    avatar: '',
    email: 'myuko@example.com',
  };
  upsertMyukoLink(db, {
    userId,
    sessionEnc: encryptJson(
      {
        session: myukoSession,
        device: { deviceId: 'device-1', negotiatedDeviceId: 'device-2' },
      },
      `user:${userId}:myuko`,
    ),
    upstreamUserId: 'up-myuko-1',
    nickname: '上游账号',
    avatar: '',
    expireTime: myukoSession.expireTime,
  });
  saveUpstreamCredentials(
    db,
    userId,
    'myuko',
    'myuko@example.com',
    'myuko-pass',
  );

  upsertJmLink(db, {
    userId,
    avsEnc: encryptJson(
      {
        cookies: { AVS: 'jm-avs', extra: 'jm-cookie' },
        origin: 'https://www.cdngwc.net',
      },
      `jm-link:${userId}`,
    ),
    origin: 'https://www.cdngwc.net',
    upstreamUserId: 'up-jm-1',
    username: 'jm-user',
    avatar: '',
    profile: null,
  });
  saveUpstreamCredentials(db, userId, 'jm', 'jm-user', 'jm-pass');
}

beforeEach(async () => {
  tempDir = mkdtempSync(path.join(tmpdir(), 'anime-republic-bindings-'));
  process.env.APP_DB_PATH = path.join(tempDir, 'app.sqlite');
  process.env.APP_SECRET = 'test-secret-'.padEnd(32, 'b');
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

describe('后台上游绑定与凭据查看', () => {
  it('详情只返回掩码，reveal 才解密并写审计', async () => {
    const admin = await adminLogin();
    const userId = await createUser(admin, 'bindinguser', 'bindingpass123');
    seedBindings(userId);

    const detail = await api(`/api/admin/users/${userId}`, {
      cookie: admin.cookie,
    });
    expect(detail.response.status).toBe(200);
    const bindings = detail.body.bindings as {
      myuko: Record<string, unknown>;
      jm: Record<string, unknown>;
    };
    expect(bindings.myuko).toMatchObject({
      linked: true,
      hasCredentials: true,
      hasSession: true,
    });
    expect(bindings.myuko.accountMasked).toContain('***');
    expect(bindings.jm).toMatchObject({
      linked: true,
      hasCredentials: true,
      hasSession: true,
    });
    expect(bindings.jm.accountMasked).toContain('***');
    const detailText = JSON.stringify(detail.body);
    expect(detailText).not.toContain('myuko-pass');
    expect(detailText).not.toContain('jm-pass');
    expect(detailText).not.toContain('myuko-token');
    expect(detailText).not.toContain('jm-avs');

    const myukoCredentials = await api(
      `/api/admin/users/${userId}/bindings/myuko/reveal`,
      {
        method: 'POST',
        cookie: admin.cookie,
        csrf: admin.csrf,
        body: JSON.stringify({ part: 'credentials' }),
      },
    );
    expect(myukoCredentials.response.status).toBe(200);
    expect(myukoCredentials.body).toMatchObject({
      account: 'myuko@example.com',
      password: 'myuko-pass',
    });
    expect(myukoCredentials.response.headers.get('cache-control')).toContain(
      'no-store',
    );

    const myukoSession = await api(
      `/api/admin/users/${userId}/bindings/myuko/reveal`,
      {
        method: 'POST',
        cookie: admin.cookie,
        csrf: admin.csrf,
        body: JSON.stringify({ part: 'session' }),
      },
    );
    expect(myukoSession.response.status).toBe(200);
    expect(myukoSession.body).toMatchObject({
      token: 'myuko-token',
      refreshToken: 'myuko-refresh',
      deviceId: 'device-1',
      negotiatedDeviceId: 'device-2',
    });

    const jmCredentials = await api(
      `/api/admin/users/${userId}/bindings/jm/reveal`,
      {
        method: 'POST',
        cookie: admin.cookie,
        csrf: admin.csrf,
        body: JSON.stringify({ part: 'credentials' }),
      },
    );
    expect(jmCredentials.body).toMatchObject({
      account: 'jm-user',
      password: 'jm-pass',
    });

    const jmSession = await api(
      `/api/admin/users/${userId}/bindings/jm/reveal`,
      {
        method: 'POST',
        cookie: admin.cookie,
        csrf: admin.csrf,
        body: JSON.stringify({ part: 'session' }),
      },
    );
    expect(jmSession.body).toMatchObject({
      origin: 'https://www.cdngwc.net',
    });
    expect((jmSession.body.cookies as Record<string, string>).AVS).toBe(
      'jm-avs',
    );

    const audits = getDatabase()
      .prepare(
        `SELECT metadata_json FROM audit_logs
          WHERE action = 'admin.binding_reveal'`,
      )
      .all() as { metadata_json: string }[];
    expect(audits.length).toBeGreaterThanOrEqual(4);
    const auditText = audits.map((row) => row.metadata_json).join(' ');
    expect(auditText).toContain('credentials');
    expect(auditText).not.toContain('myuko-pass');
    expect(auditText).not.toContain('jm-pass');
    expect(auditText).not.toContain('myuko-token');
  });

  it('缺 CSRF、非管理员、未保存凭据和未绑定都会拒绝', async () => {
    const admin = await adminLogin();
    const userId = await createUser(admin, 'bounduser', 'boundpass123');
    seedBindings(userId);

    const noCsrf = await api(
      `/api/admin/users/${userId}/bindings/myuko/reveal`,
      {
        method: 'POST',
        cookie: admin.cookie,
        body: JSON.stringify({ part: 'credentials' }),
      },
    );
    expect(noCsrf.response.status).toBe(403);

    const login = await api('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        username: 'bounduser',
        password: 'boundpass123',
      }),
    });
    const nonAdmin = await api(
      `/api/admin/users/${userId}/bindings/myuko/reveal`,
      {
        method: 'POST',
        cookie: login.cookie,
        csrf: String(login.body.csrfToken ?? ''),
        body: JSON.stringify({ part: 'credentials' }),
      },
    );
    expect(nonAdmin.response.status).toBe(403);

    const noCredUserId = await createUser(
      admin,
      'nocreds',
      'nocreds12345',
    );
    const db = getDatabase();
    upsertMyukoLink(db, {
      userId: noCredUserId,
      sessionEnc: encryptJson(
        { session: { token: 'x' }, device: {} },
        `user:${noCredUserId}:myuko`,
      ),
      upstreamUserId: 'up-no-creds',
      nickname: '',
      avatar: '',
      expireTime: 0,
    });
    const noCreds = await api(
      `/api/admin/users/${noCredUserId}/bindings/myuko/reveal`,
      {
        method: 'POST',
        cookie: admin.cookie,
        csrf: admin.csrf,
        body: JSON.stringify({ part: 'credentials' }),
      },
    );
    expect(noCreds.response.status).toBe(404);
    expect(noCreds.body.error).toBe('credentials_not_saved');

    const unlinkedId = await createUser(
      admin,
      'unlinked',
      'unlinked12345',
    );
    const unlinked = await api(
      `/api/admin/users/${unlinkedId}/bindings/jm/reveal`,
      {
        method: 'POST',
        cookie: admin.cookie,
        csrf: admin.csrf,
        body: JSON.stringify({ part: 'session' }),
      },
    );
    expect(unlinked.response.status).toBe(409);
    expect(unlinked.body.error).toBe('not_linked');
  });
});
