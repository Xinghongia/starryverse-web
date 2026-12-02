import { describe, expect, it } from 'vitest';
import {
  cleanNovelHtml,
  getChapterContent,
  parseNovelParagraphs,
} from '../server/fanqie/endpoints/novel.js';
import type { FanqieClient } from '../server/fanqie/upstream/client.js';

describe('番茄正文清理', () => {
  it('丢掉有声书占位注释和 HTML 注释', () => {
    const text = cleanNovelHtml(
      '{!-- PGC_VOICE: {"content":"","duration":"546.46"} --}\n\n第一段正文。',
    );
    expect(text).toBe('第一段正文。');
    expect(cleanNovelHtml('<!-- 广告 -->\n<p>正文</p>')).toBe('正文');
  });

  it('去掉章节开头的「第N集」分段标记', () => {
    expect(cleanNovelHtml('第一集，他不明白为什么都是空气。')).toBe(
      '他不明白为什么都是空气。',
    );
    expect(cleanNovelHtml('第12集：穿越后的第三天。')).toBe('穿越后的第三天。');
    expect(cleanNovelHtml('第 3 集 正文开始')).toBe('正文开始');
  });

  it('正文中间正常的「第一集」保留', () => {
    expect(cleanNovelHtml('他打开电视，正在播第一集。')).toBe(
      '他打开电视，正在播第一集。',
    );
  });

  it('HTML 段落、换行和前缀一起处理', () => {
    const text = cleanNovelHtml(
      '{!-- PGC_VOICE: {"title":"001"} --}\n<p>第一集，<br/>第一段。</p><p>第二段。</p>',
    );
    expect(text).toBe('第一段。\n第二段。');
  });

  it('保留上游段落 idx，丢掉空段和注释', () => {
    const paragraphs = parseNovelParagraphs(
      '{!-- PGC_VOICE: {"title":"001"} --}<p idx="0"></p>' +
        '<p idx="1">第一段&nbsp;&amp;正文。</p>' +
        '<div><p idx="4"><span>第二段</span><br/>换行。</p></div>' +
        '<p idx="5">   </p>',
    );
    expect(paragraphs).toEqual([
      { index: 1, text: '第一段 &正文。' },
      { index: 4, text: '第二段\n换行。' },
    ]);
  });

  it('没有 p idx 时按顺序补段落编号', () => {
    expect(parseNovelParagraphs('第一段。\n\n第二段。')).toEqual([
      { index: 0, text: '第一段。' },
      { index: 1, text: '第二段。' },
    ]);
  });

  it('正文返回 Invalid 时换设备并重试', async () => {
    let calls = 0;
    let replacedDevice = '';
    const fake = {
      async json() {
        calls += 1;
        if (calls === 1) {
          return {
            data: {
              code: 0,
              data: {
                crypt_status: 2,
                content: 'Invalid',
              },
            },
            device: {
              deviceId: 'old-device',
              secretKey: '00'.repeat(16),
            },
          };
        }
        throw new Error('stop after retry');
      },
      async replaceDevice(deviceId: string) {
        replacedDevice = deviceId;
        return {};
      },
    };
    await expect(
      getChapterContent(fake as unknown as FanqieClient, '123'),
    ).rejects.toMatchObject({ code: 'chapter_unavailable' });
    expect(replacedDevice).toBe('old-device');
    expect(calls).toBeGreaterThanOrEqual(3);
  });
});
