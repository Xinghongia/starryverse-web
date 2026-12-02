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
import { applyOutboundProxy } from '../server/net/outbound.js';
import { resetImagebedSettingsForTests } from '../server/imagebed-settings.js';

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
    body: JSON.stringify({ count: 1, expiresInDays: 7 }),
  });
  const code = (invites.body.items as { code: string }[])[0]?.code ?? '';
  const user = await api('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      username: 'galleryuser',
      password: 'gallery12345',
      inviteCode: code,
    }),
  });
  return {
    admin: { cookie: adminCookie, csrf: adminCsrf },
    user: {
      cookie: user.cookie,
      csrf: String(user.body.csrfToken ?? ''),
      id: (user.body.user as { id: number }).id,
    },
  };
}

beforeEach(async () => {
  tempDir = mkdtempSync(path.join(tmpdir(), 'anime-republic-gallery-api-'));
  process.env.APP_DB_PATH = path.join(tempDir, 'app.sqlite');
  process.env.APP_SECRET = 'test-secret-'.padEnd(32, 'g');
  process.env.ADMIN_USERNAME = 'admin';
  process.env.ADMIN_PASSWORD = 'admin12345';
  process.env.IMGBED_BASE = 'https://env.example.com';
  process.env.IMGBED_TOKEN = 'env-list-token';
  process.env.IMGBED_UPLOAD_TOKEN = 'env-upload-token';
  resetSecretCacheForTests();
  resetRateLimitsForTests();
  applyOutboundProxy('');
  resetImagebedSettingsForTests();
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
  applyOutboundProxy('');
  resetImagebedSettingsForTests();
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
  delete process.env.IMGBED_BASE;
  delete process.env.IMGBED_TOKEN;
  delete process.env.IMGBED_UPLOAD_TOKEN;
});

