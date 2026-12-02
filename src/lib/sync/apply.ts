import {
  readLocalHistory,
  replaceLocalHistory,
  type LocalHistoryRecord,
} from '../history/local-history';
import {
  readShelf,
  replaceShelf,
  type ShelfItem,
} from '../shelf/shelf';
import {
  listProgress,
  replaceAllProgress,
  type NovelProgressEntry,
} from '../../features/novel/progress';
import {
  listAudioProgress,
  replaceAllAudioProgress,
  type AudioProgress,
} from '../../features/audio/progress';
import {
  listLightNovelProgress,
  replaceAllLightNovelProgress,
  type LightNovelProgressEntry,
} from '../../features/lightnovel/progress';
import {
  readAnimeFavorites,
  replaceAnimeFavorites,
  type AnimeFavorite,
} from '../favorites/anime-favorites';
import {
  readDramaHistory,
  replaceDramaHistory,
  type DramaHistoryRecord,
} from '../drama/history';
import {
  readDramaFavorites,
  replaceDramaFavorites,
  type DramaFavorite,
} from '../drama/favorites';
import {
  readMangaFavorites,
  replaceMangaFavorites,
} from '../manga/favorites';
import {
  readMangaHistory,
  replaceMangaHistory,
} from '../manga/history';
import {
  readGalleryFavorites,
  replaceGalleryFavorites,
} from '../gallery/favorites';
import {
  readGalleryHistory,
  replaceGalleryHistory,
} from '../gallery/history';
import type { MangaFavoriteRecord, MangaHistoryRecord } from '../../features/manga/types';
import type {
  GalleryFavoriteRecord,
  GalleryHistoryRecord,
} from '../../features/gallery/types';
import type { SyncChange, SyncItem, SyncTombstone } from './types';

export interface LocalSnapshot {
  shelf: Map<string, ShelfItem>;
  animeHistory: Map<string, LocalHistoryRecord>;
  novelProgress: Map<string, NovelProgressEntry>;
  audioProgress: Map<string, AudioProgress>;
  animeFavorites: Map<string, AnimeFavorite>;
  dramaHistory: Map<string, DramaHistoryRecord>;
  dramaFavorites: Map<string, DramaFavorite>;
  mangaFavorites: Map<string, MangaFavoriteRecord>;
  mangaHistory: Map<string, MangaHistoryRecord>;
  galleryFavorites: Map<string, GalleryFavoriteRecord>;
  galleryHistory: Map<string, GalleryHistoryRecord>;
  lightNovelProgress: Map<string, LightNovelProgressEntry>;
}

let applyingRemote = false;

export function isApplyingRemote(): boolean {
  return applyingRemote;
}

function shelfKey(item: ShelfItem): string {
  return `${item.mediaType}:${item.id}`;
}

export function readSnapshot(): LocalSnapshot {
  return {
    shelf: new Map(
      readShelf()
        .slice(0, 300)
        .map((item) => [shelfKey(item), item]),
    ),
    animeHistory: new Map(
      readLocalHistory()
        .slice(0, 200)
        .map((item) => [item.videoId, item]),
    ),
    novelProgress: new Map(
      listProgress()
        .slice(0, 200)
        .map((item) => [item.bookId, item]),
    ),
    audioProgress: new Map(
      listAudioProgress()
        .slice(0, 200)
        .map((item) => [item.bookId, item]),
    ),
    animeFavorites: new Map(
      readAnimeFavorites()
        .slice(0, 500)
        .map((item) => [item.videoId, item]),
    ),
    dramaHistory: new Map(
      readDramaHistory()
        .slice(0, 200)
        .map((item) => [item.seriesId, item]),
    ),
    dramaFavorites: new Map(
      readDramaFavorites()
        .slice(0, 500)
        .map((item) => [item.seriesId, item]),
    ),
    mangaFavorites: new Map(
      readMangaFavorites()
        .slice(0, 500)
        .map((item) => [item.albumId, item]),
    ),
    mangaHistory: new Map(
      readMangaHistory()
        .slice(0, 200)
        .map((item) => [item.albumId, item]),
    ),
    galleryFavorites: new Map(
      readGalleryFavorites()
        .slice(0, 500)
        .map((item) => [item.id, item]),
    ),
    galleryHistory: new Map(
      readGalleryHistory()
        .slice(0, 300)
        .map((item) => [item.id, item]),
    ),
    lightNovelProgress: new Map(
      listLightNovelProgress()
        .slice(0, 200)
        .map((item) => [String(item.aid), item]),
    ),
  };
}

