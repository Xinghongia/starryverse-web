// SPDX-License-Identifier: GPL-3.0-only
/** JM 业务接口封装、公开接口缓存和官方云端操作。 */
import {
  JM_IMAGE_HOSTS,
  isKnownJmImageHost,
  normalizeJmOrigin,
} from './config.js';
import { JmError, jmRequest, type JmCookies } from './client.js';
import { parseJmChapterHtml } from './photo.js';
import {
  normalizeAlbum,
  normalizeCategories,
  normalizeChapter,
  normalizeComicList,
  normalizeDaily,
  normalizeFavorites,
  normalizeHistory,
  normalizeHomeBlocks,
  normalizeListPage,
  normalizeWeek,
  type JmAlbum,
  type JmChapter,
  type JmComicItem,
  type JmDaily,
  type JmFavoriteItem,
  type JmHistoryItem,
  type JmHomeBlock,
} from './normalize.js';

export interface JmSession {
  cookies: JmCookies;
  origin: string;
}

interface CacheEntry {
  value: unknown;
  expiresAt: number;
}

const cache = new Map<string, CacheEntry>();
const inflight = new Map<string, Promise<unknown>>();
const MAX_CACHE_ENTRIES = 300;

function pruneCache(): void {
  if (cache.size <= MAX_CACHE_ENTRIES) return;
  const now = Date.now();
  for (const [key, entry] of cache) {
    if (entry.expiresAt <= now) cache.delete(key);
  }
  while (cache.size > MAX_CACHE_ENTRIES) {
    const first = cache.keys().next().value;
    if (first === undefined) break;
    cache.delete(first);
  }
}

export async function cachedJm<T>(
  key: string,
  ttlMs: number,
  loader: () => Promise<T>,
): Promise<T> {
  const now = Date.now();
  const hit = cache.get(key);
  if (hit && hit.expiresAt > now) return hit.value as T;
  const pending = inflight.get(key);
  if (pending) return pending as Promise<T>;
  const promise = loader()
    .then((value) => {
      cache.set(key, { value, expiresAt: Date.now() + ttlMs });
      pruneCache();
      return value;
    })
    .finally(() => {
      inflight.delete(key);
    });
  inflight.set(key, promise);
  return promise;
}

const PUBLIC_TTL = 60_000;
const ALBUM_TTL = 5 * 60_000;
const CHAPTER_TTL = 10 * 60_000;
const CATEGORY_TTL = 10 * 60_000;

/** 用户偏好线路只影响匿名请求；缓存键必须带上它，避免串线路。 */
function originKey(origin: string | undefined): string {
  return origin ? `@${origin}` : '';
}

export function jmHome(origin = ''): Promise<JmHomeBlock[]> {
  return cachedJm(`home${originKey(origin)}`, PUBLIC_TTL, async () => {
    const { data } = await jmRequest<unknown>({
      path: '/promote',
      preferredOrigin: origin,
    });
    return normalizeHomeBlocks(data);
  });
}

export function jmHomeList(id: string, page: number, origin = ''): Promise<{
  items: JmComicItem[];
  total: number;
  hasMore: boolean;
}> {
  return cachedJm(`home-list:${id}:${page}${originKey(origin)}`, PUBLIC_TTL, async () => {
    const { data } = await jmRequest<unknown>({
      path: '/promote_list',
      query: { id, page },
      preferredOrigin: origin,
    });
    const raw = (data ?? {}) as Record<string, unknown>;
    const items = normalizeComicList(raw.list);
    const total = Number(raw.total) || 0;
    return {
      items,
      total,
      hasMore: items.length >= 20 && (total <= 0 || page * 20 < total),
    };
  });
}

export function jmWeek(origin = ''): Promise<{
  periods: { id: string; label: string }[];
  types: { id: string; label: string }[];
}> {
  return cachedJm(`week${originKey(origin)}`, CATEGORY_TTL, async () => {
    const { data } = await jmRequest<unknown>({
      path: '/week',
      preferredOrigin: origin,
    });
    return normalizeWeek(data);
  });
}

