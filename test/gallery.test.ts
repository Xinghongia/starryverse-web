import { createCipheriv, randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  decodeEntities,
  extractImages,
  extractVideoId,
  isGalleryImageUrl,
} from '../server/gallery/client.js';
import {
  decryptVideoUrl,
  isAllowedSegmentUrl,
  isAllowedVariantUrl,
} from '../server/gallery/video.js';
import {
  applyOutboundChannels,
  applyOutboundProxy,
  normalizeOutboundChannels,
  normalizeProxyUrl,
  outboundProxyUrlFor,
} from '../server/net/outbound.js';
import {
  DEFAULT_GALLERY_VIEW,
  GALLERY_VIEW_KEY,
  readGalleryViewSettings,
  writeGalleryViewSettings,
} from '../src/lib/gallery/view-settings.js';

describe('美图 HTML 解析', () => {
  it('解码 HTML 实体', () => {
    expect(
      decodeEntities('Byoru &#8211; &#8220;66 photos&#8221; &amp; more'),
    ).toBe('Byoru – “66 photos” & more');
    expect(decodeEntities('&#x4E2D;&#25991;')).toBe('中文');
  });

  it('只提取官网 uploads 里的图片', () => {
    const html = `
      <img src="https://cosplaytele.com/wp-content/uploads/2026/11/a_result.webp">
      <img data-src="https://cosplaytele.com/wp-content/uploads/2026/11/b_result.webp">
      <img src="https://example.com/c.jpg">
      <img src="https://cosplaytele.com/wp-content/uploads/2026/11/a_result.webp">
      <img src="https://cosplaytele.com/wp-content/uploads/2026/11/not-an-image.txt">
    `;
    expect(extractImages(html)).toEqual([
      'https://cosplaytele.com/wp-content/uploads/2026/11/a_result.webp',
      'https://cosplaytele.com/wp-content/uploads/2026/11/b_result.webp',
    ]);
  });

  it('识别 cossora 视频 iframe', () => {
    expect(
      extractVideoId(
        '<iframe src="https://cossora.stream/embed/49cba002-dfed-4b29-bc9e-9a4e20d60b61"></iframe>',
      ),
    ).toBe('49cba002-dfed-4b29-bc9e-9a4e20d60b61');
    expect(extractVideoId('<iframe src="https://example.com/embed/x"></iframe>')).toBe(
      '',
    );
  });

  it('校验图片地址', () => {
    expect(
      isGalleryImageUrl(
        'https://cosplaytele.com/wp-content/uploads/2026/11/a_result.webp',
      ),
    ).toBe(true);
    expect(
      isGalleryImageUrl('https://cosplaytele.com/wp-content/uploads/a.jpg'),
    ).toBe(true);
    expect(isGalleryImageUrl('https://cosplaytele.com/foo/a.jpg')).toBe(false);
    expect(isGalleryImageUrl('http://cosplaytele.com/wp-content/uploads/a.jpg')).toBe(
      false,
    );
    expect(
      isGalleryImageUrl('https://evil.example/wp-content/uploads/a.jpg'),
    ).toBe(false);
  });
});

describe('视频解密与 URL 白名单', () => {
  const key = '0c8f8e94bc98e563426531bdfedbf6b6';

  function embedHtml(url: string): string {
    const iv = randomBytes(16);
    const cipher = createCipheriv('aes-256-cbc', Buffer.from(key, 'utf8'), iv);
    const encrypted = Buffer.concat([
      cipher.update(url, 'utf8'),
      cipher.final(),
    ]);
    const blob = Buffer.concat([iv, encrypted]).toString('base64');
    return `<script>const videoURL = '${blob}';const v = decryptLink(videoURL, '${key}');</script>`;
  }

  it('AES-256-CBC 解密出 m3u8', () => {
    const url =
      'https://cossora.stream/api-embed/49cba002-dfed-4b29-bc9e-9a4e20d60b61/index.m3u8?token=abc';
    expect(decryptVideoUrl(embedHtml(url))).toBe(url);
  });

  it('非 cossora 地址或坏数据返回空字符串', () => {
    expect(
      decryptVideoUrl(embedHtml('https://evil.example/index.m3u8')),
    ).toBe('');
    expect(decryptVideoUrl('<html></html>')).toBe('');
    expect(decryptVideoUrl(`<script>const videoURL = 'AAAA';</script>`)).toBe(
      '',
    );
  });

  it('只允许 cossora 的播放列表和分片', () => {
    expect(
      isAllowedVariantUrl(
        'https://cossora.stream/api-embed/49cba002-dfed-4b29-bc9e-9a4e20d60b61/master_1920p.m3u8?token=x',
      ),
    ).toBe(true);
    expect(
      isAllowedVariantUrl(
        'https://evil.example/api-embed/49cba002-dfed-4b29-bc9e-9a4e20d60b61/index.m3u8',
      ),
    ).toBe(false);
    expect(
      isAllowedSegmentUrl(
        'https://hls-cdn.cossora.stream/49cba002-dfed-4b29-bc9e-9a4e20d60b61/master_1920_000.ts',
      ),
    ).toBe(true);
    expect(
      isAllowedSegmentUrl(
        'https://hls-cdn.cossora.stream/other/master_1920_000.ts',
      ),
    ).toBe(false);
  });
});

