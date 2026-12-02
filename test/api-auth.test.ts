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
import { createInvite } from '../server/db/repositories/invites.js';
import { findUserByUsernameNorm } from '../server/db/repositories/users.js';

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

beforeEach(async () => {
  tempDir = mkdtempSync(path.join(tmpdir(), 'anime-republic-api-'));
  process.env.APP_DB_PATH = path.join(tempDir, 'app.sqlite');
  process.env.APP_SECRET = 'test-secret-'.padEnd(32, 'y');
  process.env.ADMIN_USERNAME = 'admin';
  process.env.ADMIN_PASSWORD = 'admin12345';
  delete process.env.IMGBED_BASE;
  delete process.env.IMGBED_UPLOAD_TOKEN;
  delete process.env.IMGBED_AVATAR_DIR;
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
  delete process.env.IMGBED_BASE;
  delete process.env.IMGBED_UPLOAD_TOKEN;
  delete process.env.IMGBED_AVATAR_DIR;
});

describe('本站账号 API', () => {
  it('健康检查、未登录、管理员登录、邀请码注册和改密', async () => {
    const health = await api('/api/health');
    expect(health.response.status).toBe(200);

    const anonymous = await api('/api/auth/me');
    expect(anonymous.response.status).toBe(401);

    const adminLogin = await api('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username: 'admin', password: 'admin12345' }),
    });
    expect(adminLogin.response.status).toBe(200);
    expect(adminLogin.cookie).toContain('ar_session=');
    const admin = findUserByUsernameNorm(getDatabase(), 'admin');
    expect(admin?.role).toBe('admin');

    createInvite(getDatabase(), {
      code: 'TESTCODE22',
      note: '测试邀请码',
      createdBy: admin!.id,
      expiresAt: Date.now() + 60_000,
    });

    const registered = await api('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        username: 'reader',
        nickname: '读者',
        password: 'reader12345',
        inviteCode: 'TESTCODE22',
      }),
    });
    expect(registered.response.status).toBe(201);
    expect(registered.cookie).toContain('ar_session=');
    expect(registered.body.user).toMatchObject({
      username: 'reader',
      nickname: '读者',
      role: 'user',
    });

    const reused = await api('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        username: 'reader2',
        password: 'reader12345',
        inviteCode: 'TESTCODE22',
      }),
    });
    expect(reused.response.status).toBe(409);
    expect(reused.body.error).toBe('invite_used');

    const me = await api('/api/auth/me', { cookie: registered.cookie });
    expect(me.response.status).toBe(200);
    expect(me.body.user).toMatchObject({ username: 'reader' });
    const csrf = String(me.body.csrfToken ?? '');
    expect(csrf.length).toBeGreaterThan(20);

    const changed = await api('/api/auth/password', {
      method: 'POST',
      cookie: registered.cookie,
      csrf,
      body: JSON.stringify({
        oldPassword: 'reader12345',
        newPassword: 'reader67890',
      }),
    });
    expect(changed.response.status).toBe(200);

    const oldLogin = await api('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username: 'reader', password: 'reader12345' }),
    });
    expect(oldLogin.response.status).toBe(401);

    const newLogin = await api('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username: 'reader', password: 'reader67890' }),
    });
    expect(newLogin.response.status).toBe(200);

    const logout = await api('/api/auth/logout', {
      method: 'POST',
      cookie: newLogin.cookie,
      csrf: String(newLogin.body.csrfToken ?? ''),
    });
    expect(logout.response.status).toBe(200);

    const afterLogout = await api('/api/auth/me', { cookie: newLogin.cookie });
    expect(afterLogout.response.status).toBe(401);
  });

  it('拒绝错误密码、无邀请码和跨站写请求', async () => {
    const wrong = await api('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username: 'admin', password: 'wrong-password' }),
    });
    expect(wrong.response.status).toBe(401);

    const noInvite = await api('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        username: 'nobody',
        password: 'nobody12345',
      }),
    });
    expect(noInvite.response.status).toBe(400);
    expect(noInvite.body.error).toBe('invite_required');

    const crossSite = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: 'https://evil.example',
      },
      body: JSON.stringify({ username: 'admin', password: 'admin12345' }),
    });
    expect(crossSite.status).toBe(403);
  });

  it('记录最近登录 IP，并支持修改昵称和简介', async () => {
    const adminLogin = await api('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username: 'admin', password: 'admin12345' }),
    });
    expect(adminLogin.response.status).toBe(200);
    expect(adminLogin.body.user).toMatchObject({
      lastLoginIp: '127.0.0.1',
    });
    expect(String((adminLogin.body.user as Record<string, unknown>).lastLoginUserAgent)).not.toBe('');

    const admin = findUserByUsernameNorm(getDatabase(), 'admin')!;
    createInvite(getDatabase(), {
      code: 'PROFILECODE',
      note: '资料测试',
      createdBy: admin.id,
      expiresAt: Date.now() + 60_000,
    });
    const registered = await api('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        username: 'profileuser',
        nickname: '资料用户',
        password: 'profile12345',
        inviteCode: 'PROFILECODE',
      }),
    });
    expect(registered.response.status).toBe(201);
    expect(registered.body.user).toMatchObject({
      lastLoginIp: '127.0.0.1',
    });
    const cookie = registered.cookie;
    const csrf = String(registered.body.csrfToken ?? '');

    const updated = await api('/api/me', {
      method: 'PATCH',
      cookie,
      csrf,
      body: JSON.stringify({ nickname: '新昵称', bio: '喜欢看动画' }),
    });
    expect(updated.response.status).toBe(200);
    expect(updated.body.user).toMatchObject({
      nickname: '新昵称',
      bio: '喜欢看动画',
    });

    const longBio = await api('/api/me', {
      method: 'PATCH',
      cookie,
      csrf,
      body: JSON.stringify({ bio: 'a'.repeat(200) }),
    });
    expect(longBio.response.status).toBe(200);
    expect(String((longBio.body.user as Record<string, unknown>).bio)).toHaveLength(160);

    const empty = await api('/api/me', {
      method: 'PATCH',
      cookie,
      csrf,
      body: JSON.stringify({}),
    });
    expect(empty.response.status).toBe(400);
    expect(empty.body.error).toBe('no_changes');

    const me = await api('/api/auth/me', { cookie });
    expect(me.response.status).toBe(200);
    expect(me.body.user).toMatchObject({ nickname: '新昵称' });
    expect(me.body.avatarUploadEnabled).toBe(false);
  });

  it('未配置上传 Token 时头像上传返回 503', async () => {
    const login = await api('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username: 'admin', password: 'admin12345' }),
    });
    const result = await api('/api/me/avatar', {
      method: 'POST',
      cookie: login.cookie,
      csrf: String(login.body.csrfToken ?? ''),
      body: JSON.stringify({
        image:
          'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Zl9sAAAAASUVORK5CYII=',
      }),
    });
    expect(result.response.status).toBe(503);
    expect(result.body.error).toBe('avatar_upload_not_configured');
  });

  it('配置了上传 Token 但没有图床地址时仍禁用头像上传', async () => {
    process.env.IMGBED_UPLOAD_TOKEN = 'test-upload-token';
    const login = await api('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username: 'admin', password: 'admin12345' }),
    });
    const me = await api('/api/auth/me', { cookie: login.cookie });
    expect(me.body.avatarUploadEnabled).toBe(false);

    const result = await api('/api/me/avatar', {
      method: 'POST',
      cookie: login.cookie,
      csrf: String(login.body.csrfToken ?? ''),
      body: JSON.stringify({
        image:
          'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Zl9sAAAAASUVORK5CYII=',
      }),
    });
    expect(result.response.status).toBe(503);
    expect(result.body.error).toBe('avatar_upload_not_configured');
    expect(String(result.body.message ?? '')).toContain('图床地址');
  });

  it('头像上传、替换旧文件、移除头像且不泄漏 Token', async () => {
    const uploads: {
      auth: string;
      folder: string;
      body: string;
    }[] = [];
    const deletedBatches: string[][] = [];
    let fileIndex = 0;
    const fake = createServer((req, res) => {
      const url = new URL(req.url ?? '/', 'http://localhost');
      const chunks: Buffer[] = [];
      req.on('data', (chunk) => {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      });
      req.on('end', () => {
        const body = Buffer.concat(chunks);
        if (req.method === 'POST' && url.pathname === '/upload') {
          fileIndex += 1;
          uploads.push({
            auth: String(req.headers.authorization ?? ''),
            folder: url.searchParams.get('uploadFolder') ?? '',
            body: body.toString('utf8'),
          });
          res.setHeader('content-type', 'application/json');
          res.end(JSON.stringify({ src: `/file/头像/file${fileIndex}.png` }));
          return;
        }
        if (
          req.method === 'POST' &&
          url.pathname === '/api/manage/delete/batch'
        ) {
          const parsed = JSON.parse(body.toString('utf8')) as {
            fileIds?: string[];
          };
          deletedBatches.push(parsed.fileIds ?? []);
          res.setHeader('content-type', 'application/json');
          res.end(JSON.stringify({ success: true }));
          return;
        }
        res.statusCode = 404;
        res.end();
      });
    });
    await new Promise<void>((resolve) => {
      fake.listen(0, '127.0.0.1', () => resolve());
    });
    const fakeAddress = fake.address() as AddressInfo;
    process.env.IMGBED_BASE = `http://127.0.0.1:${fakeAddress.port}`;
    process.env.IMGBED_UPLOAD_TOKEN = 'test-upload-token';
    process.env.IMGBED_AVATAR_DIR = '头像';

    try {
      const login = await api('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username: 'admin', password: 'admin12345' }),
      });
      const cookie = login.cookie;
      const csrf = String(login.body.csrfToken ?? '');
      const image =
        'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Zl9sAAAAASUVORK5CYII=';

      const first = await api('/api/me/avatar', {
        method: 'POST',
        cookie,
        csrf,
        body: JSON.stringify({ image }),
      });
      expect(first.response.status).toBe(200);
      expect(String((first.body.user as Record<string, unknown>).avatarUrl)).toContain(
        '/file/%E5%A4%B4%E5%83%8F/file1.png',
      );
      expect(uploads[0]).toMatchObject({
        auth: 'Bearer test-upload-token',
        folder: '头像',
      });
      expect(uploads[0]?.body).toContain('name="file"');
      expect(uploads[0]?.body).toContain('filename="u1-');
      expect(JSON.stringify(first.body)).not.toContain('test-upload-token');

      const second = await api('/api/me/avatar', {
        method: 'POST',
        cookie,
        csrf,
        body: JSON.stringify({ image }),
      });
      expect(second.response.status).toBe(200);
      expect(deletedBatches[0]).toEqual(['头像/file1.png']);

      const removed = await api('/api/me/avatar', {
        method: 'DELETE',
        cookie,
        csrf,
      });
      expect(removed.response.status).toBe(200);
      expect((removed.body.user as Record<string, unknown>).avatarUrl).toBe('');
      expect(deletedBatches[1]).toEqual(['头像/file2.png']);

      const invalid = await api('/api/me/avatar', {
        method: 'POST',
        cookie,
        csrf,
        body: JSON.stringify({
          image: 'data:image/png;base64,AAAA',
        }),
      });
      expect(invalid.response.status).toBe(400);
      expect(invalid.body.error).toBe('avatar_invalid');

      const me = await api('/api/auth/me', { cookie });
      expect(me.body.avatarUploadEnabled).toBe(true);
      expect((me.body.user as Record<string, unknown>).avatarUrl).toBe('');

      const logs = await api('/api/admin/logs?action=profile.avatar_update', {
        cookie,
      });
      expect(logs.response.status).toBe(200);
      expect(JSON.stringify(logs.body)).not.toContain('test-upload-token');
    } finally {
      fake.closeAllConnections();
      await new Promise<void>((resolve) => fake.close(() => resolve()));
    }
  });
});