function signature(value: unknown): string {
  return JSON.stringify(value);
}

function progressPayload(entry: NovelProgressEntry): Record<string, unknown> {
  return {
    chapterId: entry.chapterId,
    chapterTitle: entry.chapterTitle,
    index: entry.index,
    bookTitle: entry.bookTitle,
    cover: entry.cover,
    updatedAt: entry.updatedAt,
  };
}

function lightNovelPayload(
  entry: LightNovelProgressEntry,
): Record<string, unknown> {
  return {
    chapterId: entry.chapterId,
    chapterTitle: entry.chapterTitle,
    chapterIndex: entry.index,
    fraction: entry.fraction,
    bookTitle: entry.bookTitle,
    cover: entry.cover,
    author: entry.author,
    updatedAt: entry.updatedAt,
  };
}

function audioPayload(entry: AudioProgress): Record<string, unknown> {
  return {
    title: entry.title,
    cover: entry.cover,
    author: entry.author,
    isAudio: entry.isAudio,
    chapterId: entry.chapterId,
    chapterTitle: entry.chapterTitle,
    index: entry.index,
    chapterCount: entry.chapterCount,
    position: entry.position,
    duration: entry.duration,
    toneId: entry.toneId,
    mode: entry.mode,
    rate: entry.rate,
    updatedAt: entry.updatedAt,
  };
}

function recordTime(
  kind:
    | 'shelf'
    | 'anime_history'
    | 'novel_progress'
    | 'audio_progress'
    | 'anime_favorites'
    | 'drama_history'
    | 'drama_favorites'
    | 'manga_favorites'
    | 'manga_history'
    | 'gallery_favorites'
    | 'gallery_history'
    | 'lightnovel_progress',
  record: unknown,
): number {
  if (kind === 'shelf') return (record as ShelfItem).addedAt || 0;
  return (record as { updatedAt?: number }).updatedAt || 0;
}

/** 本机前后快照差异 → 待上传变更；删除记录会同时进墓碑。 */
export function diffSnapshot(
  previous: LocalSnapshot,
  next: LocalSnapshot,
  now = Date.now(),
): SyncChange[] {
  const changes: SyncChange[] = [];

  const compare = <T>(
    kind:
      | 'shelf'
      | 'anime_history'
      | 'novel_progress'
      | 'audio_progress'
      | 'anime_favorites'
      | 'drama_history'
      | 'drama_favorites'
      | 'manga_favorites'
      | 'manga_history'
      | 'gallery_favorites'
      | 'gallery_history'
      | 'lightnovel_progress',
    before: Map<string, T>,
    after: Map<string, T>,
    payloadOf: (value: T) => Record<string, unknown>,
  ) => {
    if (!after) return;
    for (const [key, value] of after) {
      const old = before?.get(key);
      if (old && signature(old) === signature(value)) continue;
      const updatedAt = Math.max(recordTime(kind, value), now);
      changes.push({
        kind,
        key,
        updatedAt,
        deleted: false,
        payload: payloadOf(value),
      });
    }
    if (!before) return;
    for (const key of before.keys()) {
      if (after.has(key)) continue;
      changes.push({
        kind,
        key,
        updatedAt: now,
        deleted: true,
        payload: null,
      });
    }
  };

  compare('shelf', previous.shelf, next.shelf, (item) => ({ ...item }));
  compare('anime_history', previous.animeHistory, next.animeHistory, (item) => ({
    ...item,
  }));
  compare('novel_progress', previous.novelProgress, next.novelProgress, (item) =>
    progressPayload(item),
  );
  compare('audio_progress', previous.audioProgress, next.audioProgress, (item) =>
    audioPayload(item),
  );
  compare(
    'anime_favorites',
    previous.animeFavorites,
    next.animeFavorites,
    (item) => ({ ...item }),
  );
  compare(
    'drama_history',
    previous.dramaHistory,
    next.dramaHistory,
    (item) => ({ ...item }),
  );
  compare(
    'drama_favorites',
    previous.dramaFavorites,
    next.dramaFavorites,
    (item) => ({ ...item }),
  );
  compare(
    'manga_favorites',
    previous.mangaFavorites,
    next.mangaFavorites,
    (item) => ({ ...item }),
  );
  compare(
    'manga_history',
    previous.mangaHistory,
    next.mangaHistory,
    (item) => ({ ...item }),
  );
  compare(
    'gallery_favorites',
    previous.galleryFavorites,
    next.galleryFavorites,
    (item) => ({ ...item }),
  );
  compare(
    'gallery_history',
    previous.galleryHistory,
    next.galleryHistory,
    (item) => ({ ...item }),
  );
  compare(
    'lightnovel_progress',
    previous.lightNovelProgress ?? new Map(),
    next.lightNovelProgress ?? new Map(),
    (item) => lightNovelPayload(item),
  );

  return changes;
}