export function jmWeekList(
  id: string,
  type: string,
  page: number,
  origin = '',
): Promise<{
  items: JmComicItem[];
  total: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
}> {
  return cachedJm(`week-list:${id}:${type}:${page}${originKey(origin)}`, PUBLIC_TTL, async () => {
    const { data } = await jmRequest<unknown>({
      path: '/week/filter',
      query: { id, type, page },
      preferredOrigin: origin,
    });
    return normalizeListPage(data, page, 20);
  });
}

export function jmCategories(origin = ''): Promise<{
  categories: {
    id: string;
    name: string;
    slug: string;
    total: number;
    children: { id: string; name: string; slug: string }[];
  }[];
  tagGroups: { title: string; tags: string[] }[];
}> {
  return cachedJm(`categories${originKey(origin)}`, CATEGORY_TTL, async () => {
    const { data } = await jmRequest<unknown>({
      path: '/categories',
      preferredOrigin: origin,
    });
    return normalizeCategories(data);
  });
}

const UPSTREAM_LIST_SIZE = 80;

/**
 * 上游搜索/分类每页固定 80 条，直接展示会破坏 6/3 列网格。
 * 这里按请求页大小重新切片；跨上游页时再补一次请求。
 */
async function pagedUpstreamList(
  fetchPage: (upstreamPage: number) => Promise<{ items: JmComicItem[]; total: number }>,
  page: number,
  size: number,
): Promise<{
  items: JmComicItem[];
  total: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
}> {
  const start = (page - 1) * size;
  const upstreamPage = Math.floor(start / UPSTREAM_LIST_SIZE) + 1;
  const offset = start % UPSTREAM_LIST_SIZE;
  const first = await fetchPage(upstreamPage);
  let items = first.items.slice(offset, offset + size);
  if (items.length < size && first.items.length >= UPSTREAM_LIST_SIZE) {
    const second = await fetchPage(upstreamPage + 1);
    items = items.concat(second.items.slice(0, size - items.length));
  }
  return {
    items,
    total: first.total,
    page,
    pageSize: size,
    hasMore: items.length >= size && (first.total <= 0 || page * size < first.total),
  };
}

export function jmCategoryList(
  c: string,
  o: string,
  page: number,
  size = 30,
  origin = '',
): Promise<{
  items: JmComicItem[];
  total: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
}> {
  return cachedJm(`category-list:${c}:${o}:${page}:${size}${originKey(origin)}`, PUBLIC_TTL, async () => {
    return pagedUpstreamList(
      async (upstreamPage) => {
        const { data } = await jmRequest<unknown>({
          path: '/categories/filter',
          query: { c, o, page: upstreamPage },
          preferredOrigin: origin,
        });
        const normalized = normalizeListPage(data, upstreamPage, UPSTREAM_LIST_SIZE);
        return { items: normalized.items, total: normalized.total };
      },
      page,
      size,
    );
  });
}

export function jmSearch(
  q: string,
  o: string,
  page: number,
  size = 30,
  origin = '',
): Promise<{
  items: JmComicItem[];
  total: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
}> {
  return cachedJm(`search:${q}:${o}:${page}:${size}${originKey(origin)}`, PUBLIC_TTL, async () => {
    return pagedUpstreamList(
      async (upstreamPage) => {
        const { data } = await jmRequest<unknown>({
          path: '/search',
          query: { search_query: q, o, page: upstreamPage },
          preferredOrigin: origin,
        });
        const normalized = normalizeListPage(data, upstreamPage, UPSTREAM_LIST_SIZE);
        return { items: normalized.items, total: normalized.total };
      },
      page,
      size,
    );
  });
}

export function jmAlbum(id: string, origin = ''): Promise<JmAlbum> {
  return cachedJm(`album:${id}${originKey(origin)}`, ALBUM_TTL, async () => {
    const { data } = await jmRequest<unknown>({
      path: '/album',
      query: { id },
      preferredOrigin: origin,
    });
    const album = normalizeAlbum(data);
    if (!album) throw new JmError('JM 详情数据格式异常', 502, 'jm_album_invalid');
    return album;
  });
}

