import { describe, expect, it } from 'vitest';
import {
  DEFAULT_MANGA_READER_SETTINGS,
  normalizeMangaReaderSettings,
  readMangaReaderSettings,
  saveMangaReaderSettings,
} from '../src/features/manga/reader-settings.js';

function memoryStorage(initial: Record<string, string> = {}): Storage {
  const data = new Map(Object.entries(initial));
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (key: string) => data.get(key) ?? null,
    key: (index: number) => [...data.keys()][index] ?? null,
    removeItem: (key: string) => {
      data.delete(key);
    },
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
  };
}

describe('漫画阅读偏好', () => {
  it('缺省和损坏数据回落到默认值', () => {
    expect(normalizeMangaReaderSettings(null)).toEqual(DEFAULT_MANGA_READER_SETTINGS);
    expect(readMangaReaderSettings(memoryStorage({ 'starryverse:manga-reader-settings': '{' }))).toEqual(
      DEFAULT_MANGA_READER_SETTINGS,
    );
  });

  it('主题缺省为奶油，未知主题回落默认', () => {
    expect(normalizeMangaReaderSettings({}).theme).toBe('cream');
    expect(normalizeMangaReaderSettings({ theme: 'night' }).theme).toBe('night');
    expect(normalizeMangaReaderSettings({ theme: 'neon' }).theme).toBe('cream');
  });

  it('限制亮度、模式、预加载和自动隐藏选项', () => {
    const settings = normalizeMangaReaderSettings({
      mode: 'pageReverse',
      pageFit: 'contain',
      brightness: 0.1,
      showPageNumber: false,
      keepAwake: true,
      autoHideSeconds: 99,
      prefetch: 4,
      scrollWidth: 'wide',
    });
    expect(settings.mode).toBe('pageReverse');
    expect(settings.pageFit).toBe('contain');
    expect(settings.brightness).toBe(0.4);
    expect(settings.imageScale).toBe(1);
    expect(settings.showPageNumber).toBe(false);
    expect(settings.keepAwake).toBe(true);
    expect(settings.autoHideSeconds).toBe(DEFAULT_MANGA_READER_SETTINGS.autoHideSeconds);
    expect(settings.prefetch).toBe(DEFAULT_MANGA_READER_SETTINGS.prefetch);
    expect(settings.scrollWidth).toBe('wide');
  });

  it('图片大小限制在 40%–100%', () => {
    expect(normalizeMangaReaderSettings({ imageScale: 0.1 }).imageScale).toBe(0.4);
    expect(normalizeMangaReaderSettings({ imageScale: 1.5 }).imageScale).toBe(1);
    expect(normalizeMangaReaderSettings({ imageScale: 0.65 }).imageScale).toBe(0.65);
  });

  it('保存后能读回同一份偏好', () => {
    const storage = memoryStorage();
    const saved = saveMangaReaderSettings(
      {
        ...DEFAULT_MANGA_READER_SETTINGS,
        mode: 'page',
        brightness: 0.8,
        prefetch: 5,
      },
      storage,
    );
    expect(readMangaReaderSettings(storage)).toEqual(saved);
  });
});
