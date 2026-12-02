import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { describe, expect, it } from 'vitest';
import { handleBackgrounds } from '../server/backgrounds';
import {
  buildFileUrl,
  classifyDimensions,
  folderOrientation,
  groupItems,
  toBackgroundItem,
} from '../server/backgrounds-utils';

const options = {
  base: 'https://img.example.com',
  root: '背景图',
  landscapeDir: '横屏',
  portraitDir: '竖屏',
};

describe('图床背景图工具', () => {
  it('按宽高判断横竖和方形', () => {
    expect(classifyDimensions(1920, 1080)).toBe('landscape');
    expect(classifyDimensions(1080, 1920)).toBe('portrait');
    expect(classifyDimensions(1000, 1000)).toBe('square');
    expect(classifyDimensions(2000, 1900)).toBe('landscape');
    expect(classifyDimensions(1900, 2000)).toBe('portrait');
    expect(classifyDimensions(0, 0)).toBe('unknown');
  });

  it('目录优先于宽高', () => {
    expect(
      folderOrientation(
        '背景图/横屏/1.webp',
        '背景图',
        '横屏',
        '竖屏',
      ),
    ).toBe('landscape');
    expect(
      folderOrientation(
        '背景图/竖屏/1.webp',
        '背景图',
        '横屏',
        '竖屏',
      ),
    ).toBe('portrait');
    expect(
      folderOrientation(
        '背景图/1.webp',
        '背景图',
        '横屏',
        '竖屏',
      ),
    ).toBeNull();
  });

  it('中文、空格和特殊字符都编码进直链', () => {
    expect(buildFileUrl('https://img.example.com/', '背景图/横屏/a b#c.webp')).toBe(
      'https://img.example.com/file/%E8%83%8C%E6%99%AF%E5%9B%BE/%E6%A8%AA%E5%B1%8F/a%20b%23c.webp',
    );
  });

  it('只收背景目录里的图片，并合并元数据', () => {
    expect(
      toBackgroundItem(
        {
          name: '背景图/横屏/a.webp',
          metadata: {
            Width: 1000,
            Height: 2000,
            FileType: 'image/webp',
            TimeStamp: 123,
          },
        },
        options,
      ),
    ).toMatchObject({
      orientation: 'landscape',
      width: 1000,
      height: 2000,
      timestamp: 123,
    });
    expect(
      toBackgroundItem(
        {
          name: '背景图/1.webp',
          metadata: { Width: 1920, Height: 1080, FileType: 'image/webp' },
        },
        options,
      )?.orientation,
    ).toBe('landscape');
    expect(
      toBackgroundItem(
        { name: '背景图/readme.txt', metadata: { FileType: 'text/plain' } },
        options,
      ),
    ).toBeNull();
    expect(
      toBackgroundItem(
        { name: '其他/a.webp', metadata: { FileType: 'image/webp' } },
        options,
      ),
    ).toBeNull();
  });

  it('公开列表没有宽高时仍按目录判断方向', () => {
    expect(
      toBackgroundItem(
        {
          name: '背景图/竖屏/a.webp',
          metadata: { FileType: 'image/webp', TimeStamp: 123 },
        },
        options,
      ),
    ).toMatchObject({
      orientation: 'portrait',
      width: 0,
      height: 0,
      timestamp: 123,
    });
    expect(
      toBackgroundItem(
        {
          name: '背景图/横屏/b.webp',
          metadata: { FileType: 'image/webp' },
        },
        options,
      )?.orientation,
    ).toBe('landscape');
  });

  it('按方向分组并排序', () => {
    const pool = groupItems([
      {
        name: '背景图/横屏/b.webp',
        url: 'b',
        width: 2,
        height: 1,
        orientation: 'landscape',
        timestamp: 2,
      },
      {
        name: '背景图/横屏/a.webp',
        url: 'a',
        width: 2,
        height: 1,
        orientation: 'landscape',
        timestamp: 1,
      },
      {
        name: '背景图/竖屏/c.webp',
        url: 'c',
        width: 1,
        height: 2,
        orientation: 'portrait',
        timestamp: 3,
      },
    ]);
    expect(pool.total).toBe(3);
    expect(pool.landscape.map((item) => item.name)).toEqual([
      '背景图/横屏/a.webp',
      '背景图/横屏/b.webp',
    ]);
    expect(pool.portrait).toHaveLength(1);
    expect(pool.square).toHaveLength(0);
    expect(pool.unknown).toHaveLength(0);
  });
});

describe('图床接口配置', () => {
  it('没有 IMGBED_BASE 时返回 503 配置提示', async () => {
    const previousBase = process.env.IMGBED_BASE;
    const previousToken = process.env.IMGBED_TOKEN;
    delete process.env.IMGBED_BASE;
    delete process.env.IMGBED_TOKEN;

    const server = createServer((req, res) => handleBackgrounds(req, res));
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', resolve);
    });
    const { port } = server.address() as AddressInfo;

    try {
      const response = await fetch(
        `http://127.0.0.1:${port}/backgrounds`,
      );
      expect(response.status).toBe(503);
      const body = (await response.json()) as {
        error?: string;
        message?: string;
      };
      expect(body.error).toBe('backgrounds_not_configured');
      expect(body.message).toContain('IMGBED_BASE');
    } finally {
      server.closeAllConnections();
      await new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      });
      if (previousBase === undefined) delete process.env.IMGBED_BASE;
      else process.env.IMGBED_BASE = previousBase;
      if (previousToken === undefined) delete process.env.IMGBED_TOKEN;
      else process.env.IMGBED_TOKEN = previousToken;
    }
  });
});