export function allActiveChanges(snapshot: LocalSnapshot): SyncChange[] {
  const changes: SyncChange[] = [];
  for (const [key, item] of snapshot.shelf) {
    changes.push({
      kind: 'shelf',
      key,
      updatedAt: item.addedAt || Date.now(),
      deleted: false,
      payload: { ...item },
    });
  }
  for (const [key, item] of snapshot.animeHistory) {
    changes.push({
      kind: 'anime_history',
      key,
      updatedAt: item.updatedAt || Date.now(),
      deleted: false,
      payload: { ...item },
    });
  }
  for (const [key, item] of snapshot.novelProgress) {
    changes.push({
      kind: 'novel_progress',
      key,
      updatedAt: item.updatedAt || Date.now(),
      deleted: false,
      payload: progressPayload(item),
    });
  }
  for (const [key, item] of snapshot.audioProgress) {
    changes.push({
      kind: 'audio_progress',
      key,
      updatedAt: item.updatedAt || Date.now(),
      deleted: false,
      payload: audioPayload(item),
    });
  }
  for (const [key, item] of snapshot.animeFavorites) {
    changes.push({
      kind: 'anime_favorites',
      key,
      updatedAt: item.updatedAt || Date.now(),
      deleted: false,
      payload: { ...item },
    });
  }
  for (const [key, item] of snapshot.dramaHistory) {
    changes.push({
      kind: 'drama_history',
      key,
      updatedAt: item.updatedAt || Date.now(),
      deleted: false,
      payload: { ...item },
    });
  }
  for (const [key, item] of snapshot.dramaFavorites) {
    changes.push({
      kind: 'drama_favorites',
      key,
      updatedAt: item.updatedAt || Date.now(),
      deleted: false,
      payload: { ...item },
    });
  }
  for (const [key, item] of snapshot.mangaFavorites) {
    changes.push({
      kind: 'manga_favorites',
      key,
      updatedAt: item.updatedAt || Date.now(),
      deleted: false,
      payload: { ...item },
    });
  }
  for (const [key, item] of snapshot.mangaHistory) {
    changes.push({
      kind: 'manga_history',
      key,
      updatedAt: item.updatedAt || Date.now(),
      deleted: false,
      payload: { ...item },
    });
  }
  for (const [key, item] of snapshot.galleryFavorites) {
    changes.push({
      kind: 'gallery_favorites',
      key,
      updatedAt: item.updatedAt || Date.now(),
      deleted: false,
      payload: { ...item },
    });
  }
  for (const [key, item] of snapshot.galleryHistory) {
    changes.push({
      kind: 'gallery_history',
      key,
      updatedAt: item.viewedAt || Date.now(),
      deleted: false,
      payload: { ...item },
    });
  }
  const lightNovelProgress =
    snapshot.lightNovelProgress ?? new Map<string, LightNovelProgressEntry>();
  for (const [key, item] of lightNovelProgress) {
    changes.push({
      kind: 'lightnovel_progress',
      key,
      updatedAt: item.updatedAt || Date.now(),
      deleted: false,
      payload: lightNovelPayload(item),
    });
  }
  return changes;
}

