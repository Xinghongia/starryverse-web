import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SETTINGS,
  normalizeSettings,
  parseStoredSettings,
  pickIndex,
} from '../src/features/appearance/settings';

describe('外观设置归一化', () => {
  it('空值和坏 JSON 回到默认值', () => {
    expect(normalizeSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(parseStoredSettings('{bad json')).toEqual(DEFAULT_SETTINGS);
    expect(parseStoredSettings(null)).toEqual(DEFAULT_SETTINGS);
  });

  it('透明度、间隔和枚举都做范围与合法性校验', () => {
    const settings = normalizeSettings({
      background: {
        enabled: 'yes',
        opacity: 180,
        autoSwitch: true,
        mode: 'shuffle',
        intervalMinutes: 0,
      },
      cursor: {
        style: 'rainbow',
        clickEffect: 'boom',
        trailEffect: 'sakura',
      },
    });
    expect(settings.background.enabled).toBe(false);
    expect(settings.background.opacity).toBe(100);
    expect(settings.background.autoSwitch).toBe(true);
    expect(settings.background.mode).toBe('random');
    expect(settings.background.intervalMinutes).toBe(1);
    expect(settings.cursor.style).toBe(DEFAULT_SETTINGS.cursor.style);
    expect(settings.cursor.clickEffect).toBe(
      DEFAULT_SETTINGS.cursor.clickEffect,
    );
    expect(settings.cursor.trailEffect).toBe('sakura');
  });

  it('布局偏好默认关闭横幅、固定导航栏、底部移动导航', () => {
    expect(DEFAULT_SETTINGS.layout).toEqual({
      ticker: false,
      header: 'fixed',
      mobileNav: 'tabbar',
    });
    expect(
      normalizeSettings({
        layout: { ticker: true, header: 'auto', mobileNav: 'drawer' },
      }).layout,
    ).toEqual({ ticker: true, header: 'auto', mobileNav: 'drawer' });
    expect(
      normalizeSettings({
        layout: { ticker: 'yes', header: 'weird', mobileNav: 'sidebar' },
      }).layout,
    ).toEqual({ ticker: false, header: 'fixed', mobileNav: 'tabbar' });
  });

  it('旧数据没有 mobileNav 时回到底部导航栏', () => {
    expect(normalizeSettings({ layout: { ticker: true } }).layout.mobileNav).toBe(
      'tabbar',
    );
  });

  it('站点字体默认可爱，支持 6 种字体，旧自动迁移到可爱', () => {
    expect(DEFAULT_SETTINGS.font).toBe('cute');
    for (const font of [
      'cute',
      'system',
      'kai',
      'hand',
      'serif',
      'fangsong',
    ] as const) {
      expect(normalizeSettings({ font }).font).toBe(font);
    }
    expect(normalizeSettings({ font: 'auto' }).font).toBe('cute');
    expect(normalizeSettings({ font: 'comic' }).font).toBe('cute');
  });

  it('旧版 fixedHeader 迁移到固定或下滑隐藏', () => {
    expect(
      normalizeSettings({ layout: { fixedHeader: true } }).layout.header,
    ).toBe('fixed');
    expect(
      normalizeSettings({ layout: { fixedHeader: false } }).layout.header,
    ).toBe('auto');
  });

  it('自定义间隔保留到 1440 分钟并取整', () => {
    expect(
      normalizeSettings({
        background: { intervalMinutes: 12.6 },
      }).background.intervalMinutes,
    ).toBe(13);
    expect(
      normalizeSettings({
        background: { intervalMinutes: 9999 },
      }).background.intervalMinutes,
    ).toBe(1440);
  });
});

describe('背景挑选', () => {
  it('顺序模式循环并处理越界', () => {
    expect(pickIndex(5, 2, 'sequential')).toBe(3);
    expect(pickIndex(5, 4, 'sequential')).toBe(0);
    expect(pickIndex(5, -1, 'sequential')).toBe(0);
    expect(pickIndex(0, 0, 'sequential')).toBe(-1);
  });

  it('随机模式不连续选同一张', () => {
    expect(pickIndex(5, 2, 'random', () => 0.4)).toBe(3);
    expect(pickIndex(5, 2, 'random', () => 0)).toBe(0);
    expect(pickIndex(1, 0, 'random', () => 0.9)).toBe(0);
  });
});
