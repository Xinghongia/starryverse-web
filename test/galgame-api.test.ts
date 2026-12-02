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
  parseLibraryWorkQuery,
  parseWorkListQuery,
  setGalgameFetcherForTests,
} from '../server/galgame/client.js';
import { applyOutboundProxy } from '../server/net/outbound.js';

let server: Server | null = null;
let base = '';
let tempDir = '';
let upstreamCalls: string[] = [];
let upstreamStatus = 200;
let upstreamBody: unknown = { object: 'list', items: [], total: 0 };

function installFetcher(): void {
  setGalgameFetcherForTests(async (input) => {
    upstreamCalls.push(String(input));
    return new Response(JSON.stringify(upstreamBody), {
      status: upstreamStatus,
      headers: { 'content-type': 'application/json' },
    });
  });
}

async function api(
  pathname: string,
  init: RequestInit = {},
): Promise<{ response: Response; body: Record<string, unknown> }> {
  const response = await fetch(`${base}${pathname}`, init);
  const body = (await response.json().catch(() => ({}))) as Record<
    string,
    unknown
  >;
  return { response, body };
}

beforeEach(async () => {
  tempDir = mkdtempSync(path.join(tmpdir(), 'anime-republic-galgame-'));
  process.env.APP_DB_PATH = path.join(tempDir, 'app.sqlite');
  process.env.APP_SECRET = 'test-secret-'.padEnd(32, 'g');
  process.env.ADMIN_USERNAME = 'admin';
  process.env.ADMIN_PASSWORD = 'admin12345';
  resetSecretCacheForTests();
  resetRateLimitsForTests();
  applyOutboundProxy('');
  closeDatabase();
  await ensureAdminUser(getDatabase());
  upstreamCalls = [];
  upstreamStatus = 200;
  upstreamBody = { object: 'list', items: [], total: 0 };
  installFetcher();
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

describe('parseWorkListQuery', () => {
  it('使用默认值并强制 SFW', () => {
    const query = parseWorkListQuery(new URLSearchParams(), false);
    expect(query.page).toBe(1);
    expect(query.limit).toBe(24);
    expect(query.sort).toBe('resource_updated_desc');
    expect(query.includeNsfw).toBe(false);
    expect(query.resourcePlatforms).toEqual([]);
    expect(query.tagIds).toEqual([]);
  });

  it('修正页码和每页条数', () => {
    const query = parseWorkListQuery(
      new URLSearchParams({ page: '0', limit: '999' }),
      false,
    );
    expect(query.page).toBe(1);
    expect(query.limit).toBe(100);
    const huge = parseWorkListQuery(
      new URLSearchParams({ page: '999999' }),
      false,
    );
    expect(huge.page).toBe(10_000);
  });

  it('过滤未知枚举和非法年月', () => {
    const query = parseWorkListQuery(
      new URLSearchParams({
        sort: 'nope',
        resource_type: 'nope',
        resource_platforms: 'win,bad,and,win',
        resource_languages: 'zh-cn,xx',
        released_from: '2024-13',
        released_to: '2024',
        company_id: '0',
        min_rating: '99',
      }),
      false,
    );
    expect(query.sort).toBe('resource_updated_desc');
    expect(query.resourceType).toBeUndefined();
    expect(query.resourcePlatforms).toEqual(['win', 'and']);
    expect(query.resourceLanguages).toEqual(['zh-cn']);
    expect(query.releasedFrom).toBeUndefined();
    expect(query.releasedTo).toBe('2024');
    expect(query.companyId).toBeUndefined();
    expect(query.minRating).toBe(10);
  });

  it('标签最多保留 10 个并忽略非法值', () => {
    const ids = Array.from({ length: 12 }, (_, index) => String(index + 1));
    const query = parseWorkListQuery(
      new URLSearchParams({ tag_ids: `bad,${ids.join(',')}` }),
      false,
    );
    expect(query.tagIds).toHaveLength(10);
    expect(query.tagIds[0]).toBe('1');
    expect(query.tagIds).not.toContain('bad');
  });
});

describe('parseLibraryWorkQuery', () => {
  it('默认按人气排序并强制 SFW', () => {
    const query = parseLibraryWorkQuery(new URLSearchParams(), false);
    expect(query.page).toBe(1);
    expect(query.limit).toBe(24);
    expect(query.sort).toBe('popularity_desc');
    expect(query.includeNsfw).toBe(false);
    expect(query.q).toBeUndefined();
  });

  it('过滤未知排序和非法年月', () => {
    const query = parseLibraryWorkQuery(
      new URLSearchParams({
        sort: 'nope',
        released_from: '2024-13',
        released_to: '2023',
        q: '  兰斯  ',
      }),
      false,
    );
    expect(query.sort).toBe('popularity_desc');
    expect(query.releasedFrom).toBeUndefined();
    expect(query.releasedTo).toBe('2023');
    expect(query.q).toBe('兰斯');
  });
});

describe('Galgame 代理接口', () => {
  it('列表默认请求 SFW 并缓存', async () => {
    upstreamBody = { object: 'list', items: [{ id: '1' }], total: 1 };
    const first = await api('/api/galgame/works');
    expect(first.response.status).toBe(200);
    expect(first.body.total).toBe(1);
    expect(upstreamCalls).toHaveLength(1);
    const called = new URL(upstreamCalls[0]);
    expect(called.pathname).toBe('/api/v1/works');
    expect(called.searchParams.get('include_nsfw')).toBe('false');
    expect(called.searchParams.get('page')).toBe('1');
    expect(called.searchParams.get('limit')).toBe('24');

    const second = await api('/api/galgame/works');
    expect(second.response.status).toBe(200);
    expect(upstreamCalls).toHaveLength(1);
  });

  it('信息库走 library-works 并透传排序', async () => {
    upstreamBody = { object: 'list', items: [], total: 36_986 };
    const result = await api('/api/galgame/library?sort=released_desc&limit=10');
    expect(result.response.status).toBe(200);
    expect(result.body.total).toBe(36_986);
    const called = new URL(upstreamCalls[0]);
    expect(called.pathname).toBe('/api/v1/library-works');
    expect(called.searchParams.get('sort')).toBe('released_desc');
    expect(called.searchParams.get('limit')).toBe('10');
    expect(called.searchParams.get('include_nsfw')).toBe('false');
  });

  it('详情校验 id 并透传 include_nsfw=false', async () => {
    upstreamBody = { object: 'work', id: '7535' };
    const ok = await api('/api/galgame/works/7535');
    expect(ok.response.status).toBe(200);
    expect(upstreamCalls[0]).toContain('/works/7535');
    expect(upstreamCalls[0]).toContain('include_nsfw=false');

    const bad = await api('/api/galgame/works/abc');
    expect(bad.response.status).toBe(404);
  });

  it('搜索缺少关键词返回 400', async () => {
    const result = await api('/api/galgame/search');
    expect(result.response.status).toBe(400);
    expect(result.body.error).toBe('galgame_invalid_request');
    expect(upstreamCalls).toHaveLength(0);
  });

  it('下载接口只接受 POST 并短缓存', async () => {
    setGalgameFetcherForTests(async (input) => {
      upstreamCalls.push(String(input));
      const url = new URL(String(input));
      if (url.pathname.endsWith('/galgame-resources/84019')) {
        return new Response(
          JSON.stringify({
            object: 'galgame_resource',
            id: '84019',
            work: { id: '1', display_name: 'SFW', is_nsfw: false },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      return new Response(
        JSON.stringify({
          object: 'galgame_resource_download',
          download_urls: ['https://pan.baidu.com/s/1demo'],
          extraction_code: 'abcd',
          archive_password: '',
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    });
    const downloadCalls = () =>
      upstreamCalls.filter((url) =>
        url.includes('/galgame-resources/84019/downloads'),
      );

    const first = await api('/api/galgame/resources/84019/download', {
      method: 'POST',
    });
    expect(first.response.status).toBe(200);
    expect(first.body.extraction_code).toBe('abcd');
    expect(downloadCalls()).toHaveLength(1);

    const second = await api('/api/galgame/resources/84019/download', {
      method: 'POST',
    });
    expect(second.response.status).toBe(200);
    expect(downloadCalls()).toHaveLength(1);

    const wrongMethod = await api('/api/galgame/resources/84019/download');
    expect(wrongMethod.response.status).toBe(405);
  });

  it('上游 429 带 Retry-After', async () => {
    upstreamStatus = 429;
    upstreamBody = { title: 'rate limited' };
    const result = await api('/api/galgame/works');
    expect(result.response.status).toBe(429);
    expect(result.response.headers.get('retry-after')).toBeTruthy();
    expect(result.body.error).toBe('galgame_rate_limited');
  });

  it('未知路由返回 404', async () => {
    const result = await api('/api/galgame/nope');
    expect(result.response.status).toBe(404);
  });
});
