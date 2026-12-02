import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { jmDecryptData, jmEncryptData, jmSign } from '../server/jm/crypto.js';
import { parseJmChapterHtml } from '../server/jm/photo.js';
import {
  normalizeAlbum,
  normalizeComic,
  normalizeDaily,
  normalizeHistory,
  normalizeWeek,
  safeMediaPath,
} from '../server/jm/normalize.js';
import { sanitizeJmProfile } from '../server/db/repositories/jm.js';

describe('JM 签名与解密', () => {
  it('按秒级时间戳生成 token 和 tokenparam', () => {
    const fixed = 1_700_000_000_000;
    const expected = createHash('md5')
      .update('1700000000185Hcomic3PAPP7R', 'utf8')
      .digest('hex');
    expect(jmSign(fixed)).toEqual({
      token: expected,
      tokenparam: '1700000000,1.8.2',
    });
  });

  it('AES-256-ECB 往返一致', () => {
    const token = '0123456789abcdef0123456789abcdef';
    const plaintext = JSON.stringify({ name: '漫画', total: 35 });
    const encrypted = jmEncryptData(plaintext, token);
    expect(jmDecryptData(encrypted, token)).toBe(plaintext);
  });
});

describe('JM 章节 HTML 解析', () => {
  it('解析 images、config、aid、scramble_id 和 speed', () => {
    const html = `<html><script>
      const result = { images: ['00001.webp', '00002.webp'], };
      const config = { jmid: '1216570', imghost: 'https://cdn-msp.jmapiproxy1.cc', cache: '' };
      var aid = 1216570; var scramble_id = 220980; var speed = '';
    </script></html>`;
    const parsed = parseJmChapterHtml(html);
    expect(parsed.albumId).toBe('1216570');
    expect(parsed.scrambleId).toBe(220980);
    expect(parsed.speed).toBe('');
    expect(parsed.imghost).toBe('https://cdn-msp.jmapiproxy1.cc');
    expect(parsed.images).toEqual(['00001.webp', '00002.webp']);
  });

  it('缺少图片或 config 时明确报错', () => {
    expect(() => parseJmChapterHtml('<html></html>')).toThrow('解析 JM 章节失败');
  });
});

describe('JM 数据归一化', () => {
  it('封面缺省时使用规范 3x4 路径', () => {
    const item = normalizeComic({
      id: 1216570,
      name: '测试漫画',
      author: ['作者A', '作者B'],
      category: { title: '同人' },
      category_sub: { title: '汉化' },
      image: '',
      update_at: 1795926412,
    });
    expect(item).toMatchObject({
      id: '1216570',
      title: '测试漫画',
      author: '作者A / 作者B',
      category: '同人',
      categorySub: '汉化',
      coverPath: '/media/albums/1216570_3x4.jpg',
    });
    expect(item?.cover).toContain('/jm/img?path=');
  });

  it('拒绝路径穿越和非 /media 地址', () => {
    expect(safeMediaPath('/media/albums/a.jpg?x=1')).toBe('/media/albums/a.jpg?x=1');
    expect(safeMediaPath('/media/../etc/passwd')).toBe('');
    expect(safeMediaPath('https://evil.example/a.jpg')).toBe('');
    expect(safeMediaPath('javascript:alert(1)')).toBe('');
  });

  it('详情章节按 sort 排序，缺名字补第 N 话', () => {
    const album = normalizeAlbum({
      id: 1,
      name: 'A',
      series: [
        { id: '12', name: '', sort: '2' },
        { id: '11', name: '', sort: '1' },
      ],
      total_views: '10',
      likes: '2',
      comment_total: '3',
      total_photos: 4,
      addtime: '1795881544',
    });
    expect(album?.series).toEqual([
      { id: '11', name: '第 1 话', sort: 1 },
      { id: '12', name: '第 2 话', sort: 2 },
    ]);
    expect(album?.stats).toEqual({ views: 10, likes: 2, comments: 3, photos: 4 });
    expect(album?.addTime).toBe(1795881544000);
  });

  it('历史按 aid 归并，不把记录 id 当漫画 id', () => {
    const result = normalizeHistory({
      list: [
        { id: '9001', aid: '100', name: '第 1 话', page: 3, total: 10, update_at: 1795920000 },
        { id: '9002', aid: '100', name: '第 2 话', page: 7, total: 12, update_at: 1795921000 },
        { id: '9003', AID: '200', name: '另一部', page: 1, total: 5, update_at: 1795910000 },
      ],
    });
    expect(result.items).toHaveLength(2);
    const first = result.items.find((item) => item.albumId === '100');
    expect(first?.page).toBe(7);
    expect(first?.total).toBe(12);
    expect(first?.recordIds).toEqual(['9001', '9002']);
    expect(result.items[0]?.albumId).toBe('100');
  });

  it('单行本没有 series 时保留专辑分类和收录时间', () => {
    const album = normalizeAlbum({
      id: 1494071,
      name: '单行本',
      series: [],
      series_id: '0',
      category: { title: '同人' },
      category_sub: { title: '汉化' },
      addtime: '1795926412',
    });
    expect(album?.series).toEqual([]);
    expect(album?.category).toBe('汉化');
    expect(album?.addTime).toBe(1795926412000);
    expect(album?.updatedAt).toBe(1795926412000);
  });

  it('签到记录摊平嵌套数组并识别 signed/bonus', () => {
    const daily = normalizeDaily({
      daily_id: '88',
      event_name: '每日签到',
      three_days_coin: 5,
      record: [
        [{ date: '2026-11-28', signed: 1, bonus: false }],
        [{ date: '2026-11-29', signed: 'true', bonus: 1 }],
        { date: '', signed: 0 },
      ],
    });
    expect(daily.dailyId).toBe('88');
    expect(daily.threeDaysCoin).toBe(5);
    expect(daily.records).toEqual([
      { date: '2026-11-28', signed: true, bonus: false },
      { date: '2026-11-29', signed: true, bonus: true },
      { date: '', signed: false, bonus: false },
    ]);
  });

  it('JM 资料只保留展示字段，拒绝认证字段和非法 uid', () => {
    expect(
      sanitizeJmProfile({
        uid: '123',
        username: '漫画读者',
        avatar: 'avatar.gif',
        level: '3',
        levelName: '正式会员',
        exp: '40',
        nextLevelExp: '100',
        coin: '7',
        favoriteCount: '9',
        favoriteMax: '50',
        s: 'secret-avs',
        jwttoken: 'secret-token',
      }),
    ).toEqual({
      uid: '123',
      username: '漫画读者',
      avatar: 'avatar.gif',
      level: 3,
      levelName: '正式会员',
      exp: 40,
      nextLevelExp: 100,
      expPercent: 40,
      coin: 7,
      favoriteCount: 9,
      favoriteMax: 50,
    });
    expect(sanitizeJmProfile({ uid: 'abc', username: 'x' })).toBeNull();
  });

  it('每周必看期数和类型标签可用', () => {
    const week = normalizeWeek({
      categories: [{ id: '268', title: '', time: '2026第267期' }],
      type: [{ id: 'manga', title: '日漫' }, { id: 'hanman', title: '' }],
    });
    expect(week.periods).toEqual([{ id: '268', label: '2026第267期' }]);
    expect(week.types).toEqual([
      { id: 'manga', label: '日漫' },
      { id: 'hanman', label: 'hanman' },
    ]);
  });
});
