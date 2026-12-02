// SPDX-License-Identifier: GPL-3.0-only
/** 把 JM 上游字段整理成前端稳定使用的结构。 */
import type { JmChapterSource } from './photo.js';

export interface JmComicItem {
  id: string;
  title: string;
  author: string;
  category: string;
  categorySub: string;
  cover: string;
  coverPath: string;
  updatedAt: number;
  addDate: string;
}

export interface JmHomeBlock {
  id: string;
  type: string;
  title: string;
  filter: string;
  items: JmComicItem[];
}

export interface JmSeriesChapter {
  id: string;
  name: string;
  sort: number;
}

export interface JmAlbum {
  id: string;
  title: string;
  description: string;
  cover: string;
  coverPath: string;
  authors: string[];
  tags: string[];
  category: string;
  series: JmSeriesChapter[];
  seriesId: string;
  related: JmComicItem[];
  stats: {
    views: number;
    likes: number;
    comments: number;
    photos: number;
  };
  addTime: number;
  updatedAt: number;
  favorite: boolean;
  liked: boolean;
}

export interface JmChapterImage {
  name: string;
  page: string;
  path: string;
  src: string;
  host: string;
}

export interface JmChapter {
  id: string;
  albumId: string;
  scrambleId: number;
  speed: string;
  images: JmChapterImage[];
}

export interface JmHistoryItem {
  albumId: string;
  title: string;
  author: string;
  cover: string;
  coverPath: string;
  page: number;
  total: number;
  updatedAt: number;
  recordIds: string[];
}

export interface JmFavoriteItem extends JmComicItem {
  recordId: string;
}

type Raw = Record<string, unknown>;

function text(value: unknown): string {
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return '';
}

function number(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function int(value: unknown): number {
  return Math.trunc(number(value));
}

function secondsToMs(value: unknown): number {
  const parsed = number(value);
  if (!parsed) return 0;
  return parsed > 10_000_000_000 ? Math.trunc(parsed) : Math.trunc(parsed * 1000);
}

function rawObject(value: unknown): Raw {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Raw)
    : {};
}

function categoryTitle(value: unknown): string {
  if (typeof value === 'string') return value.trim();
  return text(rawObject(value).title);
}

function idOf(item: Raw): string {
  const raw = item.id ?? item.aid ?? item.AID ?? item.album_id ?? item.albumId;
  const value = text(raw);
  return /^\d{1,20}$/.test(value) ? value : '';
}

/** 只接受 /media/ 下的安全路径，避免把上游任意 URL 带进图片代理。 */
export function safeMediaPath(value: unknown): string {
  const raw = text(value);
  if (!raw) return '';
  let path = raw;
  if (/^https?:\/\//i.test(raw) || raw.startsWith('//')) {
    try {
      const url = new URL(raw.startsWith('//') ? `https:${raw}` : raw);
      path = url.pathname + url.search;
    } catch {
      return '';
    }
  }
  if (!path.startsWith('/media/')) return '';
  if (path.includes('\\') || path.includes('\0')) return '';
  for (const segment of path.split('?', 1)[0]!.split('/')) {
    let decoded = '';
    try {
      decoded = decodeURIComponent(segment);
    } catch {
      return '';
    }
    if (decoded === '.' || decoded === '..' || decoded.includes('/') || decoded.includes('\\')) {
      return '';
    }
  }
  return path;
}

function coverPathOf(item: Raw, id: string): string {
  const raw = item.image ?? item.cover ?? item.cover_url ?? item.coverUrl;
  const direct = safeMediaPath(raw);
  if (direct) return direct;
  const bare = text(raw);
  if (bare && !bare.includes('/') && /^[a-z0-9][\w.-]*\.(?:jpe?g|png|webp|gif)$/i.test(bare)) {
    return `/media/albums/${bare}`;
  }
  return id ? `/media/albums/${id}_3x4.jpg` : '';
}

export function jmImageSrc(path: string): string {
  return path ? `/jm/img?path=${encodeURIComponent(path)}` : '';
}

