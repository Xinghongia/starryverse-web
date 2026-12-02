import { describe, expect, it } from 'vitest';
import {
  clampPage,
  pageWindow,
  parsePageParam,
  parsePageSize,
} from '../src/features/search/pagination';
import {
  normalizeNovelSort,
  sortAnimeByScore,
  sortNovelItems,
} from '../src/features/novel/sort';

describe('分页窗口', () => {
  it('页数不足 7 时全部展示', () => {
    expect(pageWindow(1, 0)).toEqual([]);
    expect(pageWindow(1, 1)).toEqual([1]);
    expect(pageWindow(3, 5)).toEqual([1, 2, 3, 4, 5]);
  });

  it('靠近两端时保留连续页码', () => {
    expect(pageWindow(2, 20)).toEqual([1, 2, 3, 4, 5, 'ellipsis', 20]);
    expect(pageWindow(19, 20)).toEqual([
      1,
      'ellipsis',
      16,
      17,
      18,
      19,
      20,
    ]);
  });

  it('中间时显示当前页前后各一页', () => {
    expect(pageWindow(10, 20)).toEqual([1, 'ellipsis', 9, 10, 11, 'ellipsis', 20]);
  });

  it('页码夹取与参数解析', () => {
    expect(clampPage(0, 10)).toBe(1);
    expect(clampPage(99, 10)).toBe(10);
    expect(clampPage(Number.NaN, 10)).toBe(1);
    expect(parsePageParam('3')).toBe(3);
    expect(parsePageParam('-1', 1)).toBe(1);
    expect(parsePageSize('50', [20, 30, 50], 30)).toBe(50);
    expect(parsePageSize('40', [20, 30, 50], 30)).toBe(30);
  });
});

describe('排序工具', () => {
  const novels = [
    { title: 'A', score: '8.0', wordNumber: 100, creationStatus: 1 },
    { title: 'B', score: '9.5', wordNumber: 50, creationStatus: 0 },
    { title: 'C', score: '9.5', wordNumber: 300, creationStatus: 4 },
  ];

  it('评分排序稳定，分数相同保持原顺序', () => {
    expect(sortNovelItems(novels, 'score').map((item) => item.title)).toEqual([
      'B',
      'C',
      'A',
    ]);
  });

  it('字数与状态排序', () => {
    expect(sortNovelItems(novels, 'word').map((item) => item.title)).toEqual([
      'C',
      'A',
      'B',
    ]);
    expect(sortNovelItems(novels, 'status').map((item) => item.title)).toEqual([
      'B',
      'A',
      'C',
    ]);
  });

  it('动漫按评分稳定排序', () => {
    const videos = [
      { id: '1', score: 8 },
      { id: '2', score: 9.5 },
      { id: '3', score: 9.5 },
    ];
    expect(sortAnimeByScore(videos).map((video) => video.id)).toEqual([
      '2',
      '3',
      '1',
    ]);
  });

  it('小说排序参数只接受已知值', () => {
    expect(normalizeNovelSort('word')).toBe('word');
    expect(normalizeNovelSort('status')).toBe('status');
    expect(normalizeNovelSort('unknown')).toBe('default');
    expect(normalizeNovelSort(null)).toBe('default');
  });
});