describe('美图频道设置', () => {
  it('迁移后保留美图字段和 app_settings', () => {
    const db = getDatabase();
    const version = db
      .prepare('SELECT MAX(version) AS version FROM schema_migrations')
      .get() as { version: number };
    expect(version.version).toBe(9);
    const columns = db.prepare('PRAGMA table_info(users)').all() as {
      name: string;
    }[];
    expect(columns.map((column) => column.name)).toContain('gallery_nsfw');
    expect(columns.map((column) => column.name)).toContain(
      'gallery_age_confirmed_at',
    );
    const tables = db
      .prepare(
        "SELECT name FROM sqlite_master WHERE type='table' AND name='app_settings'",
      )
      .all() as { name: string }[];
    expect(tables).toHaveLength(1);
  });

  it('默认关闭，开启需要 CSRF 和年龄确认', async () => {
    const { user } = await setup();

    const noCsrf = await api('/api/gallery/settings', {
      method: 'POST',
      cookie: user.cookie,
      body: JSON.stringify({ enabled: true, ageConfirmed: true }),
    });
    expect(noCsrf.response.status).toBe(403);

    const noAge = await api('/api/gallery/settings', {
      method: 'POST',
      cookie: user.cookie,
      csrf: user.csrf,
      body: JSON.stringify({ enabled: true }),
    });
    expect(noAge.response.status).toBe(400);

    const enabled = await api('/api/gallery/settings', {
      method: 'POST',
      cookie: user.cookie,
      csrf: user.csrf,
      body: JSON.stringify({ enabled: true, ageConfirmed: true }),
    });
    expect(enabled.response.status).toBe(200);
    expect((enabled.body.gallery as { enabled: boolean }).enabled).toBe(true);

    const me = await api('/api/auth/me', { cookie: user.cookie });
    expect((me.body.gallery as { enabled: boolean }).enabled).toBe(true);

    // 用非法视频参数验证鉴权已通过，避免测试依赖外网。
    const probe = await api('/api/gallery/video/1/playlist?u=bad', {
      cookie: user.cookie,
    });
    expect(probe.response.status).toBe(400);

    const disabled = await api('/api/gallery/settings', {
      method: 'POST',
      cookie: user.cookie,
      csrf: user.csrf,
      body: JSON.stringify({ enabled: false }),
    });
    expect(disabled.response.status).toBe(200);
    expect((disabled.body.gallery as { enabled: boolean }).enabled).toBe(false);

    const blocked = await api('/api/gallery/home', { cookie: user.cookie });
    expect(blocked.response.status).toBe(403);
    expect(blocked.body.error).toBe('gallery_disabled');
  });

  it('未登录不能访问美图接口', async () => {
    const home = await api('/api/gallery/home');
    expect(home.response.status).toBe(401);
    const image = await api('/api/gallery/image?u=x');
    expect(image.response.status).toBe(401);
  });

  it('美图收藏和历史可以云端同步', async () => {
    const { user } = await setup();
    const now = Date.now();
    const pushed = await api('/api/sync', {
      method: 'POST',
      cookie: user.cookie,
      csrf: user.csrf,
      body: JSON.stringify({
        since: 0,
        changes: [
          {
            kind: 'gallery_favorites',
            key: '534767',
            updatedAt: now,
            deleted: false,
            payload: {
              id: '534767',
              title: '写真集',
              cover: 'https://cosplaytele.com/a.webp',
              photos: 66,
              videos: 1,
              createdAt: now,
              updatedAt: now,
            },
          },
          {
            kind: 'gallery_history',
            key: '534767',
            updatedAt: now,
            deleted: false,
            payload: {
              id: '534767',
              title: '写真集',
              cover: '',
              viewedAt: now,
            },
          },
        ],
      }),
    });
    expect(pushed.response.status).toBe(200);
    expect(
      (pushed.body.items as { kind: string }[])
        .map((item) => item.kind)
        .sort(),
    ).toEqual(['gallery_favorites', 'gallery_history']);

    const pulled = await api('/api/sync', {
      method: 'POST',
      cookie: user.cookie,
      csrf: user.csrf,
      body: JSON.stringify({ since: 0, changes: [] }),
    });
    expect(pulled.response.status).toBe(200);
    const items = pulled.body.items as {
      kind: string;
      payload: Record<string, unknown>;
    }[];
    expect(
      items.find((item) => item.kind === 'gallery_favorites')?.payload,
    ).toMatchObject({ title: '写真集', photos: 66 });
    expect(
      items.find((item) => item.kind === 'gallery_history')?.payload,
    ).toMatchObject({ id: '534767' });
  });
});

