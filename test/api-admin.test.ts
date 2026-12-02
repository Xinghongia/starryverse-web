import { createServer, type Server } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { handleApi } from '../server/api/routes.js';
import { resetSecretCacheForTests } from '../server/auth/crypto.js';
import { resetRateLimitsForTests } from '../server/auth/rate-limit.js';
import { closeDatabase, getDatabase } from '../server/db/database.js';
import { ensureAdminUser } from '../server/db/bootstrap.js';
import {
  findUserById,
  findUserByUsernameNorm,
} from '../server/db/repositories/users.js';

const fanqieMock = vi.hoisted(() => {
  const initial = {
    deviceId: '10001',
    installId: 'install-1',
    secretKey: 'secret-key-should-not-leak',
    openudid: 'open-1',
    cdid: 'cdid-1',
    registeredVersionCode: '1',
    createdAt: '2026-11-01T00:00:00.000Z',
    lastUsed: '2026-11-02T00:00:00.000Z',
    useCount: 3,
    status: 'active',
  };
  return {
    initial,
    devices: [initial],
    replaced: [] as string[],
    fail: false,
  };
});

vi.mock('../server/fanqie/service.js', () => ({
  getFanqiePool: () => ({
    async listDevices() {
      return fanqieMock.devices.map((device) => ({ ...device }));
    },
    async replaceFailed(deviceId: string) {
      if (fanqieMock.fail) throw new Error('register failed');
      fanqieMock.replaced.push(deviceId);
      const next = {
        ...fanqieMock.initial,
        deviceId: '20002',
        secretKey: 'new-secret',
        createdAt: '2026-11-03T00:00:00.000Z',
      };
      fanqieMock.devices = [next];
      return next;
    },
  }),
  getFanqieClient: () => {
    throw new Error('not used');
  },
}));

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

