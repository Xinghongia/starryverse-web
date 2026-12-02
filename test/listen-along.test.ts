import { describe, expect, it } from 'vitest';
import {
  findCueRange,
  findTimepointEntry,
} from '../src/features/audio/listen-along';

const entries = [
  { startTime: 0, startPara: 0, startOff: 0, endPara: 0, endOff: 10 },
  { startTime: 5000, startPara: 1, startOff: 0, endPara: 1, endOff: 12 },
  { startTime: 9000, startPara: 2, startOff: 3, endPara: 2, endOff: 9 },
];

describe('音频段落映射', () => {
  it('按音频毫秒找到对应段落', () => {
    expect(findTimepointEntry(entries, 0)).toEqual(entries[0]);
    expect(findTimepointEntry(entries, 4999)).toEqual(entries[0]);
    expect(findTimepointEntry(entries, 5000)).toEqual(entries[1]);
    expect(findTimepointEntry(entries, 99_999)).toEqual(entries[2]);
    expect(findTimepointEntry([], 1000)).toBeNull();
  });
});

describe('字幕句子定位', () => {
  const paragraphs = [
    { index: 0, text: '第一段，没有目标。' },
    { index: 1, text: '他说：“今天天气不错，我们出去走走吧。”' },
    { index: 3, text: '最后一段。' },
  ];

  it('精确匹配返回段落和字符范围', () => {
    expect(findCueRange(paragraphs, '今天天气不错')).toEqual({
      paraIndex: 1,
      start: 4,
      end: 10,
    });
  });

  it('忽略标点和空白后仍能定位', () => {
    expect(findCueRange(paragraphs, '他说今天天气不错我们出去走走吧')).toEqual({
      paraIndex: 1,
      start: 0,
      end: 18,
    });
  });

  it('找不到返回 null', () => {
    expect(findCueRange(paragraphs, '完全不存在的一句话')).toBeNull();
    expect(findCueRange(paragraphs, '  ')).toBeNull();
  });
});