describe('后台网络设置', () => {
  it('管理员可以读写代理地址，非法地址被拒绝', async () => {
    const { admin } = await setup();

    const initial = await api('/api/admin/settings', {
      cookie: admin.cookie,
    });
    expect(initial.response.status).toBe(200);

    const noCsrf = await api('/api/admin/settings', {
      method: 'PATCH',
      cookie: admin.cookie,
      body: JSON.stringify({ outboundProxyUrl: 'http://127.0.0.1:7897' }),
    });
    expect(noCsrf.response.status).toBe(403);

    const bad = await api('/api/admin/settings', {
      method: 'PATCH',
      cookie: admin.cookie,
      csrf: admin.csrf,
      body: JSON.stringify({ outboundProxyUrl: 'ftp://127.0.0.1:7897' }),
    });
    expect(bad.response.status).toBe(400);

    const saved = await api('/api/admin/settings', {
      method: 'PATCH',
      cookie: admin.cookie,
      csrf: admin.csrf,
      body: JSON.stringify({ outboundProxyUrl: 'http://127.0.0.1:7897' }),
    });
    expect(saved.response.status).toBe(200);
    expect(saved.body.outboundProxyUrl).toBe('http://127.0.0.1:7897');

    const read = await api('/api/admin/settings', { cookie: admin.cookie });
    expect(read.body.outboundProxyUrl).toBe('http://127.0.0.1:7897');

    const reset = await api('/api/admin/settings', {
      method: 'PATCH',
      cookie: admin.cookie,
      csrf: admin.csrf,
      body: JSON.stringify({ outboundProxyUrl: '' }),
    });
    expect(reset.response.status).toBe(200);
    expect(reset.body.outboundProxyUrl).toBe('');
  });

  it('管理员可以单独设置频道线路，非法值被拒绝', async () => {
    const { admin } = await setup();

    const saved = await api('/api/admin/settings', {
      method: 'PATCH',
      cookie: admin.cookie,
      csrf: admin.csrf,
      body: JSON.stringify({
        outboundProxyUrl: 'http://127.0.0.1:7897',
        outboundChannels: {
          gallery: 'proxy',
          jm: 'proxy',
          myuko: 'direct',
          fanqie: 'direct',
          imagebed: 'direct',
        },
      }),
    });
    expect(saved.response.status).toBe(200);
    expect(saved.body.outboundChannels).toMatchObject({
      gallery: 'proxy',
      jm: 'proxy',
      myuko: 'direct',
    });

    const read = await api('/api/admin/settings', { cookie: admin.cookie });
    expect(read.body.outboundChannels).toMatchObject({
      gallery: 'proxy',
      jm: 'proxy',
    });

    const invalid = await api('/api/admin/settings', {
      method: 'PATCH',
      cookie: admin.cookie,
      csrf: admin.csrf,
      body: JSON.stringify({
        outboundProxyUrl: 'http://127.0.0.1:7897',
        outboundChannels: { gallery: 'both' },
      }),
    });
    expect(invalid.response.status).toBe(400);
    expect(invalid.body.error).toBe('invalid_channels');
  });

  it('管理员可以保存图床设置，非法地址被拒绝且审计不含 Token', async () => {
    const { admin } = await setup();

    const saved = await api('/api/admin/settings', {
      method: 'PATCH',
      cookie: admin.cookie,
      csrf: admin.csrf,
      body: JSON.stringify({
        outboundProxyUrl: '',
        imagebed: {
          base: 'https://img.example.com/',
          listToken: 'list-secret',
          uploadToken: 'upload-secret',
        },
      }),
    });
    expect(saved.response.status).toBe(200);
    expect(saved.body.imagebed).toEqual({
      base: 'https://img.example.com',
      listToken: 'list-secret',
      uploadToken: 'upload-secret',
    });

    const read = await api('/api/admin/settings', { cookie: admin.cookie });
    expect(read.body.imagebed).toMatchObject({
      base: 'https://img.example.com',
      listToken: 'list-secret',
    });

    const bad = await api('/api/admin/settings', {
      method: 'PATCH',
      cookie: admin.cookie,
      csrf: admin.csrf,
      body: JSON.stringify({
        outboundProxyUrl: '',
        imagebed: { base: 'ftp://img.example.com' },
      }),
    });
    expect(bad.response.status).toBe(400);
    expect(bad.body.error).toBe('invalid_imagebed');

    const audit = getDatabase()
      .prepare(
        "SELECT metadata_json FROM audit_logs WHERE action = 'admin.settings_update' ORDER BY id DESC LIMIT 1",
      )
      .get() as { metadata_json: string };
    expect(audit.metadata_json).toContain('img.example.com');
    expect(audit.metadata_json).not.toContain('list-secret');
    expect(audit.metadata_json).not.toContain('upload-secret');

    const reset = await api('/api/admin/settings/imagebed', {
      method: 'DELETE',
      cookie: admin.cookie,
      csrf: admin.csrf,
    });
    expect(reset.response.status).toBe(200);
    expect(reset.body.imagebed).toEqual({
      base: 'https://env.example.com',
      listToken: 'env-list-token',
      uploadToken: 'env-upload-token',
    });
    const afterReset = await api('/api/admin/settings', {
      cookie: admin.cookie,
    });
    expect(afterReset.body.imagebed).toEqual({
      base: 'https://env.example.com',
      listToken: 'env-list-token',
      uploadToken: 'env-upload-token',
    });
  });

  it('普通用户不能访问后台设置', async () => {
    const { user } = await setup();
    const res = await api('/api/admin/settings', { cookie: user.cookie });
    expect(res.response.status).toBe(403);
  });
});
