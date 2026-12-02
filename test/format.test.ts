import { describe, expect, it } from 'vitest';
import { formatCommentTime } from '../src/lib/format/date';
import { formatSchedule } from '../src/lib/format/schedule';

describe('formatSchedule', () => {
  it('把接口原文整理成星期和时间', () => {
    expect(formatSchedule('8#周三21:00更')).toBe('周三 21:00');
    expect(formatSchedule('21|周三01:40更')).toBe('周三 01:40');
  });

  it('空值和非标准文案保留可读兜底', () => {
    expect(formatSchedule('')).toBe('更新中');
    expect(formatSchedule('每周五更新')).toBe('每周五更新');
  });
});

describe('formatCommentTime', () => {
  const now = new Date(2026, 10, 26, 12, 0, 0).getTime();

  it('一分钟内显示刚刚', () => {
    expect(formatCommentTime(now - 30_000, now)).toBe('刚刚');
    expect(formatCommentTime(now + 60_000, now)).toBe('刚刚');
    expect(formatCommentTime(0, now)).toBe('');
  });

  it('分钟、小时和一周内按相对时间显示', () => {
    expect(formatCommentTime(now - 5 * 60_000, now)).toBe('5 分钟前');
    expect(formatCommentTime(now - 3 * 3_600_000, now)).toBe('3 小时前');
    expect(formatCommentTime(now - 3 * 86_400_000, now)).toBe('3 天前');
  });

  it('超过一周显示月日，跨年显示完整日期', () => {
    expect(formatCommentTime(new Date(2026, 9, 27, 8, 0, 0).getTime(), now)).toBe(
      '10 月 27 日',
    );
    expect(formatCommentTime(new Date(2025, 10, 26, 8, 0, 0).getTime(), now)).toBe(
      '2025 年 11 月 26 日',
    );
  });
});