export function jmChapter(id: string, shunt = 1, origin = ''): Promise<JmChapter> {
  return cachedJm(`chapter:${id}:${shunt}${originKey(origin)}`, CHAPTER_TTL, async () => {
    const { data } = await jmRequest<string>({
      path: '/chapter_view_template',
      query: {
        id,
        app_img_shunt: shunt,
        mode: 'vertical',
        page: 0,
        express: 'off',
        v: Math.floor(Date.now() / 1000),
      },
      raw: true,
      preferredOrigin: origin,
    });
    try {
      return normalizeChapter(id, parseJmChapterHtml(data));
    } catch (error) {
      throw new JmError(
        error instanceof Error ? error.message : '解析 JM 章节失败',
        502,
        'jm_chapter_parse',
      );
    }
  });
}

export async function jmDaily(
  session: JmSession,
  upstreamUserId: string,
): Promise<JmDaily> {
  const { data } = await jmRequest<unknown>({
    path: '/daily',
    query: { user_id: upstreamUserId },
    cookies: session.cookies,
    origin: session.origin,
  });
  return normalizeDaily(data);
}

export async function jmDailyCheck(
  session: JmSession,
  upstreamUserId: string,
  dailyId: string,
): Promise<{ message: string; raw: unknown }> {
  const { data } = await jmRequest<unknown>({
    path: '/daily_chk',
    method: 'POST',
    form: [
      { name: 'user_id', value: upstreamUserId },
      { name: 'daily_id', value: dailyId },
    ],
    cookies: session.cookies,
    origin: session.origin,
  });
  const raw = data && typeof data === 'object' && !Array.isArray(data)
    ? (data as Record<string, unknown>)
    : {};
  return {
    message: typeof raw.msg === 'string' ? raw.msg : '',
    raw: data,
  };
}

export function jmOfficialFavorites(
  session: JmSession,
  page: number,
  o: string,
): Promise<{ items: JmFavoriteItem[]; folders: { id: string; name: string }[] }> {
  return jmRequest<unknown>({
    path: '/favorite',
    query: { page, o, folder_id: 0 },
    cookies: session.cookies,
    origin: session.origin,
  }).then(({ data }) => normalizeFavorites(data));
}

export function jmOfficialHistory(
  session: JmSession,
  page: number,
): Promise<{ items: JmHistoryItem[]; total: number }> {
  return jmRequest<unknown>({
    path: '/watch_list',
    query: { page },
    cookies: session.cookies,
    origin: session.origin,
  }).then(({ data }) => {
    const normalized = normalizeHistory(data);
    return { items: normalized.items, total: normalized.total };
  });
}

async function jmAuthedAlbum(
  session: JmSession,
  albumId: string,
): Promise<{ favorite: boolean }> {
  const { data } = await jmRequest<unknown>({
    path: '/album',
    query: { id: albumId },
    cookies: session.cookies,
    origin: session.origin,
  });
  const album = normalizeAlbum(data);
  return { favorite: album?.favorite === true };
}

/** 可选写回：只有目标状态与官方当前状态不同才调用 toggle。 */
export async function jmWritebackFavorite(
  session: JmSession,
  albumId: string,
  favorite: boolean,
): Promise<{ changed: boolean }> {
  const current = await jmAuthedAlbum(session, albumId);
  if (current.favorite === favorite) return { changed: false };
  await jmRequest<unknown>({
    path: '/favorite',
    method: 'POST',
    form: [{ name: 'aid', value: albumId }],
    cookies: session.cookies,
    origin: session.origin,
  });
  return { changed: true };
}

/** 删官方收藏：只在官方确实收藏时 toggle 一次。 */
export async function jmDeleteOfficialFavorite(
  session: JmSession,
  albumId: string,
): Promise<{ removed: boolean }> {
  const current = await jmAuthedAlbum(session, albumId);
  if (!current.favorite) return { removed: false };
  await jmRequest<unknown>({
    path: '/favorite',
    method: 'POST',
    form: [{ name: 'aid', value: albumId }],
    cookies: session.cookies,
    origin: session.origin,
  });
  return { removed: true };
}

/** 在一页官方历史里找出指定漫画的所有记录 ID。 */
function historyRecordIdsForAlbum(value: unknown, albumId: string): string[] {
  const data = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  const list = Array.isArray(data.list) ? data.list : [];
  const ids: string[] = [];
  for (const raw of list) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Record<string, unknown>;
    const recordId = String(item.id ?? '');
    const aid = String(item.aid ?? item.AID ?? item.album_id ?? item.albumId ?? '');
    if (aid === albumId && /^\d{1,20}$/.test(recordId)) ids.push(recordId);
  }
  return ids;
}

