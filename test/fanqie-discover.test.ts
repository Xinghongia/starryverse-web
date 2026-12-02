import { describe, expect, it } from 'vitest';
import {
  collectBooks,
  normalizeBookCard,
} from '../server/fanqie/endpoints/util.js';

describe('fanqie 发现页数据整理', () => {
  it('把上游书字段整理成统一卡片', () => {
    const card = normalizeBookCard({
      book_id: '123',
      book_name: '测试书',
      author: '作者',
      thumb_url: 'https://example.invalid/cover.png',
      abstract: '简介',
      category: '悬疑脑洞',
      creation_status: '1',
      word_number: '774455',
      read_count: '3036852',
      score: '9.6',
      rank_score: '304万热度',
      sub_info: '303.7万人在读',
      last_chapter_title: '第363章 诱饵',
      tags: '悬疑脑洞,灵异',
    });
    expect(card).toEqual({
      id: '123',
      title: '测试书',
      author: '作者',
      cover: 'https://example.invalid/cover.png',
      abstract: '简介',
      category: '悬疑脑洞',
      creationStatus: 1,
      wordNumber: 774455,
      readCount: '3036852',
      score: '9.6',
      rankScore: '304万热度',
      subInfo: '303.7万人在读',
      lastChapterTitle: '第363章 诱饵',
      tags: ['悬疑脑洞', '灵异'],
      isAudio: false,
    });
  });

  it('听书条目去掉主播后缀，并标记为听书', () => {
    const card = normalizeBookCard({
      book_id: '7219137872413314085',
      book_name: '天渊',
      author: '沐潇三生（主播：番茄畅听）',
      genre: '4',
      word_number: '0',
      sub_info: '2206章',
    });
    expect(card?.author).toBe('沐潇三生');
    expect(card?.isAudio).toBe(true);
    expect(card?.wordNumber).toBe(0);
    expect(card?.category).toBe('');
  });

  it('递归收集嵌套 cell 里的书并按 book_id 去重', () => {
    const books = collectBooks({
      cell_data: [
        {
          cell_data: [
            { book_data: [{ book_id: '1', book_name: '第一本' }] },
            {
              cell_data: [
                { book_data: [{ book_id: '2', book_name: '第二本' }] },
                { book_data: [{ book_id: '1', book_name: '重复的第一本' }] },
              ],
            },
          ],
        },
        { book_id: '3', book_name: '第三本' },
      ],
    });
    expect(books.map((book) => book.id)).toEqual(['1', '2', '3']);
    expect(books.map((book) => book.title)).toEqual([
      '第一本',
      '第二本',
      '第三本',
    ]);
  });

  it('缺少书名或编号的条目直接丢弃', () => {
    expect(normalizeBookCard({ book_id: '1' })).toBeNull();
    expect(normalizeBookCard({ book_name: '只有书名' })).toBeNull();
    expect(collectBooks({ cell_data: [{ book_name: '没有编号' }] })).toEqual([]);
  });
});
