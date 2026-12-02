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
import { setGalgameFetcherForTests } from '../server/galgame/client.js';
import { applyOutboundProxy } from '../server/net/outbound.js';

let server: Server | null = null;
let base = '';
let tempDir = '';
let cookie = '';
let csrf = '';

function json(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
}

function installFetcher(): void {
  setGalgameFetcherForTests(async (input) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith('/works/1/resources')) {
      return json({ object: 'list', items: [], total: 0 });
    }
    if (url.pathname.endsWith('/works/1')) {
      return json({
        object: 'work',
        id: '1',
        display_name: 'NSFW Work',
        is_nsfw: true,
      });
    }
    if (url.pathname.includes('/galgame-resources/9/downloads')) {
      return json({ download_urls: ['https://example.com/a'] });
    }
    if (url.pathname.endsWith('/galgame-resources/9')) {
      return json({
        object: 'galgame_resource',
        id: '9',
        work: { id: '1', display_name: 'NSFW Work', is_nsfw: true },
      });
    }
    return json({ object: 'list', items: [], total: 0 });
  });
}

async function api(
  pathname: string,
  init: RequestInit & { csrf?: string; guest?: boolean } = {},
): Promise<{ response: Response; body: Record<string, unknown> }> {
  const headers = new Headers(init.headers);
  headers.set('origin', base);
  if (!init.guest && cookie) headers.set('cookie', cookie);
  if (!init.guest && init.csrf) headers.set('x-csrf-token', init.csrf);
  if (init.body) headers.set('content-type', 'application/json');
  const response = await fetch(`${base}${pathname}`, { ...init, headers });
  const body = (await response.json().catch(() => ({}))) as Record<
    string,
    unknown
  >;
  return { response, body };
}

beforeEach(async () => {
  tempDir = mkdtempSync(path.join(tmpdir(), 'anime-republic-galgame-gate-'));
  process.env.APP_DB_PATH = path.join(tempDir, 'app.sqlite');
  process.env.APP_SECRET = 'test-secret-'.padEnd(32, 'g');
  process.env.ADMIN_USERNAME = 'admin';
  process.env.ADMIN_PASSWORD = 'admin12345';
  resetSecretCacheForTests();
  resetRateLimitsForTests();
  applyOutboundProxy('');
  closeDatabase();
  await ensureAdminUser(getDatabase());
  installFetcher();
  server = createServer((req, res) => {
    void handleApi(req, res);
  });
  await new Promise<void>((resolve) => {
    server!.listen(0, '127.0.0.1', () => resolve());
  });
  const address = server.address() as AddressInfo;
  base = `http://127.0.0.1:${address.port}`;

  const login = await fetch(`${base}/api/auth/login`, {
    method: 'POST',
    headers: { origin: base, 'content-type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'admin12345' }),
  });
  cookie =
    typeof login.headers.getSetCookie === 'function'
      ? login.headers.getSetCookie()[0]?.split(';')[0] ?? ''
      : '';
  const loginBody = (await login.json()) as { csrfToken?: string };
  csrf = loginBody.csrfToken ?? '';
});

afterEach(async () => {
  setGalgameFetcherForTests(null);
  resetRateLimitsForTests();
  applyOutboundProxy('');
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

describe('Galgame 18+ 设置', () => {
  it('迁移包含 galgame 字段', () => {
    const db = getDatabase();
    const version = db
      .prepare('SELECT MAX(version) AS version FROM schema_migrations')
      .get() as { version: number };
    expect(version.version).toBe(9);
    const columns = db.prepare('PRAGMA table_info(users)').all() as {
      name: string;
    }[];
    expect(columns.map((column) => column.name)).toContain('galgame_nsfw');
    expect(columns.map((column) => column.name)).toContain(
      'galgame_age_confirmed_at',
    );
  });

  it('游客不能修改设置，登录后必须确认年龄', async () => {
    const guest = await api('/api/galgame/settings', {
      method: 'POST',
      guest: true,
      body: JSON.stringify({ enabled: true, ageConfirmed: true }),
    });
    expect(guest.response.status).toBe(401);

    const noAge = await api('/api/galgame/settings', {
      method: 'POST',
      csrf,
      body: JSON.stringify({ enabled: true }),
    });
    expect(noAge.response.status).toBe(400);
    expect(noAge.body.error).toBe('age_required');

    const enabled = await api('/api/galgame/settings', {
      method: 'POST',
      csrf,
      body: JSON.stringify({ enabled: true, ageConfirmed: true }),
    });
    expect(enabled.response.status).toBe(200);
    expect(
      (enabled.body.galgame as { enabled: boolean }).enabled,
    ).toBe(true);

    const me = await api('/api/auth/me');
    expect(
      (me.body.galgame as { enabled: boolean }).enabled,
    ).toBe(true);

    const disabled = await api('/api/galgame/settings', {
      method: 'POST',
      csrf,
      body: JSON.stringify({ enabled: false }),
    });
    expect(disabled.response.status).toBe(200);
    expect(
      (disabled.body.galgame as { enabled: boolean }).enabled,
    ).toBe(false);
  });
});

describe('Galgame NSFW 门禁', () => {
  it('游客看不到 NSFW 作品详情，开启后放行', async () => {
    const guest = await api('/api/galgame/works/1', { guest: true });
    expect(guest.response.status).toBe(403);
    expect(guest.body.error).toBe('galgame_nsfw_required');

    await api('/api/galgame/settings', {
      method: 'POST',
      csrf,
      body: JSON.stringify({ enabled: true, ageConfirmed: true }),
    });

    const enabled = await api('/api/galgame/works/1');
    expect(enabled.response.status).toBe(200);
    expect(enabled.body.is_nsfw).toBe(true);
  });

  it('游客不能获取 NSFW 资源的下载链接', async () => {
    const guest = await api('/api/galgame/resources/9/download', {
      method: 'POST',
      guest: true,
    });
    expect(guest.response.status).toBe(403);
    expect(guest.body.error).toBe('galgame_nsfw_required');

    await api('/api/galgame/settings', {
      method: 'POST',
      csrf,
      body: JSON.stringify({ enabled: true, ageConfirmed: true }),
    });

    const enabled = await api('/api/galgame/resources/9/download', {
      method: 'POST',
    });
    expect(enabled.response.status).toBe(200);
  });
});
