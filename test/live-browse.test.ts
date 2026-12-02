/**
 * 真实联网探针（默认跳过）：查看分类筛选维度与排序结果。
 *
 * MYUKO_LIVE=1 npx vitest run test/live-browse.test.ts \
 *   --reporter=verbose --disableConsoleIntercept
 */
import { describe, expect, it } from 'vitest';
import { ApiClient, MemoryStore, MyukoApi } from '../src/lib/myuko';

const live = process.env.MYUKO_LIVE === '1';

describe.skipIf(!live)('分类筛选探针', () => {
  it(
    '列出分区筛选维度并试一页排序',
    async () => {
      const client = new ApiClient({
        store: new MemoryStore(),
        disableAddressing: true,
        timeoutMs: 30_000,
      });
      await client.initialize();
      const api = new MyukoApi(client);
      const channels = await api.channels();
      const anime = channels.find((channel) => channel.name === '日漫');

      for (const [label, channelId] of [
        ['全站', ''],
        ['日漫', anime?.id ?? ''],
      ] as const) {
        const dimensions = await api.filterDimensions(channelId);
        console.log(`--- ${label} (${channelId}) ---`);
        for (const dimension of dimensions) {
          console.log(
            `${dimension.code} / ${dimension.name} / ` +
              dimension.options.map((option) => `${option.id}:${option.name}`).join(', '),
          );
        }
      }

      const page = await api.categoryList({
        categoryId: anime?.id ?? '',
        sort: 'hottest',
        page: 1,
        size: 5,
      });
      console.log(
        `hottest page: total=${page.total} pages=${page.pages} / ` +
          page.videos.map((video) => video.title).join(' | '),
      );

      expect(channels.length).toBeGreaterThan(0);
    },
    120_000,
  );
});
