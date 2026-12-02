import { generateKeyPairSync } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { ApiClient, ApiResult, MyukoApi } from '../src/lib/myuko';

interface FakeCall {
  path: string;
  body: Record<string, unknown>;
  rawBody: string;
  options?: { encrypt?: boolean; auth?: boolean };
}

function makeApi(
  responses: Record<string, unknown>,
  calls: FakeCall[] = [],
): MyukoApi {
  const client = {
    profile: { deviceId: 'test-device', appVersion: '1.0.8' },
    call: async (
      _method: string,
      path: string,
      body?: string,
      options?: { encrypt?: boolean; auth?: boolean },
    ) => {
      calls.push({
        path,
        rawBody: body ?? '',
        body: body ? JSON.parse(body) : {},
        options,
      });
      return new ApiResult(
        200,
        { success: true, code: 200, data: responses[path] ?? {} },
        new Uint8Array(),
      );
    },
  } as unknown as ApiClient;
  return new MyukoApi(client);
}

describe('收藏接口', () => {
  it('解析收藏列表与分页', async () => {
    const api = makeApi({
      '/api/v1/app/client/favorite/list': {
        userFavorites: [
          {
            id: 'fav-1',
            targetId: 'video-1',
            videoName: '测试作品',
            coverUrl: 'https://example.com/a.jpg',
            watchProgress: '已看完第4集',
            episodeNum: '第4集',
            typeItemName: '日漫',
            updateSchedule: '8#周三21:00更',
            totalEpisodes: 12,
            currentEpisodes: 8,
            watchEpisodeNum: 4,
            watchProgressMs: 120000,
            watchStatus: 3,
            createdAt: 1700000000000,
          },
        ],
        pageinfo: { total: 1, pages: 1 },
      },
    });
    const page = await api.favoriteList();
    expect(page.total).toBe(1);
    expect(page.items[0]).toMatchObject({
      id: 'fav-1',
      targetId: 'video-1',
      videoName: '测试作品',
      watchProgress: '已看完第4集',
      currentEpisodes: 8,
    });
  });

  it('收藏与取消收藏使用正确的请求体', async () => {
    const calls: FakeCall[] = [];
    const api = makeApi(
      {
        '/api/v1/app/client/favorite/create': { success: true, id: 'fav-9' },
        '/api/v1/app/client/favorite/delete': { success: true },
      },
      calls,
    );
    const id = await api.favoriteCreate('video-9');
    expect(id).toBe('fav-9');
    await api.favoriteDelete(id);
    expect(calls[0]).toMatchObject({
      path: '/api/v1/app/client/favorite/create',
      body: { targetId: 'video-9', targetType: 1 },
    });
    expect(calls[1]).toMatchObject({
      path: '/api/v1/app/client/favorite/delete',
      body: { id: 'fav-9' },
    });
  });

  it('收藏状态读取 statusMap', async () => {
    const api = makeApi({
      '/api/v1/app/client/favorite/status': { statusMap: { 'video-1': true } },
    });
    expect(await api.favoriteStatus('video-1')).toBe(true);
  });
});

describe('追番订阅', () => {
  it('保留 18 位 ID 的原始数字，不被 JS 精度截断', async () => {
    const calls: FakeCall[] = [];
    const api = makeApi({}, calls);
    const videoId = '318186711601770526';
    await api.subscribeVideo(videoId, true);
    await api.subscribeVideo(videoId, false);
    expect(calls[0].rawBody).toBe(`{"videoId":${videoId},"status":1}`);
    expect(calls[1].rawBody).toBe(`{"videoId":${videoId},"status":2}`);
  });

  it('非数字 ID 直接报错', async () => {
    const api = makeApi({});
    await expect(api.subscribeVideo('abc', true)).rejects.toThrow('作品 ID');
  });
});

describe('放送日历', () => {
  it('按时间分组解析作品与订阅状态', async () => {
    const calls: FakeCall[] = [];
    const api = makeApi(
      {
        '/api/v1/app/client/schedule/calendar': {
          data: [
            {
              updateTime: '00:30',
              videoCalendarData: [
                {
                  videoId: '363726371690917888',
                  videoName: '新网球王子',
                  coverUrl: 'https://example.com/b.jpg',
                  episodeNum: '更新至第9集',
                  updateDesc: '9#周四00:30更',
                  categoryName: '日漫',
                  typeItemName: '运动',
                  isSubscribed: 1,
                },
              ],
            },
          ],
        },
      },
      calls,
    );
    const day = await api.calendar('2026-11-26');
    expect(day.date).toBe('2026-11-26');
    expect(day.groups).toHaveLength(1);
    expect(day.groups[0].updateTime).toBe('00:30');
    expect(day.groups[0].videos[0]).toMatchObject({
      videoId: '363726371690917888',
      videoName: '新网球王子',
      isSubscribed: true,
    });
    expect(calls[0].body).toEqual({
      playDate: '2026-11-26',
      pageIndex: 1,
      pageSize: 100,
    });
  });
});

