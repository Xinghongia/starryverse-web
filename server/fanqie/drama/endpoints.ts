/**
 * 短剧/漫剧数据接口。
 *
 * 两者共用同一套 series 数据：短剧 content_type=1，漫剧 content_type=1004；
 * 推荐流 tab_type 8/24，详情和剧集完全同构。上游没有独立的短剧分类 API，
 * 所以分类页用推荐流分页，搜索用 search tab_type=11（短剧页签里混着漫剧）。
 */

import { FanqieError } from '../errors.js';
import { reading724, DRAGON_UA } from '../endpoints/discover.js';
import { searchTabRaw } from '../endpoints/novel.js';
import {
  asArray,
  asObject,
  int,
  str,
  type JsonObject,
} from '../endpoints/util.js';
import { generateSignHeaders } from '../sign/headers.js';
import type { FanqieClient } from '../upstream/client.js';
import { fanqieFetch } from '../upstream/http.js';
import { getPlaybackIdentity } from './identity.js';

const HOST = 'https://api5-normal-sinfonlineb.fqnovel.com';
const CELL_PATH = '/reading/bookapi/bookmall/cell/change/v';
const PLAN_PATH = '/reading/bookapi/plan/v';
const DETAIL_PATH = '/novel/player/video_detail/v1/';
/**
 * 官方短剧推荐流的通用 cell。频道表接口用小说设备会回书城 tab；
 * 用短剧的 phoenix 身份（aid=8662 + bottom_tab_type=7）才会回这条「猜你喜欢」。
 * 发现失败时继续用它兜底。
 */
const SEED_CELL_ID = '7294257141911650341';
const CELL_CACHE_TTL = 6 * 60 * 60_000;
const CELL_FAIL_TTL = 10 * 60_000;
const PHOENIX_UA =
  'com.phoenix.read/71332 (Linux; U; Android 16; zh_CN; 25053RT47C; Build/BP2A.250605.031.A3; Cronet/TTNetVersion:04657795 2026-01-23 QuicVersion:c67e9834 2025-09-08)';

export type DramaKind = 'video' | 'manju';

export interface DramaCard {
  seriesId: string;
  kind: DramaKind;
  title: string;
  cover: string;
  intro: string;
  episodeCount: number;
  episodeLabel: string;
  playCount: number;
  followerCount: number;
  score: string;
  hotScore: number;
  categories: string[];
  firstVid: string;
  vertical: boolean | null;
  duration: number;
  status: number;
  color: string;
  relatedAlbumId: string;
  badge: string;
  badgeColors: string[];
}

export interface DramaCastMember {
  id: string;
  actor: string;
  role: string;
  avatar: string;
  intro: string;
}

export interface DramaEpisode {
  vid: string;
  title: string;
  index: number;
  duration: number;
  cover: string;
  vertical: boolean | null;
  disabled: boolean;
  newlyUpdate: boolean;
  preview: boolean;
}

export interface DramaRelatedBook {
  id: string;
  title: string;
  cover: string;
  status: string;
  wordCount: number;
}

export interface DramaDetail extends DramaCard {
  cast: DramaCastMember[];
  episodes: DramaEpisode[];
  originalBook: DramaRelatedBook | null;
  commentCount: number;
}

export interface DramaFeedPage {
  kind: DramaKind;
  items: DramaCard[];
  hasMore: boolean;
  nextOffset: number;
  sessionId: string;
}

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

class TtlCache<T> {
  private readonly entries = new Map<string, CacheEntry<T>>();
  private readonly ttlMs: number;

  constructor(ttlMs: number) {
    this.ttlMs = ttlMs;
  }

  get(key: string): T | null {
    const entry = this.entries.get(key);
    if (!entry) return null;
    if (entry.expiresAt <= Date.now()) {
      this.entries.delete(key);
      return null;
    }
    return entry.value;
  }

  set(key: string, value: T): void {
    this.entries.set(key, { value, expiresAt: Date.now() + this.ttlMs });
  }
}

const feedCache = new TtlCache<DramaFeedPage>(90_000);
const detailCache = new TtlCache<DramaDetail>(5 * 60_000);
const relatedCache = new TtlCache<DramaCard[]>(10 * 60_000);

