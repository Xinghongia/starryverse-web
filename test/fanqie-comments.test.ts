import { describe, expect, it } from 'vitest';
import {
  normalizeCommentReply,
  normalizeReview,
} from '../server/fanqie/endpoints/comments.js';
import { normalizeAuthorProfile } from '../server/fanqie/endpoints/author.js';

describe('番茄书评整理', () => {
  it('读评分、点赞、阅读时长和作者标记', () => {
    const review = normalizeReview({
      comment_id: 'c1',
      text: '很好看',
      score: '8',
      digg_count: '12',
      reply_count: '3',
      read_duration: '7200',
      create_timestamp: 1664441410,
      user_info: {
        user_id: 'u1',
        user_name: '书友',
        user_avatar: 'https://example.invalid/a.png',
        is_author: true,
      },
    });
    expect(review).toEqual({
      id: 'c1',
      text: '很好看',
      score: 8,
      diggCount: 12,
      replyCount: 3,
      readSeconds: 7200,
      createdAt: 1664441410000,
      userId: 'u1',
      userName: '书友',
      userAvatar: 'https://example.invalid/a.png',
      isAuthor: true,
    });
    expect(normalizeReview({ comment_id: 'c2', text: '   ' })).toBeNull();
  });
});

describe('番茄评论回复整理', () => {
  it('读回复和子回复', () => {
    const reply = normalizeCommentReply({
      reply_id: 'r1',
      Common: {
        content: { text: '回复正文' },
        create_timestamp: 1665879209,
        user_info: {
          base_info: { user_name: '回复者', user_avatar: 'a.png' },
          user_tag: { is_author: false },
        },
      },
      stat: { digg_count: '7', reply_count: '2' },
      sub_reply: [
        {
          reply_id: 'r2',
          Common: {
            content: { text: '子回复' },
            create_timestamp: 1665879210,
            user_info: { base_info: { user_name: '子回复者' } },
          },
          stat: { digg_count: '1', reply_count: '0' },
        },
      ],
    });
    expect(reply).toMatchObject({
      id: 'r1',
      text: '回复正文',
      diggCount: 7,
      replyCount: 2,
      userName: '回复者',
      userAvatar: 'a.png',
      isAuthor: false,
    });
    expect(reply?.subReplies).toHaveLength(1);
    expect(reply?.subReplies[0]?.text).toBe('子回复');
  });
});

describe('番茄作者资料整理', () => {
  it('读作者等级、粉丝和作品列表', () => {
    const profile = normalizeAuthorProfile({
      data: {
        user_id: '1363016883112413',
        user_name: '沐潇三生',
        user_avatar: 'https://example.invalid/avatar.png',
        description: '网络小说作者',
        fans_num: '269222',
        author_book_num: '3',
        has_more: false,
        user_title_infos: [{ title_text: '金番作家' }],
        author_book_info: [
          {
            book_id: '7138249318909086727',
            book_name: '天渊',
            author: '沐潇三生',
            thumb_url: 'https://example.invalid/cover.png',
            category: '传统玄幻,玄幻',
            creation_status: '1',
            word_number: '6438093',
            score: '9.4',
          },
        ],
      },
    });
    expect(profile.id).toBe('1363016883112413');
    expect(profile.name).toBe('沐潇三生');
    expect(profile.level).toBe('金番作家');
    expect(profile.followerCount).toBe(269222);
    expect(profile.workCount).toBe(3);
    expect(profile.works).toHaveLength(1);
    expect(profile.works[0]).toMatchObject({
      id: '7138249318909086727',
      title: '天渊',
      category: '传统玄幻',
      wordNumber: 6438093,
      isAudio: false,
    });
  });
});