describe('播放记录', () => {
  it('解析历史列表', async () => {
    const api = makeApi({
      '/api/v1/app/client/history/list': {
        playHistorys: [
          {
            id: 'h-1',
            videoId: 'video-1',
            videoName: '测试作品',
            coverUrl: 'https://example.com/a.jpg',
            episodeNum: 4,
            playProgress: 1285000,
            totalDuration: 1440000,
            lastPlayTime: 1700000000000,
            playStatus: 1,
            updateSchedule: '',
            totalEpisodes: 12,
            currentEpisodes: 8,
          },
        ],
        pageinfo: { total: 1, pages: 1 },
      },
    });
    const page = await api.playHistory();
    expect(page.items[0]).toMatchObject({
      videoId: 'video-1',
      episodeNum: 4,
      playProgress: 1285000,
      totalDuration: 1440000,
    });
  });

  it('删除记录用明文 JSON 和作品 ID', async () => {
    const calls: FakeCall[] = [];
    const api = makeApi(
      {
        '/api/v1/app/play_history/batchDelete': {
          deleted: ['video-1', 'video-2'],
        },
      },
      calls,
    );
    const deleted = await api.deletePlayHistory(['video-1', 'video-2', 'video-1']);
    expect(deleted).toBe(2);
    expect(calls[0].path).toBe('/api/v1/app/play_history/batchDelete');
    expect(calls[0].options).toMatchObject({ encrypt: false });
    expect(calls[0].body).toEqual({ videoIds: ['video-1', 'video-2'] });
  });

  it('上报进度字段与毫秒单位正确', async () => {
    const calls: FakeCall[] = [];
    const api = makeApi({}, calls);
    await api.uploadPlayHistory({
      videoId: 'video-1',
      episodeNum: 4,
      positionMs: 1285000,
      durationMs: 1440000,
      playerCode: 'cn',
    });
    expect(calls[0].path).toBe('/api/v1/app/client/history/upload');
    expect(calls[0].body).toMatchObject({
      videoId: 'video-1',
      episodeNum: 4,
      playProgress: 1285000,
      playDuration: 1285000,
      totalDuration: 1440000,
      playStatus: 1,
      videoSource: 'cn',
      deviceId: 'test-device',
      platform: 'android',
      reportSource: 'app',
      appVersion: '1.0.8',
    });
  });
});

function makeAccountApi(
  responses: Record<string, unknown>,
  calls: FakeCall[] = [],
) {
  let adopted: unknown = null;
  const client = {
    profile: { deviceId: 'test-device', appVersion: '1.0.8' },
    currentSession: null,
    call: async (_method: string, path: string, body?: string) => {
      calls.push({
        path,
        rawBody: body ?? '',
        body: body ? JSON.parse(body) : {},
      });
      return new ApiResult(
        200,
        { success: true, code: 200, data: responses[path] ?? {} },
        new Uint8Array(),
      );
    },
    adoptSession: async (session: unknown) => {
      adopted = session;
    },
  } as unknown as ApiClient;
  return {
    api: new MyukoApi(client),
    adopted: () => adopted,
  };
}

describe('账号接口', () => {
  it('解析邮箱白名单与密码规则', async () => {
    const { api } = makeAccountApi({
      '/api/v1/app/client/auth/listEmailWhitelist': {
        items: [{ suffix: '@qq.com', description: 'QQ 邮箱' }],
      },
      '/api/v1/app/client/auth/passwordPolicy': {
        minLength: 8,
        maxLength: 24,
        requireLetter: true,
        requireNumber: true,
        requireSpecial: false,
      },
    });
    expect(await api.emailWhitelist()).toEqual([
      { suffix: '@qq.com', description: 'QQ 邮箱' },
    ]);
    expect(await api.passwordPolicy()).toEqual({
      minLength: 8,
      maxLength: 24,
      requireLetter: true,
      requireNumber: true,
      requireSpecial: false,
    });
  });

  it('注册请求对两个密码做 RSA 加密并自动写入会话', async () => {
    const { publicKey } = generateKeyPairSync('rsa', { modulusLength: 1024 });
    const publicKeyPem = publicKey
      .export({ type: 'spki', format: 'pem' })
      .toString();
    const calls: FakeCall[] = [];
    const { api, adopted } = makeAccountApi(
      {
        '/api/v1/app/client/auth/encryptKey': { publicKey: publicKeyPem },
        '/api/v1/app/client/auth/register': {
          token: 'token-1',
          refreshToken: 'refresh-1',
          expireTime: 1700000000000,
          refreshExpireTime: 1800000000000,
          user: {
            id: 'u-1',
            nickname: '星鸿',
            avatar: '',
            email: 'a@b.com',
          },
        },
      },
      calls,
    );
    const outcome = await api.register({
      email: 'a@b.com',
      verifyCode: '123456',
      password: 'secret123',
      passwordConfirm: 'secret123',
      inviteCode: 'INV',
    });
    expect(outcome.session.nickname).toBe('星鸿');
    expect(adopted()).toMatchObject({ token: 'token-1', userId: 'u-1' });
    const registerCall = calls.find(
      (call) => call.path === '/api/v1/app/client/auth/register',
    );
    expect(registerCall?.body).toMatchObject({
      email: 'a@b.com',
      verifyCode: '123456',
      agreeTerms: true,
      inviteCode: 'INV',
      deviceId: '',
    });
    expect(registerCall?.body.password).not.toBe('secret123');
    expect(registerCall?.body.passwordConfirm).not.toBe('secret123');
    expect(String(registerCall?.body.password).length).toBeGreaterThan(100);
  });
});
