/**
 * 真实联网探针（默认跳过）：查看各分区 banner 数量。
 *
 * MYUKO_LIVE=1 npx vitest run test/live-banners.test.ts \
 *   --reporter=verbose --disableConsoleIntercept
 */
import { describe, expect, it } from 'vitest';
import {
  ApiClient,
  MemoryStore,
  MyukoApi,
  RECOMMEND_CATEGORY_ID,
} from '../src/lib/myuko';

const live = process.env.MYUKO_LIVE === '1';

describe.skipIf(!live)('分区轮播探针', () => {
  it(
    '列出分区与每个分区的 banner 数量',
    async () => {
      const client = new ApiClient({
        store: new MemoryStore(),
        disableAddressing: true,
        timeoutMs: 30_000,
      });
      await client.initialize();
      const api = new MyukoApi(client);

      const channels = await api.channels();
      console.log(
        'channels:\n' +
          channels.map((channel) => `${channel.id} / ${channel.name} / ${channel.code}`).join('\n'),
      );

      const recommend = await api.banners(RECOMMEND_CATEGORY_ID);
      console.log(
        `recommend banners: ${recommend.length} / ${recommend.map((banner) => banner.title).join(' | ')}`,
      );

      for (const channel of channels.slice(0, 8)) {
        try {
          const banners = await api.banners(channel.id);
          console.log(
            `${channel.name}(${channel.id}) banners: ${banners.length} / ` +
              banners
                .map((banner) => `${banner.title}[${banner.linkType}/${banner.linkId}]`)
                .join(' | '),
          );
        } catch (error) {
          console.log(`${channel.name}(${channel.id}) error: ${String(error)}`);
        }
      }

      expect(channels.length).toBeGreaterThan(0);
    },
    120_000,
  );
});