export async function jmFindHistoryRecordIds(
  session: JmSession,
  albumId: string,
): Promise<string[]> {
  const ids: string[] = [];
  for (let page = 1; page <= 10; page += 1) {
    const { data } = await jmRequest<unknown>({
      path: '/watch_list',
      query: { page },
      cookies: session.cookies,
      origin: session.origin,
    });
    ids.push(...historyRecordIdsForAlbum(data, albumId));
    const raw = data && typeof data === 'object' ? (data as Record<string, unknown>) : {};
    const list = Array.isArray(raw.list) ? raw.list : [];
    if (list.length < 20) break;
  }
  return [...new Set(ids)];
}

export async function jmDeleteOfficialHistory(
  session: JmSession,
  albumId: string,
): Promise<{ removed: number }> {
  const ids = await jmFindHistoryRecordIds(session, albumId);
  let removed = 0;
  for (const id of ids) {
    try {
      await jmRequest<unknown>({
        path: '/watch_list',
        method: 'POST',
        form: [{ name: 'id', value: id }],
        cookies: session.cookies,
        origin: session.origin,
      });
      removed += 1;
    } catch {
      // 单条删除失败时继续删其余记录；最终由 removed 反映实际结果。
    }
  }
  return { removed };
}

/** 导入官方收藏：最多 10 页 / 500 条，只读，不修改官方数据。 */
export async function jmImportFavorites(
  session: JmSession,
): Promise<{ items: JmFavoriteItem[]; folders: { id: string; name: string }[] }> {
  const seen = new Set<string>();
  const items: JmFavoriteItem[] = [];
  let folders: { id: string; name: string }[] = [];
  for (let page = 1; page <= 10 && items.length < 500; page += 1) {
    const result = await jmOfficialFavorites(session, page, 'mr');
    if (page === 1) folders = result.folders;
    let added = 0;
    for (const item of result.items) {
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      items.push(item);
      added += 1;
      if (items.length >= 500) break;
    }
    if (result.items.length < 20 || added === 0) break;
  }
  return { items, folders };
}

/** 导入官方历史：最多 10 页，按漫画聚合；只读。 */
export async function jmImportHistory(
  session: JmSession,
): Promise<{ items: JmHistoryItem[] }> {
  const groups = new Map<string, JmHistoryItem>();
  for (let page = 1; page <= 10; page += 1) {
    const result = await jmOfficialHistory(session, page);
    let added = 0;
    for (const item of result.items) {
      const existing = groups.get(item.albumId);
      if (existing) {
        existing.page = Math.max(existing.page, item.page);
        existing.total = Math.max(existing.total, item.total);
        existing.updatedAt = Math.max(existing.updatedAt, item.updatedAt);
        existing.recordIds = [...new Set([...existing.recordIds, ...item.recordIds])];
      } else {
        groups.set(item.albumId, { ...item, recordIds: [...item.recordIds] });
        added += 1;
      }
      if (groups.size >= 200) break;
    }
    if (result.items.length < 20 || (added === 0 && groups.size >= 200)) break;
  }
  return {
    items: [...groups.values()].sort((a, b) => b.updatedAt - a.updatedAt),
  };
}

/* ---------------------------- 图片线路 ---------------------------- */

const imageHostHealth = new Map<string, number>();
const IMAGE_HOST_COOLDOWN_MS = 60_000;

export function jmImageHosts(chapterHost = ''): string[] {
  const hosts: string[] = [];
  const normalized = chapterHost ? normalizeJmOrigin(chapterHost) : '';
  if (normalized && isKnownJmImageHost(normalized)) hosts.push(normalized);
  for (const host of JM_IMAGE_HOSTS) {
    if (!hosts.includes(host)) hosts.push(host);
  }
  const now = Date.now();
  const healthy = hosts.filter((host) => (imageHostHealth.get(host) ?? 0) <= now);
  const cooling = hosts.filter((host) => (imageHostHealth.get(host) ?? 0) > now);
  return [...healthy, ...cooling];
}

export function noteJmImageFailure(host: string): void {
  imageHostHealth.set(host, Date.now() + IMAGE_HOST_COOLDOWN_MS);
}

export function noteJmImageSuccess(host: string): void {
  imageHostHealth.delete(host);
}