let cellCache: { id: string; expiresAt: number } | null = null;

/**
 * 从官方短剧频道表里找「猜你喜欢」cell。
 * 这一步只负责发现 id；真正出卡仍然是第二段 cell/change。
 */
export async function getDramaCellId(): Promise<string> {
  const override = process.env.FANQIE_DRAMA_CELL_ID?.trim();
  if (override && /^\d{1,32}$/.test(override)) return override;
  if (cellCache && cellCache.expiresAt > Date.now()) return cellCache.id;

  let found = '';
  try {
    const identity = await getPlaybackIdentity();
    const params = reading724({
      aid: '8662',
      app_name: 'novelread',
      version_code: '74532',
      version_name: '7.4.5.32',
      manifest_version_code: '74532',
      update_version_code: '74532',
      channel: 'vivo_8662_64',
      device_type: 'PGT-AN10',
      os_version: '12',
      device_platform: 'android',
      os: 'android',
      bottom_tab_type: '7',
      client_req_type: '3',
      tab_type: '16',
      last_tab_type: '-1',
      client_template: '0',
      classic_tab_style: 'v3',
      lore_tab_style: 'v5',
      app_mode: '0',
      last_tab_index: '0',
      iid: '{install_id}',
      device_id: '{device_id}',
    });
    const query = params
      .toString()
      .replaceAll('{device_id}', identity.deviceId)
      .replaceAll('{install_id}', identity.installId)
      .replaceAll('{cdid}', identity.cdid);
    const signed = generateSignHeaders(query);
    const headers: Record<string, string> = { 'user-agent': PHOENIX_UA };
    for (const [name, value] of signed.headers) headers[name] = value;
    const url = `${HOST}/reading/bookapi/bookmall/tab/v?${query}`;
    const response = await fanqieFetch(url, {
      headers,
      timeoutMs: 12_000,
      maxBytes: 8 * 1024 * 1024,
    });
    const payload = JSON.parse(response.body.toString('utf8')) as JsonObject;
    const root = asObject(payload.data) ?? payload;
    const tabs = asArray(root.tab_item)
      .map((entry) => asObject(entry))
      .filter((entry): entry is JsonObject => Boolean(entry));
    const candidates: string[] = [];
    for (const tab of tabs) {
      for (const raw of asArray(tab.cell_data)) {
        const cell = asObject(raw);
        if (!cell) continue;
        const id = str(cell.cell_id_str) || str(cell.cell_id);
        if (!id || !/^\d{1,32}$/.test(id)) continue;
        if (
          str(cell.cell_name).includes('猜你喜欢') ||
          int(cell.show_type) === 407
        ) {
          found = id;
          break;
        }
        candidates.push(id);
      }
      if (found) break;
    }
    if (!found) found = candidates[0] ?? '';
  } catch (error) {
    console.warn(
      `drama cell discovery failed: ${error instanceof Error ? error.message : String(error)}`,
    );
  }

  if (found) {
    console.info(`drama cell discovered: ${found}`);
    cellCache = { id: found, expiresAt: Date.now() + CELL_CACHE_TTL };
    return found;
  }
  cellCache = { id: SEED_CELL_ID, expiresAt: Date.now() + CELL_FAIL_TTL };
  return SEED_CELL_ID;
}

function parseCategories(value: unknown): string[] {
  const text = str(value);
  if (!text) return [];
  const names: string[] = [];
  const seen = new Set<string>();
  const add = (name: string): void => {
    const trimmed = name.trim();
    if (!trimmed || seen.has(trimmed)) return;
    seen.add(trimmed);
    names.push(trimmed);
  };
  try {
    const parsed = JSON.parse(text) as unknown;
    if (Array.isArray(parsed)) {
      for (const entry of parsed) {
        const object = asObject(entry);
        const name = str(object?.name) || str(object?.category_name);
        if (name) add(name);
      }
    }
  } catch {
    for (const part of text.split(/[,，、]/)) add(part);
  }
  if (!names.length) {
    for (const part of text.split(/[,，、]/)) add(part);
  }
  return names.slice(0, 8);
}

function kindOf(contentType: number): DramaKind {
  return contentType === 1004 ? 'manju' : 'video';
}

