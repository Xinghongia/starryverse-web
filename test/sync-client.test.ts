import { describe, expect, it } from 'vitest';
import {
  allActiveChanges,
  diffSnapshot,
  tombstonesToChanges,
  type LocalSnapshot,
} from '../src/lib/sync/apply.js';

function emptySnapshot(): LocalSnapshot {
  return {
    shelf: new Map(),
    animeHistory: new Map(),
    novelProgress: new Map(),
    audioProgress: new Map(),
    animeFavorites: new Map(),
    dramaHistory: new Map(),
    dramaFavorites: new Map(),
    mangaFavorites: new Map(),
    mangaHistory: new Map(),
    galleryFavorites: new Map(),
    galleryHistory: new Map(),
  };
}

describe('本机同步快照', () => {
  it('新增和删除会生成变更，未变化不重复上传', () => {
    const previous = emptySnapshot();
    const next = emptySnapshot();
    next.shelf.set('novel:1', {
      mediaType: 'novel',
      id: '1',
      title: '测试书',
      author: '作者',
      cover: '',
      category: '',
      addedAt: 100,
    });
    next.novelProgress.set('book:1', {
      bookId: 'book:1',
      chapterId: 'c1',
      chapterTitle: '第一章',
      index: 0,
      bookTitle: '测试书',
      cover: '',
      updatedAt: 120,
    });

    const added = diffSnapshot(previous, next, 500);
    expect(added).toHaveLength(2);
    const shelf = added.find((change) => change.kind === 'shelf');
    expect(shelf).toMatchObject({
      key: 'novel:1',
      updatedAt: 500,
      deleted: false,
    });
    const progress = added.find((change) => change.kind === 'novel_progress');
    expect(progress?.payload).not.toHaveProperty('bookId');
    expect(progress?.payload).toMatchObject({ chapterId: 'c1' });

    expect(diffSnapshot(next, next, 600)).toHaveLength(0);

    const removed = diffSnapshot(next, previous, 700);
    expect(removed).toHaveLength(2);
    expect(removed.every((change) => change.deleted)).toBe(true);
    expect(removed.every((change) => change.updatedAt === 700)).toBe(true);
  });

  it('听书进度和动漫收藏也会生成同步变更', () => {
    const previous = emptySnapshot();
    const next = emptySnapshot();
    next.audioProgress.set('book-audio', {
      bookId: 'book-audio',
      title: '听书',
      cover: '',
      author: '',
      isAudio: true,
      chapterId: 'c2',
      chapterTitle: '第2章',
      index: 1,
      chapterCount: 10,
      position: 12.5,
      duration: 600,
      toneId: '0',
      mode: 'narrator',
      rate: 1.25,
      updatedAt: 300,
    });
    next.animeFavorites.set('video-1', {
      videoId: 'video-1',
      videoName: '动画',
      coverUrl: '',
      createdAt: 200,
      updatedAt: 300,
    });

    const changes = diffSnapshot(previous, next, 500);
    expect(changes).toHaveLength(2);
    const audio = changes.find((change) => change.kind === 'audio_progress');
    expect(audio?.payload).not.toHaveProperty('bookId');
    expect(audio?.payload).toMatchObject({
      chapterId: 'c2',
      position: 12.5,
      rate: 1.25,
    });
    const favorite = changes.find(
      (change) => change.kind === 'anime_favorites',
    );
    expect(favorite?.key).toBe('video-1');
    expect(favorite?.payload).toMatchObject({ videoId: 'video-1' });
  });

  it('短剧历史和收藏也会生成同步变更', () => {
    const previous = emptySnapshot();
    const next = emptySnapshot();
    next.dramaHistory.set('series-1', {
      seriesId: 'series-1',
      kind: 'manju',
      title: '漫剧',
      cover: '',
      episodeIndex: 3,
      episodeCount: 20,
      vid: 'vid-4',
      position: 30,
      duration: 120,
      updatedAt: 400,
    });
    next.dramaFavorites.set('series-1', {
      seriesId: 'series-1',
      kind: 'manju',
      title: '漫剧',
      cover: '',
      episodeCount: 20,
      createdAt: 200,
      updatedAt: 400,
    });

    const changes = diffSnapshot(previous, next, 500);
    expect(changes).toHaveLength(2);
    expect(
      changes.find((change) => change.kind === 'drama_history')?.payload,
    ).toMatchObject({
      seriesId: 'series-1',
      kind: 'manju',
      episodeIndex: 3,
      vid: 'vid-4',
    });
    expect(
      changes.find((change) => change.kind === 'drama_favorites')?.key,
    ).toBe('series-1');
  });

  it('漫画收藏和历史也会生成同步变更', () => {
    const previous = emptySnapshot();
    const next = emptySnapshot();
    next.mangaFavorites.set('1216570', {
      albumId: '1216570',
      title: '测试漫画',
      cover: '/jm/img?path=%2Fmedia%2Falbums%2F1216570_3x4.jpg',
      coverPath: '/media/albums/1216570_3x4.jpg',
      author: '作者',
      category: '同人',
      categorySub: '汉化',
      createdAt: 100,
      updatedAt: 120,
    });
    next.mangaHistory.set('1216570', {
      albumId: '1216570',
      title: '测试漫画',
      cover: '',
      coverPath: '',
      author: '作者',
      chapterId: '11',
      chapterIndex: 2,
      chapterName: '第 3 话',
      page: 3,
      total: 20,
      updatedAt: 130,
    });

    const changes = diffSnapshot(previous, next, 500);
    expect(changes.map((change) => change.kind).sort()).toEqual([
      'manga_favorites',
      'manga_history',
    ]);
    expect(changes.find((change) => change.kind === 'manga_favorites')?.payload)
      .toMatchObject({ albumId: '1216570', title: '测试漫画' });
    expect(changes.find((change) => change.kind === 'manga_history')?.payload)
      .toMatchObject({ chapterId: '11', page: 3, total: 20 });
  });

  it('全量同步会带上所有活动记录，墓碑转成删除变更', () => {
    const snapshot = emptySnapshot();
    snapshot.animeHistory.set('video:1', {
      videoId: 'video:1',
      videoName: '动画',
      coverUrl: '',
      episodeNum: 2,
      positionMs: 9000,
      durationMs: 10000,
      playerCode: '',
      updatedAt: 1000,
    });
    const active = allActiveChanges(snapshot);
    expect(active).toHaveLength(1);
    expect(active[0]).toMatchObject({
      kind: 'anime_history',
      key: 'video:1',
      deleted: false,
    });

    const tombstones = tombstonesToChanges([
      { kind: 'shelf', key: 'novel:2', deletedAt: 2000 },
    ]);
    expect(tombstones[0]).toMatchObject({
      kind: 'shelf',
      key: 'novel:2',
      deleted: true,
      updatedAt: 2000,
    });
  });

  it('美图收藏和历史会生成同步变更', () => {
    const previous = emptySnapshot();
    const next = emptySnapshot();
    next.galleryFavorites.set('534767', {
      id: '534767',
      title: '写真集',
      cover: 'https://cosplaytele.com/a.webp',
      photos: 66,
      videos: 1,
      createdAt: 1000,
      updatedAt: 2000,
    });
    next.galleryHistory.set('534767', {
      id: '534767',
      title: '写真集',
      cover: 'https://cosplaytele.com/a.webp',
      viewedAt: 3000,
    });

    const changes = diffSnapshot(previous, next);
    expect(changes.map((change) => change.kind).sort()).toEqual([
      'gallery_favorites',
      'gallery_history',
    ]);
    expect(
      changes.find((change) => change.kind === 'gallery_favorites')?.payload,
    ).toMatchObject({ id: '534767', photos: 66, videos: 1 });
    expect(
      changes.find((change) => change.kind === 'gallery_history')?.payload,
    ).toMatchObject({ id: '534767', viewedAt: 3000 });

    const active = allActiveChanges(next);
    expect(
      active.filter((change) => change.kind.startsWith('gallery_')),
    ).toHaveLength(2);
  });
});
