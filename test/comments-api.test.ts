import { describe, expect, it } from 'vitest';
import { ApiClient, ApiResult, MyukoApi } from '../src/lib/myuko';

interface FakeCall {
  path: string;
  body: Record<string, unknown>;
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
        body: body ? (JSON.parse(body) as Record<string, unknown>) : {},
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

const comment = {
  id: '380178055048192000',
  videoId: '378554670907867136',
  userId: '318208226743193600',
  userNickname: '折枝最可爱啦',
  userAvatar: 'https://example.com/a.png',
  parentId: '0',
  rootId: '0',
  replyToUserId: '0',
  replyToCommentId: '0',
  content: '测试评论',
  likeCount: 6380,
  replyCount: 26,
  episodeNum: 0,
  floorNumber: 0,
  createdAt: 1794708711000,
  updatedAt: 1794708711000,
  isDeleted: false,
  isTop: 0,
  reportableTarget: true,
  voteStatus: 0,
  authorType: 'user',
  children: [
    {
      id: '382913416948293632',
      userId: '318254361683550209',
      userNickname: '百事藿乐',
      content: '以前的版本可以改',
      parentId: '380178055048192000',
      rootId: '380178055048192000',
      replyToUserNickname: '乙坂有辉',
      createdAt: 1795360872000,
      voteStatus: 1,
      isDeleted: false,
    },
    {
      id: 'deleted-child',
      userId: '0',
      content: '已删除',
      isDeleted: true,
    },
  ],
};

describe('评论接口', () => {
  it('解析评论列表、前几条回复和分页', async () => {
    const calls: FakeCall[] = [];
    const api = makeApi(
      {
        '/api/v1/app/client/comment/list': {
          comments: [comment],
          pageinfo: { pages: 597, total: 5967 },
        },
      },
      calls,
    );
    const page = await api.commentList({ videoId: '378554670907867136' });
    expect(calls[0]).toMatchObject({
      path: '/api/v1/app/client/comment/list',
      body: {
        videoId: '378554670907867136',
        episodeNum: 1,
        pageIndex: 1,
        pageSize: 10,
        sortBy: 'hot',
      },
    });
    expect(page).toMatchObject({
      page: 1,
      pageSize: 10,
      total: 5967,
      pages: 597,
      hasMore: true,
    });
    expect(page.items).toHaveLength(1);
    expect(page.items[0]).toMatchObject({
      id: '380178055048192000',
      userNickname: '折枝最可爱啦',
      likeCount: 6380,
      replyCount: 26,
      isTop: false,
      canReport: true,
      liked: false,
      isSelf: false,
    });
    expect(page.items[0].children).toHaveLength(1);
    expect(page.items[0].children[0]).toMatchObject({
      id: '382913416948293632',
      liked: true,
      replyToUserNickname: '乙坂有辉',
    });
  });

  it('解析回复列表并识别下一页', async () => {
    const calls: FakeCall[] = [];
    const api = makeApi(
      {
        '/api/v1/app/client/comment/replies': {
          replies: [comment.children[0]],
          pageinfo: { total: 25, pages: 2 },
        },
      },
      calls,
    );
    const page = await api.commentReplies({ rootId: '380178055048192000' });
    expect(calls[0].body).toEqual({
      rootId: '380178055048192000',
      pageIndex: 1,
      pageSize: 20,
      sortBy: 'hot',
    });
    expect(page.items).toHaveLength(1);
    expect(page.total).toBe(25);
    expect(page.hasMore).toBe(true);
  });

  it('发表回复时提交四个目标 ID，并把新评论标记为自己', async () => {
    const calls: FakeCall[] = [];
    const api = makeApi(
      {
        '/api/v1/app/client/comment/create': {
          comment: { id: 'new-1', content: '回复内容', userNickname: '我' },
        },
      },
      calls,
    );
    const item = await api.commentCreate({
      videoId: '378554670907867136',
      episodeNum: 3,
      content: '回复内容',
      parentId: '382913416948293632',
      rootId: '380178055048192000',
      replyToUserId: '318254361683550209',
      replyToCommentId: '382913416948293632',
    });
    expect(calls[0].body).toMatchObject({
      videoId: '378554670907867136',
      episodeNum: 3,
      content: '回复内容',
      parentId: '382913416948293632',
      rootId: '380178055048192000',
      replyToUserId: '318254361683550209',
      replyToCommentId: '382913416948293632',
    });
    expect(item).toMatchObject({ id: 'new-1', isSelf: true });
  });

  it('顶层评论的目标 ID 默认全是 0，集数最小为 1', async () => {
    const calls: FakeCall[] = [];
    const api = makeApi({}, calls);
    await api.commentCreate({
      videoId: 'v1',
      episodeNum: 0,
      content: '顶层评论',
    });
    expect(calls[0].body).toMatchObject({
      episodeNum: 1,
      parentId: '0',
      rootId: '0',
      replyToUserId: '0',
      replyToCommentId: '0',
    });
  });

  it('删除、举报和点赞使用官方字段', async () => {
    const calls: FakeCall[] = [];
    const api = makeApi(
      {
        '/api/v1/app/client/interaction/operate': {
          state: { targetId: 'c1', voteStatus: 1, likeCount: 5 },
        },
      },
      calls,
    );
    await api.commentDelete('c1');
    await api.commentReport({
      commentId: 'c1',
      reason: 'spoiler',
      detail: '剧透',
      blockAuthor: true,
    });
    const state = await api.commentToggleLike({
      commentId: 'c1',
      liked: false,
      likeCount: 4,
    });
    expect(calls[0]).toMatchObject({
      path: '/api/v1/app/client/comment/delete',
      body: { commentId: 'c1' },
    });
    expect(calls[1]).toMatchObject({
      path: '/api/v1/app/client/comment/report',
      body: {
        commentId: 'c1',
        reasonType: 'spoiler',
        reasonDetail: '剧透',
        blockAuthor: true,
      },
    });
    expect(calls[2]).toMatchObject({
      path: '/api/v1/app/client/interaction/operate',
      body: { targetId: 'c1', targetType: 2, actionType: 2 },
    });
    expect(state).toEqual({ targetId: 'c1', liked: true, likeCount: 5 });
  });

  it('点赞响应缺少状态时按乐观值兜底', async () => {
    const api = makeApi({});
    const state = await api.commentToggleLike({
      commentId: 'c1',
      liked: true,
      likeCount: 3,
    });
    expect(state).toEqual({ targetId: 'c1', liked: false, likeCount: 2 });
  });

  it('data.success 为 false 时抛出服务端提示', async () => {
    const client = {
      profile: { deviceId: 'test-device', appVersion: '1.0.8' },
      call: async () =>
        new ApiResult(
          200,
          {
            success: true,
            code: 200,
            data: { success: false, message: '评论内容太短' },
          },
          new Uint8Array(),
        ),
    } as unknown as ApiClient;
    const api = new MyukoApi(client);
    await expect(
      api.commentCreate({ videoId: 'v1', episodeNum: 1, content: 'a' }),
    ).rejects.toMatchObject({ message: '评论内容太短' });
  });
});

describe('弹幕接口', () => {
  it('解析弹幕列表、去重排序并修正颜色', async () => {
    const calls: FakeCall[] = [];
    const api = makeApi(
      {
        '/api/v1/app/client/comment/danmaku': {
          list: [
            {
              id: 'd2',
              text: '后面的',
              time: 5000,
              type: 2,
              color: '#FFE2452C',
            },
            {
              id: 'd1',
              text: '前面的',
              time: 1000,
              type: 0,
              color: '#ffffff',
            },
            { id: 'd1', text: '重复', time: 1000 },
            { id: 'd3', text: '', time: 2000 },
          ],
          total: 3,
          poolKey: 'v:1:p:cn:e:1',
        },
      },
      calls,
    );
    const feed = await api.danmakuList({
      videoId: 'v1',
      playerName: 'cn',
      episodeNum: 1,
    });
    expect(calls[0].body).toEqual({
      videoId: 'v1',
      playerName: 'cn',
      episodeNum: 1,
    });
    expect(feed.total).toBe(3);
    expect(feed.poolKey).toBe('v:1:p:cn:e:1');
    expect(feed.items.map((item) => item.id)).toEqual(['d1', 'd2']);
    expect(feed.items[0].color).toBe('#FFFFFF');
    expect(feed.items[1]).toMatchObject({ type: 2, color: '#E2452C' });
  });

  it('发送弹幕提交线路代码、模式与颜色', async () => {
    const calls: FakeCall[] = [];
    const api = makeApi(
      {
        '/api/v1/app/client/comment/send': {
          id: 'd9',
          poolKey: 'pool',
          timeOffset: 12000,
        },
      },
      calls,
    );
    const result = await api.danmakuSend({
      videoId: 'v1',
      content: '好耶',
      timeOffset: 12000,
      mode: 2,
      color: '#FF3B30',
      playerName: 'cn',
      episodeNum: 3,
    });
    expect(calls[0].body).toEqual({
      videoId: 'v1',
      content: '好耶',
      timeOffset: 12000,
      mode: 2,
      color: '#FF3B30',
      playerName: 'cn',
      episodeNum: 3,
      skinId: '0',
    });
    expect(result).toEqual({ id: 'd9', poolKey: 'pool', timeOffset: 12000 });
  });

  it('发送响应缺少 timeOffset 时用请求时间兜底', async () => {
    const api = makeApi({});
    const result = await api.danmakuSend({
      videoId: 'v1',
      content: '好耶',
      timeOffset: 8000,
      mode: 1,
      color: '#FFFFFF',
      playerName: 'cn',
      episodeNum: 1,
      fontSize: 20,
    });
    expect(result.timeOffset).toBe(8000);
  });
});