/** 上游部分 series_cover 是 HEIC，Chrome 解不了。 */
function isHeicUrl(value: string): boolean {
  return /\.heic(?:$|[?#])/i.test(value);
}

/**
 * 上游 HEIC 图片可以通过无签名的 CDN 换成同图 JPEG：
 *   https://p6-novel-sign.byteimg.com/novel-pic/<hash>~tplv-resize:200:0.heic?...
 * → https://p3-novel.byteimg.com/novel-pic/<hash>~tplv-shrink:200:0.image
 * 详情封面和演员头像都走这里，避免 Chrome 显示不了。
 */
function jpegFromHeic(value: string, width: number): string {
  if (!value) return value;
  const match = /^https?:\/\/[^/]+\/(.+?)~tplv-[^?]+\.heic(?:\?.*)?$/i.exec(
    value,
  );
  if (!match) return value;
  return `https://p3-novel.byteimg.com/${match[1]}~tplv-shrink:${width}:0.image`;
}

/**
 * 短剧评分不在顶层 score 字段里，而是藏在 secondary_infos 的
 * data_type=4 条目（content 形如「9.7分」）。推荐流通常不带这条，
 * 详情会带，所以卡片可能没有评分，详情页能显示。
 */
function scoreOf(video: JsonObject): string {
  const infos = asArray(video.secondary_infos)
    .map((entry) => asObject(entry))
    .filter((entry): entry is JsonObject => Boolean(entry));
  for (const info of infos) {
    if (int(info.data_type) !== 4) continue;
    const match = /(\d+(?:\.\d+)?)\s*分/.exec(str(info.content));
    if (match) return match[1]!;
  }
  return str(video.score);
}

function normalizeDramaCard(raw: unknown): DramaCard | null {
  const item = asObject(raw);
  if (!item) return null;
  const detail = asObject(item.video_detail) ?? item;
  const seriesId =
    str(detail.series_id_str) ||
    str(item.series_id_str) ||
    str(item.series_id) ||
    str(item.book_id);
  const title =
    str(detail.series_title) ||
    str(item.series_title) ||
    str(item.title) ||
    str(asObject(asObject(item.search_high_light)?.title)?.text);
  if (!seriesId || !title) return null;
  const contentType = int(detail.content_type) || int(item.content_type);
  const videos = asArray(detail.video_list ?? item.video_list)
    .map((entry) => asObject(entry))
    .filter((entry): entry is JsonObject => Boolean(entry));
  const first = videos[0] ?? item;
  const categorySchema = detail.category_schema ?? item.category_schema;
  const tagInfo = asObject(item.tag_info) ?? asObject(detail.tag_info);
  const tagColors = asArray(tagInfo?.bg_color).map((entry) => str(entry));
  const rawCover =
    str(detail.series_cover) ||
    str(item.series_cover) ||
    str(item.cover);
  const cover = jpegFromHeic(rawCover, 640);
  return {
    seriesId,
    kind: kindOf(contentType),
    title,
    // 优先用同一张海报的 JPEG 版本；万一上游模板变了再退回剧集封面。
    cover: isHeicUrl(cover)
      ? str(first.episode_cover) || str(first.cover) || cover
      : cover,
    intro: str(detail.series_intro) || str(item.series_intro),
    episodeCount: int(detail.episode_cnt) || int(item.episode_cnt),
    episodeLabel:
      str(detail.episode_right_text) ||
      str(item.sub_title) ||
      (int(detail.episode_cnt) ? `共${int(detail.episode_cnt)}集` : ''),
    playCount:
      int(detail.series_play_cnt) ||
      int(item.play_cnt) ||
      int(item.series_play_cnt),
    followerCount: int(detail.followed_cnt) || int(item.followed_cnt),
    score: scoreOf(detail) || scoreOf(item),
    hotScore: int(detail.hot_score) || int(item.hot_score),
    categories: parseCategories(categorySchema),
    firstVid:
      str(first.vid) ||
      str(item.first_vid) ||
      str(item.vid),
    vertical:
      typeof first.vertical === 'boolean'
        ? first.vertical
        : typeof item.vertical === 'boolean'
          ? item.vertical
          : null,
    duration: int(first.duration) || int(item.duration),
    status: int(detail.series_status, -1),
    color: str(detail.series_color_hex) || str(item.color_dominate),
    relatedAlbumId: str(detail.related_album_id),
    badge: str(tagInfo?.text),
    badgeColors: tagColors.filter(Boolean).slice(0, 2),
  };
}

function feedParams(
  kind: DramaKind,
  offset: number,
  sessionId: string,
  cellId: string,
): URLSearchParams {
  const params = reading724({
    cell_id: cellId,
    tab_type: kind === 'manju' ? '24' : '8',
    tab_index: '0',
    last_tab_index: '0',
    offset: String(offset),
    client_template: '2',
    client_req_type: '2',
    unlimited_selector_change_type: offset === 0 ? '2' : '1',
    bottom_tab_type: '0',
    classic_tab_style: 'v3',
    lore_tab_style: 'v5',
    device_level: '3',
    req_rank_algo: '101',
    screen_width_px: '1281',
  });
  if (sessionId) params.set('session_id', sessionId);
  return params;
}

async function fetchFeedPage(
  client: FanqieClient,
  kind: DramaKind,
  offset: number,
  sessionId: string,
  cellId: string,
): Promise<DramaFeedPage> {
  const params = feedParams(kind, offset, sessionId, cellId);
  const { data } = await client.json<JsonObject>(
    `${HOST}${CELL_PATH}?${params.toString()}`,
    { headers: { 'user-agent': DRAGON_UA } },
  );
  const root = asObject(data.data) ?? data;
  const cellView = asObject(root.cell_view) ?? root;
  const cells = asArray(cellView.cell_data ?? root.cell_data)
    .map((entry) => asObject(entry))
    .filter((entry): entry is JsonObject => Boolean(entry));
  const items: DramaCard[] = [];
  const seen = new Set<string>();
  for (const cell of cells) {
    for (const raw of asArray(cell.video_data)) {
      const card = normalizeDramaCard(raw);
      if (!card || seen.has(card.seriesId)) continue;
      seen.add(card.seriesId);
      items.push(card);
    }
  }
  const nextOffset = int(root.next_offset, offset);
  return {
    kind,
    items,
    hasMore: items.length > 0 && nextOffset > offset,
    nextOffset: nextOffset > offset ? nextOffset : 0,
    sessionId: str(root.session_id) || sessionId,
  };
}

export async function getDramaFeed(
  client: FanqieClient,
  kind: DramaKind,
  offset = 0,
  sessionId = '',
): Promise<DramaFeedPage> {
  const key = `${kind}:${offset}:${sessionId}`;
  const cached = feedCache.get(key);
  if (cached) return cached;
  const cellId = await getDramaCellId();
  let page = await fetchFeedPage(client, kind, offset, sessionId, cellId);
  if (!page.items.length && sessionId) {
    page = await fetchFeedPage(client, kind, offset, '', cellId);
  }
  if (!page.items.length && cellId !== SEED_CELL_ID) {
    // 发现到的 cell 可能已经失效，回退到兜底 cell 再试一次。
    cellCache = null;
    page = await fetchFeedPage(client, kind, offset, '', SEED_CELL_ID);
  }
  if (page.items.length) feedCache.set(key, page);
  return page;
}

export interface DramaPoolCategory {
  name: string;
  count: number;
}

export interface DramaPool {
  kind: DramaKind;
  items: DramaCard[];
  categories: DramaPoolCategory[];
  total: number;
}

const poolCache = new TtlCache<DramaPool>(5 * 60_000);

/**
 * 分类/排行榜用的剧集池。
 *
 * 上游推荐流每页只有 5 部，单页不够筛选和排行；这里按 offset 并发拉多页
 * （实测无 session 也能翻页），合并去重后交给前端做标签筛选和排序。
 * 并发请求共用 5 分钟缓存，翻排行榜不会每次都重新打上游。
 */
export async function getDramaPool(
  client: FanqieClient,
  kind: DramaKind,
  pages = 12,
): Promise<DramaPool> {
  const pageCount = Math.max(1, Math.min(24, pages));
  const key = `${kind}:${pageCount}`;
  const cached = poolCache.get(key);
  if (cached) return cached;

  const offsets = Array.from({ length: pageCount }, (_, index) => index * 5);
  // 分批并发，别一次把 24 个上游请求全甩出去。
  const results: Array<Awaited<ReturnType<typeof getDramaFeed>> | null> = [];
  for (let index = 0; index < offsets.length; index += 6) {
    const batch = await Promise.all(
      offsets
        .slice(index, index + 6)
        .map((offset) =>
          getDramaFeed(client, kind, offset, '').catch(() => null),
        ),
    );
    results.push(...batch);
  }
  const items: DramaCard[] = [];
  const seen = new Set<string>();
  const categoryCount = new Map<string, number>();
  for (const page of results) {
    if (!page) continue;
    for (const item of page.items) {
      if (seen.has(item.seriesId)) continue;
      seen.add(item.seriesId);
      items.push(item);
      for (const category of item.categories) {
        categoryCount.set(category, (categoryCount.get(category) ?? 0) + 1);
      }
    }
  }
  const pool: DramaPool = {
    kind,
    items,
    categories: [...categoryCount.entries()]
      .map(([name, count]) => ({ name, count }))
      .sort((left, right) => right.count - left.count || left.name.localeCompare(right.name)),
    total: items.length,
  };
  if (items.length) poolCache.set(key, pool);
  return pool;
}

export interface DramaPage {
  kind: DramaKind;
  page: number;
  size: number;
  items: DramaCard[];
  categories: DramaPoolCategory[];
  hasMore: boolean;
}

const pageCache = new TtlCache<DramaPage>(3 * 60_000);

/**
 * 分类页用的「一页剧集」。
 *
 * 上游每页只有 5 部；这里按请求的 offset 并发拉 6 个上游页（30 部），
 * 去重后截取请求的一页。offset 不是 5 的倍数时，从最近的 5 倍数开始
 * 多拿几条再跳过前面的部分。这样分类页可以一直往后翻，不再受 120 部限制。
 */
export async function getDramaPage(
  client: FanqieClient,
  kind: DramaKind,
  page: number,
  size: number,
): Promise<DramaPage> {
  const pageNumber = Math.max(1, Math.trunc(page) || 1);
  const pageSize = Math.max(1, Math.min(30, Math.trunc(size) || 30));
  const offset = (pageNumber - 1) * pageSize;
  const base = Math.floor(offset / 5) * 5;
  const skip = offset - base;
  const key = `${kind}:${pageNumber}:${pageSize}`;
  const cached = pageCache.get(key);
  if (cached) return cached;

  const collected: DramaCard[] = [];
  const seen = new Set<string>();
  let cursor = base;
  let upstreamMore = true;
  // 最多补 4 批（120 部），避免上游一直回重复剧时死循环。
  for (let batch = 0; batch < 4; batch += 1) {
    if (collected.length >= skip + pageSize || !upstreamMore) break;
    const offsets = Array.from(
      { length: 6 },
      (_, index) => cursor + index * 5,
    );
    const pages = await Promise.all(
      offsets.map((nextOffset) =>
        getDramaFeed(client, kind, nextOffset, '').catch(() => null),
      ),
    );
    for (const result of pages) {
      if (!result) continue;
      for (const item of result.items) {
        if (seen.has(item.seriesId)) continue;
        seen.add(item.seriesId);
        collected.push(item);
      }
    }
    upstreamMore = pages.some((result) => result?.hasMore === true);
    cursor += offsets.length * 5;
  }

  const items = collected.slice(skip, skip + pageSize);
  const categoryCount = new Map<string, number>();
  for (const item of items) {
    for (const category of item.categories) {
      categoryCount.set(category, (categoryCount.get(category) ?? 0) + 1);
    }
  }
  const result: DramaPage = {
    kind,
    page: pageNumber,
    size: pageSize,
    items,
    categories: [...categoryCount.entries()]
      .map(([name, count]) => ({ name, count }))
      .sort((left, right) => right.count - left.count || left.name.localeCompare(right.name)),
    hasMore:
      items.length === pageSize &&
      (upstreamMore || collected.length > skip + pageSize),
  };
  if (items.length) pageCache.set(key, result);
  return result;
}

function detailQuery(): URLSearchParams {
  return new URLSearchParams({
    iid: '{install_id}',
    device_id: '{device_id}',
    ac: 'wifi',
    channel: 'update_64',
    aid: '8662',
    app_name: 'novelread',
    version_code: '71332',
    version_name: '7.1.3.32',
    device_platform: 'android',
    os: 'android',
    ssmix: 'a',
    device_type: '25053RT47C',
    device_brand: 'Redmi',
    language: 'zh',
    os_api: '36',
    os_version: '16',
    manifest_version_code: '71332',
    resolution: '1280*2772',
    dpi: '520',
    update_version_code: '71332',
    host_abi: 'arm64-v8a',
    dragon_device_type: 'phone',
    pv_player: '71332',
    compliance_status: '0',
    need_personal_recommend: '1',
    player_so_load: '1',
    is_android_pad_screen: '0',
  });
}

function pickSeriesVideo(data: JsonObject, seriesId: string): JsonObject | null {
  const direct = asObject(data.video_data);
  if (direct) return asObject(direct.video_data) ?? direct;
  const candidates: JsonObject[] = [];
  for (const value of Object.values(data)) {
    const record = asObject(value);
    if (!record) continue;
    const video = asObject(record.video_data) ?? record;
    const id = str(video.series_id_str) || str(video.series_id);
    if (id === seriesId) return video;
    if (id) candidates.push(video);
  }
  return candidates.length === 1 ? candidates[0]! : null;
}

function normalizeEpisodes(video: JsonObject): DramaEpisode[] {
  const list = asArray(video.video_list)
    .map((entry) => asObject(entry))
    .filter((entry): entry is JsonObject => Boolean(entry));
  return list
    .map((entry, index) => {
      const rawIndex = int(entry.vid_index, index + 1) - 1;
      return {
        vid: str(entry.vid),
        title: str(entry.title) || `第${index + 1}集`,
        index: rawIndex >= 0 ? rawIndex : index,
        duration: int(entry.duration),
        cover: str(entry.episode_cover) || str(entry.cover),
        vertical:
          typeof entry.vertical === 'boolean' ? entry.vertical : null,
        disabled: entry.disable_play === true,
        newlyUpdate: entry.is_newly_update === true,
        preview: entry.is_preview_material === true,
      };
    })
    .filter((entry) => entry.vid);
}

function normalizeCast(video: JsonObject): DramaCastMember[] {
  return asArray(video.celebrities)
    .map((entry) => asObject(entry))
    .filter((entry): entry is JsonObject => Boolean(entry))
    .map((entry) => ({
      id: str(entry.celebrity_id),
      actor: str(entry.nickname),
      role: str(entry.role_name),
      // 演员头像上游是 HEIC；同样换成无签名 CDN 的 JPEG。
      avatar: jpegFromHeic(str(entry.avatar), 200),
      intro: str(entry.intro),
    }))
    .filter((entry) => entry.actor || entry.role);
}

function normalizeOriginalBook(video: JsonObject): DramaRelatedBook | null {
  const relate =
    asObject(video.video_relate_book) ??
    asObject(asObject(video.video_data)?.video_relate_book);
  const info = asObject(relate?.book_info);
  if (!info) return null;
  const id = str(info.book_id);
  const title = str(info.book_name);
  if (!id || !title) return null;
  return {
    id,
    title,
    cover: str(info.thumb_url),
    status: str(info.creation_status),
    wordCount: int(info.word_number),
  };
}

export async function getDramaDetail(
  client: FanqieClient,
  seriesId: string,
): Promise<DramaDetail> {
  const cached = detailCache.get(seriesId);
  if (cached) return cached;
  const body = JSON.stringify({
    series_id: seriesId,
    biz_param: {
      device_level: 3,
      need_all_video_definition: true,
      need_mp4_align: false,
      source: 5,
      use_os_player: false,
      video_id_type: 1,
    },
  });
  const { data } = await client.json<JsonObject>(
    `${HOST}${DETAIL_PATH}?${detailQuery().toString()}`,
    {
      method: 'POST',
      body: Buffer.from(body),
      headers: {
        'user-agent': PHOENIX_UA,
        accept: 'application/json; charset=utf-8,application/x-protobuf',
        'content-type': 'application/json',
        'x-xs-from-web': '0',
        'sdk-version': '2',
      },
    },
  );
  const root = asObject(data.data) ?? data;
  const video = pickSeriesVideo(root, seriesId);
  if (!video) {
    throw new FanqieError('短剧详情暂时取不到', {
      status: 502,
      code: 'drama_detail_missing',
    });
  }
  const card = normalizeDramaCard(video);
  if (!card) {
    throw new FanqieError('短剧详情暂时取不到', {
      status: 502,
      code: 'drama_detail_missing',
    });
  }
  const episodes = normalizeEpisodes(video);
  const detail: DramaDetail = {
    ...card,
    seriesId,
    // 详情封面偶尔是 HEIC；Chrome 显示不了，用第一集封面兜底。
    cover:
      isHeicUrl(card.cover) && episodes[0]?.cover
        ? episodes[0].cover
        : card.cover,
    episodes,
    episodeCount: card.episodeCount || episodes.length,
    firstVid: card.firstVid || episodes[0]?.vid || '',
    cast: normalizeCast(video),
    originalBook: normalizeOriginalBook(video),
    commentCount: int(video.comment_cnt),
  };
  detailCache.set(seriesId, detail);
  return detail;
}

export async function getDramaRelated(
  client: FanqieClient,
  seriesId: string,
): Promise<DramaCard[]> {
  const cached = relatedCache.get(seriesId);
  if (cached) return cached;
  const params = reading724({
    scene: '10',
    from: 'series_short_play_info',
    book_id: seriesId,
    filter_ids: seriesId,
  });
  const { data } = await client.json<JsonObject>(
    `${HOST}${PLAN_PATH}?${params.toString()}`,
    { headers: { 'user-agent': DRAGON_UA } },
  );
  const payload = data.data ?? data;
  let first: JsonObject | null = null;
  if (Array.isArray(payload)) {
    first = asObject(payload[0]);
  } else {
    const object = asObject(payload);
    if (object) {
      first = Array.isArray(object.video_data)
        ? object
        : asObject(object.data) ?? asObject(object.video_data);
    }
  }
  const items: DramaCard[] = [];
  const seen = new Set<string>();
  for (const raw of asArray(first?.video_data)) {
    const card = normalizeDramaCard(raw);
    if (!card || card.seriesId === seriesId || seen.has(card.seriesId)) continue;
    seen.add(card.seriesId);
    items.push(card);
  }
  relatedCache.set(seriesId, items);
  return items;
}

export interface DramaSearchResult {
  query: string;
  items: DramaCard[];
  hasMore: boolean;
  nextOffset: number | null;
}

export async function searchDramas(
  client: FanqieClient,
  query: string,
  offset = 0,
  count = 10,
): Promise<DramaSearchResult> {
  const root = await searchTabRaw(client, query, offset, count, 11);
  const tabs = asArray(root.search_tabs)
    .map((entry) => asObject(entry))
    .filter((entry): entry is JsonObject => Boolean(entry));
  const tab =
    tabs.find((entry) => int(entry.tab_type, -1) === 11) ??
    tabs.find((entry) => str(entry.title) === '短剧');
  if (!tab) {
    return { query, items: [], hasMore: false, nextOffset: null };
  }
  const items: DramaCard[] = [];
  const seen = new Set<string>();
  for (const raw of asArray(tab.data)) {
    const cell = asObject(raw);
    if (!cell) continue;
    const videos = asArray(cell.video_data);
    const sources = videos.length ? videos : [cell];
    for (const entry of sources) {
      const card = normalizeDramaCard(entry);
      if (!card || seen.has(card.seriesId)) continue;
      seen.add(card.seriesId);
      items.push(card);
    }
  }
  const nextRaw = tab.next_offset;
  const nextOffset =
    typeof nextRaw === 'number'
      ? nextRaw
      : typeof nextRaw === 'string' && nextRaw.trim()
        ? Number.parseInt(nextRaw, 10)
        : null;
  return {
    query,
    items,
    hasMore: tab.has_more === true || Boolean(nextOffset),
    nextOffset: Number.isFinite(nextOffset) ? nextOffset : null,
  };
}
