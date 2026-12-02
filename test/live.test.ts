/**
 * 真实联网探针（默认跳过）。
 *
 * 运行：
 *   MYUKO_LIVE=1 npx vitest run test/live.test.ts
 *
 * 会真实访问官方接口、注册一台模拟设备并拉取首页数据。
 * Node 环境没有 CORS 限制，这里验证的是协议层本身。
 */
import { describe, expect, it } from 'vitest';
import { ApiClient, MemoryStore, MyukoApi, RECOMMEND_CATEGORY_ID } from '../src/lib/myuko';

const live = process.env.MYUKO_LIVE === '1';

describe.skipIf(!live)('真实联网探针', () => {
  it(
    '初始化、协商并拉取首页模块',
    async () => {
      const client = new ApiClient({
        store: new MemoryStore(),
        disableAddressing: true,
        timeoutMs: 30_000,
      });
      await client.initialize();
      expect(client.address).toContain('qbfbf.zshtys888.com');

      const api = new MyukoApi(client);
      const modules = await api.videoModules(RECOMMEND_CATEGORY_ID);
      console.log(
        modules.map((m) => `${m.name}(${m.kind}): ${m.items.length}`).join('\n'),
      );
      expect(modules.length).toBeGreaterThan(0);
      expect(modules[0].items.length).toBeGreaterThan(0);

      // 详情 → 剧集 → 清晰度
      const video = modules[0].items[0];
      const detail = await api.videoDetail(video.id);
      console.log(`详情: ${detail.title} / ${detail.players.length} 条线路`);
      expect(detail.id).toBe(video.id);
      expect(detail.players.length).toBeGreaterThan(0);

      const player = detail.players[0];
      const episodes = await api.episodes(video.id, player.code);
      console.log(`剧集: ${episodes.length} 集（${player.name}）`);
      expect(episodes.length).toBeGreaterThan(0);

      const qualities = await api.qualities(video.id, player.code, episodes[0].num);
      console.log(
        `清晰度: ${qualities.qualities.map((q) => q.label).join(', ')} / token=${qualities.exchangeToken.length}`,
      );
      expect(qualities.qualities.length).toBeGreaterThan(0);

      const source = await api.playSource({
        videoId: video.id,
        playerCode: player.code,
        episodeNum: episodes[0].num,
        quality: qualities.qualities[0],
        exchangeToken: qualities.exchangeToken,
      });
      console.log(
        `播放: ${source.type} ${source.height}p ${source.codec} ${source.url.slice(0, 100)}`,
      );
      expect(source.url).toMatch(/^https?:/);
    },
    120_000,
  );
});
