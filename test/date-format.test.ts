import { describe, expect, it } from 'vitest';
import {
  addDays,
  formatDateKey,
  formatDateTime,
  formatDurationMs,
  parseDateKey,
  startOfWeek,
} from '../src/lib/format/date';

describe('日期工具', () => {
  it('日期 key 往返', () => {
    const date = new Date(2026, 10, 26);
    expect(formatDateKey(date)).toBe('2026-11-26');
    const parsed = parseDateKey('2026-11-26');
    expect(parsed.getFullYear()).toBe(2026);
    expect(parsed.getMonth()).toBe(10);
    expect(parsed.getDate()).toBe(26);
  });

  it('一周从周一开始', () => {
    expect(formatDateKey(startOfWeek(new Date(2026, 10, 29)))).toBe('2026-11-23');
    expect(formatDateKey(startOfWeek(new Date(2026, 10, 23)))).toBe('2026-11-23');
  });

  it('加减天数可跨月', () => {
    expect(formatDateKey(addDays(new Date(2026, 10, 30), 2))).toBe('2026-12-02');
  });

  it('毫秒时长格式', () => {
    expect(formatDurationMs(0)).toBe('00:00');
    expect(formatDurationMs(1_285_000)).toBe('21:25');
    expect(formatDurationMs(3_723_000)).toBe('1:02:03');
  });

  it('观看历史显示完整日期时间', () => {
    const timestamp = new Date(2026, 10, 26, 14, 30).getTime();
    expect(formatDateTime(timestamp)).toBe('2026-11-26 14:30');
    expect(formatDateTime(0)).toBe('');
  });
});