export function tombstonesToChanges(
  tombstones: SyncTombstone[],
): SyncChange[] {
  return tombstones.map((item) => ({
    kind: item.kind,
    key: item.key,
    updatedAt: item.deletedAt,
    deleted: true,
    payload: null,
  }));
}

function stringField(
  payload: Record<string, unknown> | null,
  key: string,
): string {
  const value = payload?.[key];
  return typeof value === 'string' ? value : '';
}

function numberField(
  payload: Record<string, unknown> | null,
  key: string,
): number {
  const value = payload?.[key];
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.trunc(value)
    : 0;
}

function floatField(
  payload: Record<string, unknown> | null,
  key: string,
): number {
  const value = payload?.[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

function localTime(
  kind: SyncItem['kind'],
  snapshot: LocalSnapshot,
  key: string,
): number {
  if (kind === 'shelf') return snapshot.shelf.get(key)?.addedAt ?? 0;
  if (kind === 'anime_history') {
    return snapshot.animeHistory.get(key)?.updatedAt ?? 0;
  }
  if (kind === 'novel_progress') {
    return snapshot.novelProgress.get(key)?.updatedAt ?? 0;
  }
  if (kind === 'audio_progress') {
    return snapshot.audioProgress.get(key)?.updatedAt ?? 0;
  }
  if (kind === 'anime_favorites') {
    return snapshot.animeFavorites.get(key)?.updatedAt ?? 0;
  }
  if (kind === 'drama_history') {
    return snapshot.dramaHistory.get(key)?.updatedAt ?? 0;
  }
  if (kind === 'drama_favorites') {
    return snapshot.dramaFavorites.get(key)?.updatedAt ?? 0;
  }
  if (kind === 'manga_favorites') {
    return snapshot.mangaFavorites.get(key)?.updatedAt ?? 0;
  }
  if (kind === 'manga_history') {
    return snapshot.mangaHistory.get(key)?.updatedAt ?? 0;
  }
  if (kind === 'gallery_favorites') {
    return snapshot.galleryFavorites.get(key)?.updatedAt ?? 0;
  }
  if (kind === 'gallery_history') {
    return snapshot.galleryHistory.get(key)?.viewedAt ?? 0;
  }
  if (kind === 'lightnovel_progress') {
    return snapshot.lightNovelProgress.get(key)?.updatedAt ?? 0;
  }
  return 0;
}

/**
 * 把服务端变更写回本机。若本机有更新的未上传记录或墓碑，保留本机，
 * 避免慢请求把刚看/刚删的进度覆盖掉。
 */
export function applyRemoteItems(
  items: SyncItem[],
  pendingTombstones: SyncTombstone[],
): { applied: number; touched: Set<SyncItem['kind']> } {
  applyingRemote = true;
  try {
    return applyRemoteItemsInner(items, pendingTombstones);
  } finally {
    applyingRemote = false;
  }
}

function applyRemoteItemsInner(
  items: SyncItem[],
  pendingTombstones: SyncTombstone[],
): { applied: number; touched: Set<SyncItem['kind']> } {
  const snapshot = readSnapshot();
  const tombstones = new Map(
    pendingTombstones.map((item) => [
      `${item.kind}:${item.key}`,
      item.deletedAt,
    ]),
  );
  const touched = new Set<SyncItem['kind']>();
  let applied = 0;

  for (const item of items) {
    const key = item.key;
    const local = localTime(item.kind, snapshot, key);
    const pendingDelete = tombstones.get(`${item.kind}:${key}`) ?? 0;
    if (local > item.updatedAt || pendingDelete > item.updatedAt) continue;

    if (item.deleted) {
      if (item.kind === 'shelf') snapshot.shelf.delete(key);
      if (item.kind === 'anime_history') snapshot.animeHistory.delete(key);
      if (item.kind === 'novel_progress') snapshot.novelProgress.delete(key);
      if (item.kind === 'audio_progress') snapshot.audioProgress.delete(key);
      if (item.kind === 'anime_favorites') snapshot.animeFavorites.delete(key);
      if (item.kind === 'drama_history') snapshot.dramaHistory.delete(key);
      if (item.kind === 'drama_favorites') snapshot.dramaFavorites.delete(key);
      if (item.kind === 'manga_favorites') snapshot.mangaFavorites.delete(key);
      if (item.kind === 'manga_history') snapshot.mangaHistory.delete(key);
      if (item.kind === 'gallery_favorites') snapshot.galleryFavorites.delete(key);
      if (item.kind === 'gallery_history') snapshot.galleryHistory.delete(key);
      if (item.kind === 'lightnovel_progress') {
        snapshot.lightNovelProgress.delete(key);
      }
      touched.add(item.kind);
      applied += 1;
      continue;
    }

    if (item.kind === 'shelf') {
      const rawType = item.payload?.mediaType;
      const mediaType =
        rawType === 'manga' ||
        rawType === 'audio' ||
        rawType === 'lightnovel'
          ? rawType
          : 'novel';
      const id =
        stringField(item.payload, 'id') ||
        key.slice(key.indexOf(':') + 1);
      if (!id) continue;
      snapshot.shelf.set(key, {
        mediaType,
        id,
        title: stringField(item.payload, 'title') || id,
        author: stringField(item.payload, 'author'),
        cover: stringField(item.payload, 'cover'),
        category: stringField(item.payload, 'category'),
        addedAt: numberField(item.payload, 'addedAt') || item.updatedAt,
      });
      touched.add('shelf');
      applied += 1;
      continue;
    }

    if (item.kind === 'anime_history') {
      const videoId = stringField(item.payload, 'videoId') || key;
      if (!videoId) continue;
      snapshot.animeHistory.set(key, {
        videoId,
        videoName: stringField(item.payload, 'videoName') || videoId,
        coverUrl: stringField(item.payload, 'coverUrl'),
        episodeNum: numberField(item.payload, 'episodeNum') || 1,
        positionMs: numberField(item.payload, 'positionMs'),
        durationMs: numberField(item.payload, 'durationMs'),
        playerCode: stringField(item.payload, 'playerCode'),
        updatedAt: numberField(item.payload, 'updatedAt') || item.updatedAt,
      });
      touched.add('anime_history');
      applied += 1;
      continue;
    }

    if (item.kind === 'novel_progress') {
      snapshot.novelProgress.set(key, {
        bookId: key,
        chapterId: stringField(item.payload, 'chapterId'),
        chapterTitle: stringField(item.payload, 'chapterTitle'),
        index: numberField(item.payload, 'index'),
        bookTitle: stringField(item.payload, 'bookTitle'),
        cover: stringField(item.payload, 'cover'),
        updatedAt: numberField(item.payload, 'updatedAt') || item.updatedAt,
      });
      touched.add('novel_progress');
      applied += 1;
      continue;
    }

    if (item.kind === 'lightnovel_progress') {
      const aid = Number(key);
      const chapterId = numberField(item.payload, 'chapterId');
      if (!Number.isInteger(aid) || aid <= 0 || chapterId <= 0) continue;
      snapshot.lightNovelProgress.set(key, {
        aid,
        chapterId,
        chapterTitle: stringField(item.payload, 'chapterTitle'),
        index: Math.max(0, numberField(item.payload, 'chapterIndex')),
        fraction: Math.min(
          1,
          Math.max(0, floatField(item.payload, 'fraction')),
        ),
        bookTitle: stringField(item.payload, 'bookTitle'),
        cover: stringField(item.payload, 'cover'),
        author: stringField(item.payload, 'author'),
        updatedAt: numberField(item.payload, 'updatedAt') || item.updatedAt,
      });
      touched.add('lightnovel_progress');
      applied += 1;
      continue;
    }

    if (item.kind === 'audio_progress') {
      const chapterId = stringField(item.payload, 'chapterId');
      if (!chapterId) continue;
      snapshot.audioProgress.set(key, {
        bookId: key,
        title: stringField(item.payload, 'title'),
        cover: stringField(item.payload, 'cover'),
        author: stringField(item.payload, 'author'),
        isAudio: item.payload?.isAudio === true,
        chapterId,
        chapterTitle: stringField(item.payload, 'chapterTitle'),
        index: numberField(item.payload, 'index'),
        chapterCount: numberField(item.payload, 'chapterCount'),
        position: Math.max(0, floatField(item.payload, 'position')),
        duration: Math.max(0, floatField(item.payload, 'duration')),
        toneId: stringField(item.payload, 'toneId') || '0',
        mode: item.payload?.mode === 'narrator' ? 'narrator' : 'tts',
        rate: floatField(item.payload, 'rate') || 1,
        updatedAt: numberField(item.payload, 'updatedAt') || item.updatedAt,
      });
      touched.add('audio_progress');
      applied += 1;
      continue;
    }

    if (item.kind === 'anime_favorites') {
      const videoId = stringField(item.payload, 'videoId') || key;
      if (!videoId) continue;
      snapshot.animeFavorites.set(videoId, {
        videoId,
        videoName: stringField(item.payload, 'videoName') || videoId,
        coverUrl: stringField(item.payload, 'coverUrl'),
        createdAt:
          numberField(item.payload, 'createdAt') || item.updatedAt,
        updatedAt: numberField(item.payload, 'updatedAt') || item.updatedAt,
        typeItemName: stringField(item.payload, 'typeItemName') || undefined,
        updateSchedule:
          stringField(item.payload, 'updateSchedule') || undefined,
        currentEpisodes:
          numberField(item.payload, 'currentEpisodes') || undefined,
        episodeNum: stringField(item.payload, 'episodeNum') || undefined,
        watchProgress:
          stringField(item.payload, 'watchProgress') || undefined,
      });
      touched.add('anime_favorites');
      applied += 1;
    }

    if (item.kind === 'drama_history') {
      const seriesId = stringField(item.payload, 'seriesId') || key;
      if (!seriesId) continue;
      snapshot.dramaHistory.set(seriesId, {
        seriesId,
        kind: item.payload?.kind === 'manju' ? 'manju' : 'video',
        title: stringField(item.payload, 'title') || seriesId,
        cover: stringField(item.payload, 'cover'),
        episodeIndex: Math.max(0, numberField(item.payload, 'episodeIndex')),
        episodeCount: Math.max(0, numberField(item.payload, 'episodeCount')),
        vid: stringField(item.payload, 'vid'),
        position: Math.max(0, floatField(item.payload, 'position')),
        duration: Math.max(0, floatField(item.payload, 'duration')),
        updatedAt: numberField(item.payload, 'updatedAt') || item.updatedAt,
      });
      touched.add('drama_history');
      applied += 1;
      continue;
    }

    if (item.kind === 'drama_favorites') {
      const seriesId = stringField(item.payload, 'seriesId') || key;
      if (!seriesId) continue;
      const createdAt = numberField(item.payload, 'createdAt') || item.updatedAt;
      snapshot.dramaFavorites.set(seriesId, {
        seriesId,
        kind: item.payload?.kind === 'manju' ? 'manju' : 'video',
        title: stringField(item.payload, 'title') || seriesId,
        cover: stringField(item.payload, 'cover'),
        episodeCount: Math.max(0, numberField(item.payload, 'episodeCount')),
        createdAt,
        updatedAt: numberField(item.payload, 'updatedAt') || item.updatedAt,
      });
      touched.add('drama_favorites');
      applied += 1;
      continue;
    }

    if (item.kind === 'manga_favorites') {
      const albumId = stringField(item.payload, 'albumId') || key;
      if (!albumId) continue;
      const createdAt = numberField(item.payload, 'createdAt') || item.updatedAt;
      snapshot.mangaFavorites.set(albumId, {
        albumId,
        title: stringField(item.payload, 'title') || `JM${albumId}`,
        cover: stringField(item.payload, 'cover'),
        coverPath: stringField(item.payload, 'coverPath'),
        author: stringField(item.payload, 'author'),
        category: stringField(item.payload, 'category'),
        categorySub: stringField(item.payload, 'categorySub'),
        createdAt,
        updatedAt: numberField(item.payload, 'updatedAt') || item.updatedAt,
      });
      touched.add('manga_favorites');
      applied += 1;
      continue;
    }

    if (item.kind === 'manga_history') {
      const albumId = stringField(item.payload, 'albumId') || key;
      if (!albumId) continue;
      snapshot.mangaHistory.set(albumId, {
        albumId,
        title: stringField(item.payload, 'title') || `JM${albumId}`,
        cover: stringField(item.payload, 'cover'),
        coverPath: stringField(item.payload, 'coverPath'),
        author: stringField(item.payload, 'author'),
        chapterId: stringField(item.payload, 'chapterId'),
        chapterIndex: Math.max(0, numberField(item.payload, 'chapterIndex')),
        chapterName: stringField(item.payload, 'chapterName'),
        page: Math.max(0, numberField(item.payload, 'page')),
        total: Math.max(0, numberField(item.payload, 'total')),
        updatedAt: numberField(item.payload, 'updatedAt') || item.updatedAt,
      });
      touched.add('manga_history');
      applied += 1;
    }

    if (item.kind === 'gallery_favorites') {
      const id = stringField(item.payload, 'id') || key;
      if (!id) continue;
      const createdAt = numberField(item.payload, 'createdAt') || item.updatedAt;
      snapshot.galleryFavorites.set(id, {
        id,
        title: stringField(item.payload, 'title') || `美图 ${id}`,
        cover: stringField(item.payload, 'cover'),
        photos: Math.max(0, numberField(item.payload, 'photos')),
        videos: Math.max(0, numberField(item.payload, 'videos')),
        createdAt,
        updatedAt: numberField(item.payload, 'updatedAt') || item.updatedAt,
      });
      touched.add('gallery_favorites');
      applied += 1;
      continue;
    }

    if (item.kind === 'gallery_history') {
      const id = stringField(item.payload, 'id') || key;
      if (!id) continue;
      snapshot.galleryHistory.set(id, {
        id,
        title: stringField(item.payload, 'title') || `美图 ${id}`,
        cover: stringField(item.payload, 'cover'),
        viewedAt: numberField(item.payload, 'viewedAt') || item.updatedAt,
      });
      touched.add('gallery_history');
      applied += 1;
    }
  }

  if (touched.has('shelf')) {
    replaceShelf([...snapshot.shelf.values()]);
  }
  if (touched.has('anime_history')) {
    replaceLocalHistory([...snapshot.animeHistory.values()]);
  }
  if (touched.has('novel_progress')) {
    replaceAllProgress([...snapshot.novelProgress.values()]);
  }
  if (touched.has('audio_progress')) {
    replaceAllAudioProgress([...snapshot.audioProgress.values()]);
  }
  if (touched.has('anime_favorites')) {
    replaceAnimeFavorites([...snapshot.animeFavorites.values()]);
  }
  if (touched.has('drama_history')) {
    replaceDramaHistory([...snapshot.dramaHistory.values()]);
  }
  if (touched.has('drama_favorites')) {
    replaceDramaFavorites([...snapshot.dramaFavorites.values()]);
  }
  if (touched.has('manga_favorites')) {
    replaceMangaFavorites([...snapshot.mangaFavorites.values()]);
  }
  if (touched.has('manga_history')) {
    replaceMangaHistory([...snapshot.mangaHistory.values()]);
  }
  if (touched.has('gallery_favorites')) {
    replaceGalleryFavorites([...snapshot.galleryFavorites.values()]);
  }
  if (touched.has('gallery_history')) {
    replaceGalleryHistory([...snapshot.galleryHistory.values()]);
  }
  if (touched.has('lightnovel_progress')) {
    replaceAllLightNovelProgress([...snapshot.lightNovelProgress.values()]);
  }
  return { applied, touched };
}
