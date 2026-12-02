/**
 * 评论/弹幕真实联网探针（默认跳过）。
 *
 * 运行：
 *   MYUKO_LIVE=1 npx vitest run test/live-comments.test.ts
 */
import { describe, expect, it } from 'vitest';
import { ApiClient, MemoryStore, MyukoApi, RECOMMEND_CATEGORY_ID } from '../src/lib/myuko';

const live = process.env.MYUKO_LIVE === '1';

describe.skipIf(!live)('评论/弹幕真实联网探针', () => {
  it(
    '匿名读取评论与弹幕',
    async () => {
      const client = new ApiClient({
        store: new MemoryStore(),
        disableAddressing: true,
        timeoutMs: 30_000,
      });
      await client.initialize();
      const api = new MyukoApi(client);
      const modules = await api.videoModules(RECOMMEND_CATEGORY_ID);
      const video = modules[0].items[0];
      const detail = await api.videoDetail(video.id);
      const player = detail.players[0];
      const episodes = await api.episodes(video.id, player.code);
      const episode = episodes[0];

      const comments = await client.call(
        'POST',
        '/api/v1/app/client/comment/list',
        JSON.stringify({
          videoId: video.id,
          episodeNum: 1,
          pageIndex: 1,
          pageSize: 10,
          sortBy: 'hot',
        }),
        { auth: false },
      );
      console.log('评论 HTTP', comments.status, 'code', comments.code, 'msg', comments.message);
      console.log('评论 data keys', Object.keys(comments.data ?? {}));
      const commentList = comments.data?.comments;
      if (Array.isArray(commentList) && commentList[0]) {
        console.log('评论第一条', JSON.stringify(commentList[0], null, 2).slice(0, 4000));
      }
      console.log('评论 pageinfo', JSON.stringify(comments.data?.pageinfo));

      const danmaku = await client.call(
        'POST',
        '/api/v1/app/client/comment/danmaku',
        JSON.stringify({
          videoId: video.id,
          playerName: player.code,
          episodeNum: episode.num,
        }),
        { auth: false },
      );
      console.log('弹幕 HTTP', danmaku.status, 'code', danmaku.code, 'msg', danmaku.message);
      console.log('弹幕 data keys', Object.keys(danmaku.data ?? {}));
      const list = danmaku.data?.list;
      if (Array.isArray(list) && list[0]) {
        console.log('弹幕第一条', JSON.stringify(list[0], null, 2).slice(0, 3000));
      }
      console.log('弹幕 total', danmaku.data?.total, 'poolKey', danmaku.data?.poolKey);

      const rootId = (commentList as Array<Record<string, unknown>> | undefined)?.find(
        (item) => (item.replyCount as number) > 0,
      )?.id as string | undefined;
      if (rootId) {
        const replies = await client.call(
          'POST',
          '/api/v1/app/client/comment/replies',
          JSON.stringify({ rootId, pageIndex: 1, pageSize: 20, sortBy: 'hot' }),
          { auth: false },
        );
        console.log(
          '回复 HTTP',
          replies.status,
          'code',
          replies.code,
          'data keys',
          Object.keys(replies.data ?? {}),
        );
        const replyList = replies.data?.replies;
        if (Array.isArray(replyList) && replyList[0]) {
          console.log('回复第一条', JSON.stringify(replyList[0], null, 2).slice(0, 2500));
        }
        console.log('回复 pageinfo', JSON.stringify(replies.data?.pageinfo));
      }

      const anonCreate = await client.call(
        'POST',
        '/api/v1/app/client/comment/create',
        JSON.stringify({
          videoId: video.id,
          episodeNum: 1,
          content: 'probe',
          parentId: '0',
          rootId: '0',
          replyToUserId: '0',
          replyToCommentId: '0',
        }),
        { auth: false },
      );
      console.log('匿名评论 HTTP', anonCreate.status, 'code', anonCreate.code, 'msg', anonCreate.message);

      const anonSend = await client.call(
        'POST',
        '/api/v1/app/client/comment/send',
        JSON.stringify({
          videoId: video.id,
          content: 'probe',
          timeOffset: 0,
          mode: 1,
          color: '#FFFFFF',
          playerName: player.code,
          episodeNum: episode.num,
          skinId: '0',
        }),
        { auth: false },
      );
      console.log('匿名弹幕 HTTP', anonSend.status, 'code', anonSend.code, 'msg', anonSend.message);

      expect(comments.status).toBe(200);
      expect(danmaku.status).toBe(200);
    },
    120_000,
  );
});