describe('出站代理地址', () => {
  it('只接受 http/https，且不带账号密码', () => {
    expect(normalizeProxyUrl('http://127.0.0.1:7897/')).toBe(
      'http://127.0.0.1:7897',
    );
    expect(normalizeProxyUrl('  ')).toBe('');
    expect(() => normalizeProxyUrl('ftp://127.0.0.1:7897')).toThrow(
      '代理只支持',
    );
    expect(() => normalizeProxyUrl('http://user:pass@127.0.0.1:7897')).toThrow(
      '不要带用户名',
    );
    expect(() => normalizeProxyUrl('not a url')).toThrow('格式不正确');
  });

  it('频道线路默认只代理美图，坏值回退默认', () => {
    expect(normalizeOutboundChannels(null)).toEqual({
      gallery: 'proxy',
      galgame: 'direct',
      jm: 'direct',
      myuko: 'direct',
      fanqie: 'direct',
      imagebed: 'direct',
      wenku8: 'direct',
    });
    expect(
      normalizeOutboundChannels({
        gallery: 'direct',
        jm: 'proxy',
        myuko: 'both',
        unknown: 'proxy',
      }),
    ).toEqual({
      gallery: 'direct',
      galgame: 'direct',
      jm: 'proxy',
      myuko: 'direct',
      fanqie: 'direct',
      imagebed: 'direct',
      wenku8: 'direct',
    });
  });

  it('只有选了代理的频道才拿到代理地址', () => {
    applyOutboundProxy('http://127.0.0.1:7897');
    applyOutboundChannels({ gallery: 'proxy', jm: 'direct' });
    expect(outboundProxyUrlFor('gallery')).toBe('http://127.0.0.1:7897');
    expect(outboundProxyUrlFor('jm')).toBe('');
    expect(outboundProxyUrlFor('myuko')).toBe('');
    applyOutboundProxy('');
    expect(outboundProxyUrlFor('gallery')).toBe('');
    applyOutboundChannels({});
  });
});

describe('美图阅读设置', () => {
  function memoryStorage() {
    const map = new Map<string, string>();
    return {
      map,
      getItem: (key: string) => map.get(key) ?? null,
      setItem: (key: string, value: string) => {
        map.set(key, value);
      },
    };
  }

  it('默认一行一张、原图、中号', () => {
    const storage = memoryStorage();
    expect(readGalleryViewSettings(storage)).toEqual(DEFAULT_GALLERY_VIEW);
    expect(DEFAULT_GALLERY_VIEW).toEqual({
      columns: 1,
      quality: 'original',
      size: 'medium',
    });
  });

  it('保存和读取偏好，坏数据回退默认', () => {
    const storage = memoryStorage();
    writeGalleryViewSettings(
      { columns: 3, quality: 'thumb', size: 'large' },
      storage,
    );
    expect(readGalleryViewSettings(storage)).toEqual({
      columns: 3,
      quality: 'thumb',
      size: 'large',
    });
    storage.setItem(GALLERY_VIEW_KEY, '{bad json');
    expect(readGalleryViewSettings(storage)).toEqual(DEFAULT_GALLERY_VIEW);
    storage.setItem(
      GALLERY_VIEW_KEY,
      JSON.stringify({ columns: 9, quality: 'x', size: 'huge' }),
    );
    expect(readGalleryViewSettings(storage)).toEqual(DEFAULT_GALLERY_VIEW);
  });
});