beforeEach(async () => {
  tempDir = mkdtempSync(path.join(tmpdir(), 'anime-republic-admin-'));
  process.env.APP_DB_PATH = path.join(tempDir, 'app.sqlite');
  process.env.APP_SECRET = 'test-secret-'.padEnd(32, 'z');
  process.env.ADMIN_USERNAME = 'admin';
  process.env.ADMIN_PASSWORD = 'admin12345';
  resetSecretCacheForTests();
  resetRateLimitsForTests();
  fanqieMock.devices = [fanqieMock.initial];
  fanqieMock.replaced = [];
  fanqieMock.fail = false;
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

describe('后台 API', () => {
  it('邀请码、用户、云端数据、日志和管理员权限', async () => {
    const admin = await adminLogin();

    const overview = await api('/api/admin/overview', { cookie: admin.cookie });
    expect(overview.response.status).toBe(200);
    expect(overview.body.users).toMatchObject({ total: 1, admins: 1 });

    const created = await api('/api/admin/invites', {
      method: 'POST',
      cookie: admin.cookie,
      csrf: admin.csrf,
      body: JSON.stringify({ count: 2, expiresInDays: 7, note: '测试' }),
    });
    expect(created.response.status).toBe(201);
    const invites = created.body.items as { code: string; id: number }[];
    expect(invites).toHaveLength(2);

    const registered = await api('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        username: 'reader',
        nickname: '读者',
        password: 'reader12345',
        inviteCode: invites[0]!.code,
      }),
    });
    expect(registered.response.status).toBe(201);
    const readerCookie = registered.cookie;

    const forbidden = await api('/api/admin/overview', {
      cookie: readerCookie,
    });
    expect(forbidden.response.status).toBe(403);

    const users = await api('/api/admin/users?q=reader', {
      cookie: admin.cookie,
    });
    expect(users.response.status).toBe(200);
    const reader = (users.body.items as { id: number }[])[0]!;
    expect(reader.id).toBeGreaterThan(0);

    const db = getDatabase();
    db.prepare(
      `INSERT INTO collection_items
        (user_id, kind, item_key, payload_json, updated_at, deleted, server_seq)
       VALUES (?, 'shelf', 'novel:1', ?, ?, 0, 1)`,
    ).run(
      reader.id,
      JSON.stringify({ title: '测试小说' }),
      Date.now(),
    );

    const detail = await api(`/api/admin/users/${reader.id}`, {
      cookie: admin.cookie,
    });
    expect(detail.response.status).toBe(200);
    expect(detail.body.user).toMatchObject({ username: 'reader' });

    const collections = await api(
      `/api/admin/users/${reader.id}/collections?kind=shelf`,
      { cookie: admin.cookie },
    );
    expect(collections.response.status).toBe(200);
    expect(collections.body.items).toHaveLength(1);

    const logs = await api('/api/admin/logs?action=admin.collection_view', {
      cookie: admin.cookie,
    });
    expect(logs.response.status).toBe(200);
    expect((logs.body.items as unknown[]).length).toBeGreaterThan(0);

    const disabled = await api(`/api/admin/users/${reader.id}`, {
      method: 'PATCH',
      cookie: admin.cookie,
      csrf: admin.csrf,
      body: JSON.stringify({ status: 'disabled' }),
    });
    expect(disabled.response.status).toBe(200);

    const blockedLogin = await api('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username: 'reader', password: 'reader12345' }),
    });
    expect(blockedLogin.response.status).toBe(403);

    const enabled = await api(`/api/admin/users/${reader.id}`, {
      method: 'PATCH',
      cookie: admin.cookie,
      csrf: admin.csrf,
      body: JSON.stringify({ status: 'active' }),
    });
    expect(enabled.response.status).toBe(200);

    const reset = await api(`/api/admin/users/${reader.id}/reset-password`, {
      method: 'POST',
      cookie: admin.cookie,
      csrf: admin.csrf,
    });
    expect(reset.response.status).toBe(200);
    const temporary = String(reset.body.password ?? '');
    expect(temporary.length).toBeGreaterThanOrEqual(12);

    const oldPassword = await api('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username: 'reader', password: 'reader12345' }),
    });
    expect(oldPassword.response.status).toBe(401);

    const tempLogin = await api('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username: 'reader', password: temporary }),
    });
    expect(tempLogin.response.status).toBe(200);
    expect(tempLogin.body.user).toMatchObject({ mustChangePassword: true });

    const revoke = await api(`/api/admin/invites/${invites[1]!.id}/revoke`, {
      method: 'POST',
      cookie: admin.cookie,
      csrf: admin.csrf,
    });
    expect(revoke.response.status).toBe(200);
    expect(revoke.body.invite).toMatchObject({ status: 'revoked' });

    const audit = await api('/api/admin/logs?action=invite.create', {
      cookie: admin.cookie,
    });
    expect((audit.body.items as unknown[]).length).toBeGreaterThanOrEqual(2);

    const readerRow = findUserByUsernameNorm(db, 'reader');
    expect(readerRow?.status).toBe('active');
  });

  it('管理员创建、编辑和彻底删除用户，并处理邀请码与云端数据', async () => {
    const admin = await adminLogin();
    const db = getDatabase();

    const created = await api('/api/admin/users', {
      method: 'POST',
      cookie: admin.cookie,
      csrf: admin.csrf,
      body: JSON.stringify({
        username: 'managed',
        nickname: '被管理',
        password: 'managed12345',
        role: 'user',
      }),
    });
    expect(created.response.status).toBe(201);
    const managed = created.body.user as {
      id: number;
      username: string;
      mustChangePassword: boolean;
    };
    expect(managed).toMatchObject({
      username: 'managed',
      mustChangePassword: true,
    });

    const duplicate = await api('/api/admin/users', {
      method: 'POST',
      cookie: admin.cookie,
      csrf: admin.csrf,
      body: JSON.stringify({
        username: 'managed',
        password: 'managed12345',
      }),
    });
    expect(duplicate.response.status).toBe(409);

    const generated = await api('/api/admin/users', {
      method: 'POST',
      cookie: admin.cookie,
      csrf: admin.csrf,
      body: JSON.stringify({ username: 'generated' }),
    });
    expect(generated.response.status).toBe(201);
    const generatedPassword = String(generated.body.initialPassword ?? '');
    expect(generatedPassword.length).toBeGreaterThanOrEqual(12);
    const generatedLogin = await api('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        username: 'generated',
        password: generatedPassword,
      }),
    });
    expect(generatedLogin.response.status).toBe(200);
    expect(generatedLogin.body.user).toMatchObject({
      mustChangePassword: true,
    });

    const edited = await api(`/api/admin/users/${managed.id}`, {
      method: 'PATCH',
      cookie: admin.cookie,
      csrf: admin.csrf,
      body: JSON.stringify({
        username: 'managed2',
        nickname: '改名了',
      }),
    });
    expect(edited.response.status).toBe(200);
    expect(edited.body.user).toMatchObject({
      username: 'managed2',
      nickname: '改名了',
    });
    const oldName = await api('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        username: 'managed',
        password: 'managed12345',
      }),
    });
    expect(oldName.response.status).toBe(401);
    const newName = await api('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        username: 'managed2',
        password: 'managed12345',
      }),
    });
    expect(newName.response.status).toBe(200);

    const selfDelete = await api('/api/admin/users/1', {
      method: 'DELETE',
      cookie: admin.cookie,
      csrf: admin.csrf,
      body: JSON.stringify({ confirmUsername: 'admin' }),
    });
    expect(selfDelete.response.status).toBe(400);
    expect(selfDelete.body.error).toBe('cannot_delete_self');

    const invite = await api('/api/admin/invites', {
      method: 'POST',
      cookie: admin.cookie,
      csrf: admin.csrf,
      body: JSON.stringify({ count: 1, expiresInDays: 7, note: '删除测试' }),
    });
    const inviteCode = (
      invite.body.items as { code: string }[]
    )[0]!.code;
    const registered = await api('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        username: 'useduser',
        password: 'useduser12345',
        inviteCode,
      }),
    });
    expect(registered.response.status).toBe(201);
    const usedUserId = (
      registered.body.user as { id: number }
    ).id;

    const mismatch = await api(`/api/admin/users/${usedUserId}`, {
      method: 'DELETE',
      cookie: admin.cookie,
      csrf: admin.csrf,
      body: JSON.stringify({ confirmUsername: 'wrong' }),
    });
    expect(mismatch.response.status).toBe(400);
    expect(mismatch.body.error).toBe('confirm_mismatch');

    const deleted = await api(`/api/admin/users/${usedUserId}`, {
      method: 'DELETE',
      cookie: admin.cookie,
      csrf: admin.csrf,
      body: JSON.stringify({ confirmUsername: 'useduser' }),
    });
    expect(deleted.response.status).toBe(200);
    expect(findUserByUsernameNorm(db, 'useduser')).toBeNull();
    const inviteRow = db
      .prepare('SELECT used_by, revoked_at FROM invite_codes WHERE code = ?')
      .get(inviteCode) as
      | { used_by: number | null; revoked_at: number | null }
      | undefined;
    expect(inviteRow?.used_by).toBeNull();
    expect(inviteRow?.revoked_at).toBeGreaterThan(0);
    const sessionCount = db
      .prepare('SELECT COUNT(*) AS count FROM sessions WHERE user_id = ?')
      .get(usedUserId) as { count: number };
    expect(sessionCount.count).toBe(0);

    const adminRow = findUserByUsernameNorm(db, 'admin')!;
    db.prepare(
      `INSERT INTO invite_codes (code, note, created_by, created_at)
       VALUES (?, ?, ?, ?)`,
    ).run('CREATEDBYTEST', '', managed.id, Date.now());
    const managedDelete = await api(`/api/admin/users/${managed.id}`, {
      method: 'DELETE',
      cookie: admin.cookie,
      csrf: admin.csrf,
      body: JSON.stringify({ confirmUsername: 'managed2' }),
    });
    expect(managedDelete.response.status).toBe(200);
    const reassigned = db
      .prepare('SELECT created_by FROM invite_codes WHERE code = ?')
      .get('CREATEDBYTEST') as { created_by: number };
    expect(reassigned.created_by).toBe(adminRow.id);
  });

  it('邀请码编辑删除、云端记录删除和日志导出清理', async () => {
    const admin = await adminLogin();
    const db = getDatabase();

    const createdInvite = await api('/api/admin/invites', {
      method: 'POST',
      cookie: admin.cookie,
      csrf: admin.csrf,
      body: JSON.stringify({ count: 1, expiresInDays: 7, note: '旧备注' }),
    });
    const invite = (
      createdInvite.body.items as { id: number; code: string }[]
    )[0]!;
    const editedInvite = await api(`/api/admin/invites/${invite.id}`, {
      method: 'PATCH',
      cookie: admin.cookie,
      csrf: admin.csrf,
      body: JSON.stringify({ note: '新备注', expiresInDays: 0 }),
    });
    expect(editedInvite.response.status).toBe(200);
    expect(editedInvite.body.invite).toMatchObject({
      note: '新备注',
      expiresAt: null,
      status: 'unused',
    });
    const deletedInvite = await api(`/api/admin/invites/${invite.id}`, {
      method: 'DELETE',
      cookie: admin.cookie,
      csrf: admin.csrf,
    });
    expect(deletedInvite.response.status).toBe(200);
    const inviteList = await api(`/api/admin/invites?q=${invite.code}`, {
      cookie: admin.cookie,
    });
    expect((inviteList.body.items as unknown[]).length).toBe(0);

    const user = await api('/api/admin/users', {
      method: 'POST',
      cookie: admin.cookie,
      csrf: admin.csrf,
      body: JSON.stringify({
        username: 'clouduser',
        password: 'clouduser12345',
      }),
    });
    const cloudUserId = (user.body.user as { id: number }).id;
    const now = Date.now();
    db.prepare('UPDATE sync_counter SET value = 10 WHERE id = 1').run();
    db.prepare(
      `INSERT INTO collection_items
        (user_id, kind, item_key, payload_json, updated_at, deleted, server_seq)
       VALUES (?, 'shelf', 'novel:1', ?, ?, 0, 1)`,
    ).run(cloudUserId, JSON.stringify({ title: '云端书' }), now);

    const removed = await api(
      `/api/admin/users/${cloudUserId}/collections?kind=shelf&key=${encodeURIComponent('novel:1')}`,
      {
        method: 'DELETE',
        cookie: admin.cookie,
        csrf: admin.csrf,
      },
    );
    expect(removed.response.status).toBe(200);
    const collectionRow = db
      .prepare(
        `SELECT deleted, server_seq FROM collection_items
          WHERE user_id = ? AND kind = 'shelf' AND item_key = 'novel:1'`,
      )
      .get(cloudUserId) as { deleted: number; server_seq: number };
    expect(collectionRow.deleted).toBe(1);
    expect(collectionRow.server_seq).toBeGreaterThan(1);
    const again = await api(
      `/api/admin/users/${cloudUserId}/collections?kind=shelf&key=${encodeURIComponent('novel:1')}`,
      {
        method: 'DELETE',
        cookie: admin.cookie,
        csrf: admin.csrf,
      },
    );
    expect(again.response.status).toBe(409);

    const oldTime = now - 100 * 24 * 60 * 60 * 1000;
    db.prepare(
      `INSERT INTO audit_logs
        (actor_user_id, actor_username, action, target_type, target_id,
         ip, user_agent, metadata_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      null,
      '=HYPERLINK("http://example.com")',
      'test.old',
      'test',
      '=1+1',
      '127.0.0.1',
      '',
      JSON.stringify({ note: '=cmd' }),
      oldTime,
    );

    const exported = await fetch(`${base}/api/admin/logs/export?action=test.old`, {
      headers: { cookie: admin.cookie },
    });
    const csvBuffer = Buffer.from(await exported.arrayBuffer());
    const csv = csvBuffer.toString('utf8');
    expect(exported.status).toBe(200);
    expect(exported.headers.get('content-type')).toContain('text/csv');
    expect([...csvBuffer.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(csv).toContain("'=HYPERLINK");
    expect(csv).toContain("'=1+1");

    const missingDays = await api('/api/admin/logs/cleanup', {
      method: 'POST',
      cookie: admin.cookie,
      csrf: admin.csrf,
      body: JSON.stringify({}),
    });
    expect(missingDays.response.status).toBe(400);

    const negativeDays = await api('/api/admin/logs/cleanup', {
      method: 'POST',
      cookie: admin.cookie,
      csrf: admin.csrf,
      body: JSON.stringify({ days: -1 }),
    });
    expect(negativeDays.response.status).toBe(400);

    const cleaned = await api('/api/admin/logs/cleanup', {
      method: 'POST',
      cookie: admin.cookie,
      csrf: admin.csrf,
      body: JSON.stringify({ days: 30 }),
    });
    expect(cleaned.response.status).toBe(200);
    expect(Number(cleaned.body.deleted)).toBeGreaterThan(0);
    const oldRow = db
      .prepare("SELECT COUNT(*) AS count FROM audit_logs WHERE action = 'test.old'")
      .get() as { count: number };
    expect(oldRow.count).toBe(0);
    const cleanupLog = await api('/api/admin/logs?action=admin.logs_cleanup', {
      cookie: admin.cookie,
    });
    expect((cleanupLog.body.items as unknown[]).length).toBeGreaterThan(0);

    const allCleaned = await api('/api/admin/logs/cleanup', {
      method: 'POST',
      cookie: admin.cookie,
      csrf: admin.csrf,
      body: JSON.stringify({ days: 0 }),
    });
    expect(allCleaned.response.status).toBe(200);
    expect(Number(allCleaned.body.deleted)).toBeGreaterThan(0);
    const remaining = db
      .prepare('SELECT action FROM audit_logs ORDER BY id DESC')
      .all() as { action: string }[];
    expect(remaining).toHaveLength(1);
    expect(remaining[0]?.action).toBe('admin.logs_cleanup');
  });

  it('后台查看和手动更换番茄设备', async () => {
    const admin = await adminLogin();

    const listed = await api('/api/admin/fanqie/devices', {
      cookie: admin.cookie,
    });
    expect(listed.response.status).toBe(200);
    expect(listed.body).toMatchObject({
      enabled: true,
      targetSize: 1,
      maxPoolSize: 5,
    });
    const devices = listed.body.devices as Record<string, unknown>[];
    expect(devices).toHaveLength(1);
    expect(devices[0]).toMatchObject({
      deviceId: '10001',
      status: 'active',
      useCount: 3,
    });
    expect(JSON.stringify(listed.body)).not.toContain('secret');
    expect(JSON.stringify(listed.body)).not.toContain('install-1');
    expect(JSON.stringify(listed.body)).not.toContain('open-1');
    expect(JSON.stringify(listed.body)).not.toContain('cdid-1');

    const replaced = await api('/api/admin/fanqie/devices/replace', {
      method: 'POST',
      cookie: admin.cookie,
      csrf: admin.csrf,
      body: JSON.stringify({ deviceId: '10001' }),
    });
    expect(replaced.response.status).toBe(200);
    expect(replaced.body.device).toMatchObject({
      deviceId: '20002',
      status: 'active',
    });
    expect(JSON.stringify(replaced.body)).not.toContain('secret');
    expect(fanqieMock.replaced).toEqual(['10001']);

    const logs = await api('/api/admin/logs?action=admin.fanqie_device_replace', {
      cookie: admin.cookie,
    });
    expect((logs.body.items as unknown[]).length).toBe(1);

    const missing = await api('/api/admin/fanqie/devices/replace', {
      method: 'POST',
      cookie: admin.cookie,
      csrf: admin.csrf,
      body: JSON.stringify({ deviceId: '99999' }),
    });
    expect(missing.response.status).toBe(404);

    fanqieMock.fail = true;
    const failed = await api('/api/admin/fanqie/devices/replace', {
      method: 'POST',
      cookie: admin.cookie,
      csrf: admin.csrf,
      body: JSON.stringify({ deviceId: '20002' }),
    });
    expect(failed.response.status).toBe(502);
    expect(String(failed.body.message)).not.toContain('register failed');
  });

  it('批量停用/恢复用户和批量撤销/删除邀请码', async () => {
    const admin = await adminLogin();
    const db = getDatabase();
    const userIds: number[] = [];
    for (const username of ['batchone', 'batchtwo']) {
      const created = await api('/api/admin/users', {
        method: 'POST',
        cookie: admin.cookie,
        csrf: admin.csrf,
        body: JSON.stringify({
          username,
          password: 'batchuser12345',
        }),
      });
      expect(created.response.status).toBe(201);
      userIds.push((created.body.user as { id: number }).id);
    }

    const disabled = await api('/api/admin/users/batch', {
      method: 'POST',
      cookie: admin.cookie,
      csrf: admin.csrf,
      body: JSON.stringify({ action: 'disable', ids: userIds }),
    });
    expect(disabled.response.status).toBe(200);
    expect(disabled.body.updated).toBe(2);
    expect(findUserById(db, userIds[0]!)?.status).toBe('disabled');
    expect(findUserById(db, userIds[1]!)?.status).toBe('disabled');

    const enabled = await api('/api/admin/users/batch', {
      method: 'POST',
      cookie: admin.cookie,
      csrf: admin.csrf,
      body: JSON.stringify({ action: 'enable', ids: userIds }),
    });
    expect(enabled.response.status).toBe(200);
    expect(enabled.body.updated).toBe(2);
    expect(findUserById(db, userIds[0]!)?.status).toBe('active');

    const revokeSessions = await api('/api/admin/users/batch', {
      method: 'POST',
      cookie: admin.cookie,
      csrf: admin.csrf,
      body: JSON.stringify({ action: 'revoke-sessions', ids: userIds }),
    });
    expect(revokeSessions.response.status).toBe(200);
    expect(revokeSessions.body.updated).toBe(2);

    const selfDisable = await api('/api/admin/users/batch', {
      method: 'POST',
      cookie: admin.cookie,
      csrf: admin.csrf,
      body: JSON.stringify({ action: 'disable', ids: [1] }),
    });
    expect(selfDisable.response.status).toBe(200);
    expect(selfDisable.body.updated).toBe(0);
    expect(
      (selfDisable.body.skipped as { reason: string }[])[0]?.reason,
    ).toBe('cannot_disable_self');

    const createdInvites = await api('/api/admin/invites', {
      method: 'POST',
      cookie: admin.cookie,
      csrf: admin.csrf,
      body: JSON.stringify({ count: 3, expiresInDays: 7, note: '批量测试' }),
    });
    const inviteIds = (
      createdInvites.body.items as { id: number; code: string }[]
    ).map((invite) => invite.id);
    const batchRevoked = await api('/api/admin/invites/batch', {
      method: 'POST',
      cookie: admin.cookie,
      csrf: admin.csrf,
      body: JSON.stringify({
        action: 'revoke',
        ids: inviteIds.slice(0, 2),
      }),
    });
    expect(batchRevoked.response.status).toBe(200);
    expect(batchRevoked.body.updated).toBe(2);
    const revokedRows = db
      .prepare(
        `SELECT COUNT(*) AS count FROM invite_codes
          WHERE id IN (?, ?) AND revoked_at IS NOT NULL`,
      )
      .get(inviteIds[0], inviteIds[1]) as { count: number };
    expect(revokedRows.count).toBe(2);

    const batchDeleted = await api('/api/admin/invites/batch', {
      method: 'POST',
      cookie: admin.cookie,
      csrf: admin.csrf,
      body: JSON.stringify({ action: 'delete', ids: inviteIds }),
    });
    expect(batchDeleted.response.status).toBe(200);
    expect(batchDeleted.body.updated).toBe(3);
    const remaining = db
      .prepare('SELECT COUNT(*) AS count FROM invite_codes WHERE id IN (?, ?, ?)')
      .get(inviteIds[0], inviteIds[1], inviteIds[2]) as { count: number };
    expect(remaining.count).toBe(0);

    const usedInvite = await api('/api/admin/invites', {
      method: 'POST',
      cookie: admin.cookie,
      csrf: admin.csrf,
      body: JSON.stringify({ count: 1, expiresInDays: 7, note: '已使用' }),
    });
    const used = (
      usedInvite.body.items as { id: number; code: string }[]
    )[0]!;
    const registered = await api('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        username: 'batchused',
        password: 'batchused12345',
        inviteCode: used.code,
      }),
    });
    expect(registered.response.status).toBe(201);
    const usedDelete = await api('/api/admin/invites/batch', {
      method: 'POST',
      cookie: admin.cookie,
      csrf: admin.csrf,
      body: JSON.stringify({ action: 'delete', ids: [used.id] }),
    });
    expect(usedDelete.response.status).toBe(200);
    expect(usedDelete.body.updated).toBe(0);
    expect(
      (usedDelete.body.skipped as { reason: string }[])[0]?.reason,
    ).toBe('used');
  });
});