export function jmAvatarSrc(value: unknown): string {
  const raw = text(value);
  if (!raw) return '';
  const direct = safeMediaPath(raw);
  if (direct) return jmImageSrc(direct);
  const bare = raw.replace(/^\/+/, '').split(/[?#]/, 1)[0] ?? '';
  if (!bare || bare.includes('/')) return '';
  if (!/^[a-z0-9][\w.-]*\.(?:jpe?g|png|webp|gif)$/i.test(bare)) return '';
  return jmImageSrc(`/media/users/${bare}`);
}

export function normalizeComic(value: unknown): JmComicItem | null {
  const item = rawObject(value);
  const id = idOf(item);
  if (!id) return null;
  const coverPath = coverPathOf(item, id);
  return {
    id,
    title: text(item.name) || text(item.title) || `JM${id}`,
    author: Array.isArray(item.author)
      ? item.author.map(text).filter(Boolean).join(' / ')
      : text(item.author),
    category: categoryTitle(item.category),
    categorySub: categoryTitle(item.category_sub ?? item.categorySub),
    cover: jmImageSrc(coverPath),
    coverPath,
    updatedAt: secondsToMs(item.update_at ?? item.updateAt ?? item.updated_at),
    addDate: text(item.adddate ?? item.add_date),
  };
}

export function normalizeComicList(value: unknown): JmComicItem[] {
  if (!Array.isArray(value)) return [];
  const items: JmComicItem[] = [];
  const seen = new Set<string>();
  for (const raw of value) {
    const item = normalizeComic(raw);
    if (!item || seen.has(item.id)) continue;
    seen.add(item.id);
    items.push(item);
  }
  return items;
}

export function normalizeHomeBlocks(value: unknown): JmHomeBlock[] {
  if (!Array.isArray(value)) return [];
  const blocks: JmHomeBlock[] = [];
  for (const raw of value) {
    const block = rawObject(raw);
    const type = text(block.type);
    if (type === 'library' || type === 'novels') continue;
    const items = normalizeComicList(block.content);
    if (!items.length) continue;
    blocks.push({
      id: text(block.id),
      type,
      title: text(block.title) || '漫画推荐',
      filter: text(block.filter_val ?? block.slug),
      items,
    });
  }
  return blocks;
}

export function normalizeWeek(value: unknown): {
  periods: { id: string; label: string }[];
  types: { id: string; label: string }[];
} {
  const data = rawObject(value);
  const periods = Array.isArray(data.categories)
    ? data.categories.map((raw) => {
        const item = rawObject(raw);
        const id = text(item.id);
        return {
          id,
          label: text(item.title) || text(item.time) || `第 ${id} 期`,
        };
      }).filter((item) => item.id)
    : [];
  const types = Array.isArray(data.type)
    ? data.type.map((raw) => {
        const item = rawObject(raw);
        const id = text(item.id);
        return { id, label: text(item.title) || id };
      }).filter((item) => item.id)
    : [];
  return { periods, types };
}

export function normalizeCategories(value: unknown): {
  categories: {
    id: string;
    name: string;
    slug: string;
    total: number;
    children: { id: string; name: string; slug: string }[];
  }[];
  tagGroups: { title: string; tags: string[] }[];
} {
  const data = rawObject(value);
  const categories = Array.isArray(data.categories)
    ? data.categories.map((raw) => {
        const item = rawObject(raw);
        const children = Array.isArray(item.sub_categories)
          ? item.sub_categories.map((childRaw) => {
              const child = rawObject(childRaw);
              return {
                id: text(child.CID ?? child.id),
                name: text(child.name),
                slug: text(child.slug),
              };
            }).filter((child) => child.name || child.slug)
          : [];
        return {
          id: text(item.id),
          name: text(item.name),
          slug: text(item.slug),
          total: int(item.total_albums),
          children,
        };
      }).filter((item) => item.name)
    : [];
  const tagGroups = Array.isArray(data.blocks)
    ? data.blocks.map((raw) => {
        const block = rawObject(raw);
        return {
          title: text(block.title) || '热门标签',
          tags: Array.isArray(block.content)
            ? block.content.map(text).filter(Boolean)
            : [],
        };
      }).filter((group) => group.tags.length)
    : [];
  return { categories, tagGroups };
}

export function normalizeListPage(
  value: unknown,
  page: number,
  pageSize: number,
): {
  items: JmComicItem[];
  total: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
} {
  const data = rawObject(value);
  const items = normalizeComicList(data.content ?? data.list);
  const total = int(data.total);
  return {
    items,
    total,
    page,
    pageSize,
    hasMore: items.length >= pageSize && (total <= 0 || page * pageSize < total),
  };
}

export function normalizeAlbum(value: unknown): JmAlbum | null {
  const data = rawObject(value);
  const id = idOf(data);
  if (!id) return null;
  const series = Array.isArray(data.series)
    ? data.series.map((raw) => {
        const item = rawObject(raw);
        const chapterId = text(item.id);
        const sort = int(item.sort);
        return {
          id: chapterId,
          name: text(item.name) || text(item.title) || (sort ? `第 ${sort} 话` : ''),
          sort,
        };
      }).filter((item) => /^\d{1,20}$/.test(item.id))
    : [];
  series.sort((a, b) => a.sort - b.sort || Number(a.id) - Number(b.id));
  const authors = Array.isArray(data.author)
    ? data.author.map(text).filter(Boolean)
    : [text(data.author)].filter(Boolean);
  const tags = [
    ...(Array.isArray(data.tags) ? data.tags : []),
    ...(Array.isArray(data.actors) ? data.actors : []),
    ...(Array.isArray(data.works) ? data.works : []),
  ].map(text).filter(Boolean);
  const coverPath = coverPathOf(data, id);
  return {
    id,
    title: text(data.name) || `JM${id}`,
    description: text(data.description),
    cover: jmImageSrc(coverPath),
    coverPath,
    authors,
    tags: [...new Set(tags)],
    category:
      categoryTitle(data.category_sub) ||
      categoryTitle(data.category) ||
      text(data.category),
    series,
    seriesId: text(data.series_id),
    related: normalizeComicList(data.related_list),
    stats: {
      views: int(data.total_views),
      likes: int(data.likes),
      comments: int(data.comment_total),
      photos: int(data.total_photos),
    },
    addTime: secondsToMs(data.addtime),
    updatedAt: secondsToMs(
      data.update_at ?? data.updated_at ?? data.updatetime ?? data.addtime,
    ),
    favorite: data.is_favorite === true,
    liked: data.liked === true,
  };
}

export function normalizeChapter(
  chapterId: string,
  source: JmChapterSource,
): JmChapter {
  const images: JmChapterImage[] = [];
  const seen = new Set<string>();
  for (const name of source.images) {
    const path = safeMediaPath(`/media/photos/${source.jmid}/${name}${source.cache}`);
    if (!path || seen.has(path)) continue;
    seen.add(path);
    images.push({
      name,
      page: name.replace(/\.[^.]+$/, ''),
      path,
      src: `${jmImageSrc(path)}&host=${encodeURIComponent(source.imghost)}`,
      host: source.imghost,
    });
  }
  return {
    id: chapterId,
    albumId: source.albumId || source.jmid,
    scrambleId: source.scrambleId,
    speed: source.speed,
    images,
  };
}

export function normalizeFavorites(value: unknown): {
  items: JmFavoriteItem[];
  folders: { id: string; name: string }[];
} {
  const data = rawObject(value);
  const rawList = Array.isArray(data.list) ? data.list : [];
  const items: JmFavoriteItem[] = [];
  const seen = new Set<string>();
  for (const raw of rawList) {
    const record = rawObject(raw);
    const item = normalizeComic(record);
    if (!item || seen.has(item.id)) continue;
    seen.add(item.id);
    items.push({ ...item, recordId: text(record.id) });
  }
  const folders: { id: string; name: string }[] = [];
  const rawFolders = data.folder_list;
  if (Array.isArray(rawFolders)) {
    for (const raw of rawFolders) {
      const folder = rawObject(raw);
      const id = text(folder.id);
      if (id) folders.push({ id, name: text(folder.name) || `收藏夹 ${id}` });
    }
  } else if (rawFolders && typeof rawFolders === 'object') {
    for (const [id, name] of Object.entries(rawFolders as Raw)) {
      if (id) folders.push({ id, name: text(name) || `收藏夹 ${id}` });
    }
  }
  return { items, folders };
}

function historyAlbumId(item: Raw): string {
  const candidates = [
    item.aid,
    item.AID,
    item.album_id,
    item.albumId,
    item.albumID,
    rawObject(item.series).id,
    rawObject(item.series).aid,
    rawObject(item.album).id,
    rawObject(item.album).aid,
    item.series_id,
    item.seriesId,
    item.seriesID,
  ];
  for (const value of candidates) {
    const id = text(value);
    if (/^\d{1,20}$/.test(id) && id !== '0') return id;
  }
  return '';
}

export interface JmDailyRecord {
  date: string;
  signed: boolean;
  bonus: boolean;
}

export interface JmDaily {
  dailyId: string;
  eventName: string;
  threeDaysCoin: number;
  records: JmDailyRecord[];
}

function signedValue(value: unknown): boolean {
  return value === true || value === 1 || value === '1' ||
    String(value).toLowerCase() === 'true';
}

/** 签到记录上游偶尔给嵌套数组，统一摊平并只保留可展示字段。 */
export function normalizeDaily(value: unknown): JmDaily {
  const data = rawObject(value);
  const flat: unknown[] = [];
  const rawRecord = data.record;
  if (Array.isArray(rawRecord)) {
    for (const entry of rawRecord) {
      if (Array.isArray(entry)) flat.push(...entry);
      else flat.push(entry);
    }
  }
  const records: JmDailyRecord[] = [];
  for (const raw of flat) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
    const item = raw as Raw;
    records.push({
      date: text(item.date),
      signed: signedValue(item.signed),
      bonus: Boolean(item.bonus),
    });
  }
  return {
    dailyId: text(data.daily_id),
    eventName: text(data.event_name),
    threeDaysCoin: int(data.three_days_coin),
    records,
  };
}

export function normalizeHistory(value: unknown): {
  items: JmHistoryItem[];
  total: number;
  pageSize: number;
} {
  const data = rawObject(value);
  const rawList = Array.isArray(data.list) ? data.list : [];
  const groups = new Map<string, JmHistoryItem>();
  for (const raw of rawList) {
    const item = rawObject(raw);
    const recordId = text(item.id);
    const albumId = historyAlbumId(item);
    if (!albumId) continue;
    const coverPath = coverPathOf(item, albumId);
    const page = Math.max(0, int(item.page));
    const total = Math.max(0, int(item.total));
    const updatedAt = secondsToMs(item.update_at ?? item.updated_at ?? item.time) || Date.now();
    const existing = groups.get(albumId);
    if (existing) {
      existing.page = Math.max(existing.page, page);
      existing.total = Math.max(existing.total, total);
      existing.updatedAt = Math.max(existing.updatedAt, updatedAt);
      if (recordId) existing.recordIds.push(recordId);
      continue;
    }
    groups.set(albumId, {
      albumId,
      title: text(item.name) || text(item.title) || text(item.album_name) || `JM${albumId}`,
      author: Array.isArray(item.author)
        ? item.author.map(text).filter(Boolean).join(' / ')
        : text(item.author),
      cover: jmImageSrc(coverPath),
      coverPath,
      page,
      total,
      updatedAt,
      recordIds: recordId ? [recordId] : [],
    });
  }
  return {
    items: [...groups.values()].sort((a, b) => b.updatedAt - a.updatedAt),
    total: int(data.total),
    pageSize: rawList.length,
  };
}
