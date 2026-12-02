import { describe, expect, it } from 'vitest';
import { formatLightNovelWordCount } from '../src/features/lightnovel/format';
import { missingSlots } from '../src/features/lightnovel/grid';

describe('轻小说网格补位', () => {
  it('按列数补齐最后一行', () => {
    expect(missingSlots(10, 8)).toBe(6);
    expect(missingSlots(16, 8)).toBe(0);
    expect(missingSlots(10, 3)).toBe(2);
  });

  it('首页区块至少铺满三行', () => {
    expect(missingSlots(10, 8, 3)).toBe(14);
    expect(missingSlots(10, 3, 3)).toBe(2);
    expect(missingSlots(24, 8, 3)).toBe(0);
  });

  it('空列表或还没测出列数时不补位', () => {
    expect(missingSlots(0, 8, 3)).toBe(0);
    expect(missingSlots(10, 0, 3)).toBe(0);
  });

  it('字数不会重复加“字”', () => {
    expect(formatLightNovelWordCount('1284925字')).toBe('1284925字');
    expect(formatLightNovelWordCount('1221K')).toBe('1221K字');
    expect(formatLightNovelWordCount('')).toBe('');
  });
});
