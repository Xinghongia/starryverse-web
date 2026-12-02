import { describe, expect, it } from 'vitest';
import { findActiveCue } from '../src/features/audio/lyrics-utils';

const cues = [
  { startMs: 0, text: '第一句' },
  { startMs: 1000, text: '第二句' },
  { startMs: 3000, text: '第三句' },
];

describe('听书字幕定位', () => {
  it('按毫秒找到当前句', () => {
    expect(findActiveCue(cues, -1)).toBe(-1);
    expect(findActiveCue(cues, 0)).toBe(0);
    expect(findActiveCue(cues, 999)).toBe(0);
    expect(findActiveCue(cues, 1000)).toBe(1);
    expect(findActiveCue(cues, 2999)).toBe(1);
    expect(findActiveCue(cues, 3000)).toBe(2);
    expect(findActiveCue(cues, 99_999)).toBe(2);
  });

  it('空字幕返回 -1', () => {
    expect(findActiveCue([], 1000)).toBe(-1);
  });
});
