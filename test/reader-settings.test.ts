import { describe, expect, it } from 'vitest';
import {
  DEFAULT_READER_SETTINGS,
  normalizeReaderSettings,
  parseReaderSettings,
  readReaderSettings,
  saveReaderSettings,
} from '../src/features/novel/reader-settings';
import {
  addBookmark,
  parseBookmarks,
  readBookmarks,
  removeBookmark,
} from '../src/features/novel/reader-bookmarks';

class MemoryStorage {
  private readonly map = new Map<string, string>();

  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
}

describe('阅读器设置', () => {
  it('坏数据回到默认值', () => {
    expect(parseReaderSettings(null)).toEqual(DEFAULT_READER_SETTINGS);
    expect(parseReaderSettings('{bad json')).toEqual(DEFAULT_READER_SETTINGS);
    expect(normalizeReaderSettings(null)).toEqual(DEFAULT_READER_SETTINGS);
  });

  it('数值夹取、枚举校验', () => {
    const settings = normalizeReaderSettings({
      palette: 'rainbow',
      decor: 'sparkles',
      fontSize: 99,
      lineHeight: 0.2,
      paragraphSpacing: -4,
      letterSpacing: 9,
      textIndent: 5,
      textAlign: 'center',
      fontFamily: 'comic',
      pageWidth: 2000,
      autoHideSeconds: 12,
      showChapterTitle: 'yes',
      sideButtons: 'always',
    });
    expect(settings.palette).toBe('paper');
    expect(settings.decor).toBe('plain');
    expect(settings.fontSize).toBe(30);
    expect(settings.lineHeight).toBe(1.4);
    expect(settings.paragraphSpacing).toBe(0);
    expect(settings.letterSpacing).toBe(2);
    expect(settings.textIndent).toBe(2);
    expect(settings.textAlign).toBe('justify');
    expect(settings.fontFamily).toBe('system');
    expect(settings.pageWidth).toBe(1040);
    expect(settings.autoHideSeconds).toBe(5);
    expect(settings.showChapterTitle).toBe(true);
    expect(settings.sideButtons).toBe('auto');
    expect(settings.paragraphComments).toBe(true);
    expect(settings.commentFontSize).toBe(15);
  });

  it('段评字号可调，越界夹取', () => {
    expect(normalizeReaderSettings({ commentFontSize: 18 }).commentFontSize).toBe(
      18,
    );
    expect(normalizeReaderSettings({ commentFontSize: 99 }).commentFontSize).toBe(
      20,
    );
    expect(normalizeReaderSettings({ commentFontSize: 2 }).commentFontSize).toBe(
      12,
    );
  });

  it('段评默认开启，可以关掉', () => {
    expect(normalizeReaderSettings({}).paragraphComments).toBe(true);
    expect(
      normalizeReaderSettings({ paragraphComments: false }).paragraphComments,
    ).toBe(false);
    expect(
      normalizeReaderSettings({ paragraphComments: 'no' }).paragraphComments,
    ).toBe(true);
  });

  it('左右翻章按钮可选显示/隐藏', () => {
    expect(
      normalizeReaderSettings({ sideButtons: 'show' }).sideButtons,
    ).toBe('show');
    expect(
      normalizeReaderSettings({ sideButtons: 'hide' }).sideButtons,
    ).toBe('hide');
  });

  it('旧 theme 字段迁移成配色，主题和配色独立', () => {
    const migrated = normalizeReaderSettings({ theme: 'dark' });
    expect(migrated.palette).toBe('dark');
    expect(migrated.decor).toBe('plain');

    const combined = normalizeReaderSettings({
      palette: 'sepia',
      decor: 'sakura',
    });
    expect(combined.palette).toBe('sepia');
    expect(combined.decor).toBe('sakura');
  });

  it('楷体、仿宋等系统字体可以保存，未知字体回系统', () => {
    expect(
      normalizeReaderSettings({ fontFamily: 'kai' }).fontFamily,
    ).toBe('kai');
    expect(
      normalizeReaderSettings({ fontFamily: 'fangsong' }).fontFamily,
    ).toBe('fangsong');
    expect(
      normalizeReaderSettings({ fontFamily: 'comic' }).fontFamily,
    ).toBe('system');
  });

  it('保存后能读回，旧字号迁移', () => {
    const storage = new MemoryStorage();
    saveReaderSettings(
      {
        ...DEFAULT_READER_SETTINGS,
        fontSize: 22,
        palette: 'dark',
        decor: 'ticket',
      },
      storage,
    );
    const loaded = readReaderSettings(storage);
    expect(loaded.fontSize).toBe(22);
    expect(loaded.palette).toBe('dark');
    expect(loaded.decor).toBe('ticket');

    const legacy = new MemoryStorage();
    legacy.setItem('fanqie:reader-font-size', '20');
    expect(readReaderSettings(legacy).fontSize).toBe(20);
  });
});

describe('阅读器书签', () => {
  it('新增按时间倒序，同一 id 不重复', () => {
    const storage = new MemoryStorage();
    addBookmark(
      'book-1',
      {
        id: 'a',
        chapterId: 'c1',
        chapterTitle: '第一章',
        fraction: 0.2,
        excerpt: '摘录一',
        createdAt: 1000,
      },
      storage,
    );
    const list = addBookmark(
      'book-1',
      {
        id: 'b',
        chapterId: 'c2',
        chapterTitle: '第二章',
        fraction: 0.6,
        excerpt: '摘录二',
        createdAt: 2000,
      },
      storage,
    );
    expect(list.map((item) => item.id)).toEqual(['b', 'a']);

    const replaced = addBookmark(
      'book-1',
      {
        id: 'a',
        chapterId: 'c1',
        chapterTitle: '第一章',
        fraction: 0.8,
        excerpt: '新摘录',
        createdAt: 3000,
      },
      storage,
    );
    expect(replaced).toHaveLength(2);
    expect(replaced[0]?.fraction).toBe(0.8);
    expect(readBookmarks('book-1', storage)).toHaveLength(2);
  });

  it('删除、坏 JSON、进度夹取', () => {
    const storage = new MemoryStorage();
    addBookmark(
      'book-1',
      {
        id: 'a',
        chapterId: 'c1',
        chapterTitle: '第一章',
        fraction: 3,
        excerpt: '',
        createdAt: 1000,
      },
      storage,
    );
    expect(readBookmarks('book-1', storage)[0]?.fraction).toBe(1);
    expect(removeBookmark('book-1', 'a', storage)).toEqual([]);
    expect(parseBookmarks('{bad')).toEqual([]);
    expect(parseBookmarks('[{"chapterId":""}]')).toEqual([]);
  });
});
