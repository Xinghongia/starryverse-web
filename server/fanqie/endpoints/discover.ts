import { FanqieError } from '../errors.js';
import type { FanqieClient } from '../upstream/client.js';
import {
  asArray,
  asObject,
  collectBooks,
  int,
  str,
  type FanqieBookCard,
  type JsonObject,
} from './util.js';

const HOST = 'https://api5-normal-sinfonlineb.fqnovel.com';
const HOST_SEARCH = 'https://api5-normal-sinfonlinec.fqnovel.com';
const HOME_PATH = '/reading/bookapi/bookmall/tab/v';
const CATEGORY_PATH = '/reading/bookapi/new_category/front/v';
const RANK_PATH = '/reading/bookapi/bookmall/cell/change/v1/';
const HOT_SEARCH_PATH = '/reading/bookapi/search/rank_list/v:version/';
export const DRAGON_UA = 'com.dragon.read';

const HOME_TABS = [
  { type: 2, title: '推荐', tabIndex: 0 },
  { type: 1, title: '男生', tabIndex: 1 },
  { type: 0, title: '女生', tabIndex: 2 },
] as const;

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

const homeCache = new TtlCache<JsonObject>(5 * 60_000);
const categoryCache = new TtlCache<FanqieCategories>(10 * 60_000);
const catalogCache = new TtlCache<FanqieRankCatalog>(5 * 60_000);
const boardCache = new TtlCache<FanqieRankBoard>(3 * 60_000);
const hotCache = new TtlCache<FanqieHotSearch>(5 * 60_000);

export function reading724(extra: Record<string, string>): URLSearchParams {
  const params = new URLSearchParams({
    iid: '{install_id}',
    device_id: '{device_id}',
    ac: 'wifi',
    channel: 'xiaomi_1967_64',
    aid: '1967',
    app_name: 'novelapp',
    version_code: '72432',
    version_name: '7.2.4.32',
    device_platform: 'android',
    os: 'android',
    ssmix: 'a',
    device_type: '25053RT47C',
    device_brand: 'Redmi',
    language: 'zh',
    os_api: '36',
    os_version: '16',
    manifest_version_code: '72432',
    resolution: '1280*2620',
    dpi: '520',
    update_version_code: '72432',
    host_abi: 'arm64-v8a',
    dragon_device_type: 'phone',
    pv_player: '72432',
    compliance_status: '0',
    need_personal_recommend: '1',
    player_so_load: '1',
    is_android_pad_screen: '0',
    rom_version: 'miui_V816_OS3.0.9.0.WOLCNXM',
  });
  for (const [key, value] of Object.entries(extra)) params.set(key, value);
  return params;
}

function homeTab(tab: number): (typeof HOME_TABS)[number] {
  return HOME_TABS.find((entry) => entry.type === tab) ?? HOME_TABS[0]!;
}

function homeExtras(
  tabType: number,
  tabIndex: number,
  offset = 0,
): Record<string, string> {
  return {
    last_search_query_from_rec: 'false',
    ClickedContent: '',
    client_template: '0',
    last_tab_index: '0',
    screen_width_px: '1281',
    classic_tab_style: 'v3',
    tab_type: String(tabType),
    first_use_category_select: 'false',
    last_session_video_tab_type: '0',
    current_name: '',
    disable_digg_stat: 'false',
    ecom_refresh_type: '0',
    pad_column_cover: '0',
    last_tab_type: '0',
    req_rank_category_id: '0',
    video_tab_cold_start: '0',
    offset: String(offset),
    video_type_preferences_str: '[]',
    auth_aweme: 'false',
    cold_start_is_double_gd: 'false',
    page_entry_time: '0',
    cold_start_session: '1',
    tab_index: String(tabIndex),
    lore_tab_style: 'v5',
    device_level: '3',
    unlimited_short_series_change_type: '0',
    book_id: '0',
    ecom_impression_start_time: '0',
    enable_search_box_collapse: 'false',
    landing_bottom_tab_type: '0',
    bottom_tab_type: '0',
    top_tab_extra: '',
    migration_top_tab_enable: 'false',
    auth_backward: 'true',
    pad_column_detail: '0',
    after_genre_preference_popup: '0',
    client_req_type: '1',
    req_rank_algo: '101',
    unlimited_short_series_next_offset: '0',
    normal_session_cnt_in_day: '6',
    cold_start_session_cnt_in_day: '2',
    sys_mini_window: '1',
    app_mini_window: '0',
    har_status: '0',
    cold_start_session_cnt_in_life: '2',
    charging: '0',
    normal_session_cnt_in_life: '6',
    is_power_save_mode: '0',
    app_dark_mode: '0',
    screen_brightness: '36',
    battery_pct: '10',
    down_speed: '51430',
    sys_dark_mode: '0',
    font_scale: '100',
    network_type: '4',
    current_volume: '0',
  };
}

export interface FanqieHomeTab {
  type: number;
  title: string;
}

export interface FanqieHomeSection {
  id: string;
  name: string;
  alias: string;
  books: FanqieBookCard[];
}

export interface FanqieHome {
  tab: number;
  tabs: FanqieHomeTab[];
  sections: FanqieHomeSection[];
  nextOffset: number;
  sessionId: string;
}

async function homeRaw(
  client: FanqieClient,
  tab: number,
  offset = 0,
  sessionId = '',
): Promise<JsonObject> {
  const target = homeTab(tab);
  const cacheKey = `${target.type}:${offset}`;
  const cached = offset === 0 ? homeCache.get(cacheKey) : null;
  if (cached) return cached;
  const extras = homeExtras(target.type, target.tabIndex, offset);
  if (sessionId) extras.session_id = sessionId;
  const params = reading724(extras);
  const url = `${HOST}${HOME_PATH}?${params.toString()}`;
  const { data } = await client.json<JsonObject>(url, {
    headers: { 'user-agent': DRAGON_UA },
  });
  const root = asObject(data.data) ?? data;
  if (offset === 0) homeCache.set(cacheKey, root);
  return root;
}

export async function getHome(
  client: FanqieClient,
  tab: number,
  offset = 0,
  sessionId = '',
): Promise<FanqieHome> {
  const root = await homeRaw(client, tab, offset, sessionId);
  const rawTabs = asArray(root.tab_item)
    .map((entry) => asObject(entry))
    .filter((entry): entry is JsonObject => Boolean(entry));
  const tabs: FanqieHomeTab[] = rawTabs
    .map((entry) => ({
      type: int(entry.tab_type, -1),
      title: str(entry.title),
    }))
    .filter((entry) => entry.type >= 0 && entry.title);
  const target = homeTab(tab);
  const active =
    rawTabs.find((entry) => int(entry.tab_type, -1) === target.type) ??
    rawTabs.find((entry) => asArray(entry.cell_data).length > 0) ??
    null;
  const sections: FanqieHomeSection[] = [];
  const seen = new Set<string>();
  for (const cell of asArray(active?.cell_data)) {
    const cellObject = asObject(cell);
    if (!cellObject) continue;
    const books = collectBooks(cellObject);
    if (!books.length) continue;
    const name = str(cellObject.cell_name) || '推荐';
    const id = str(cellObject.cell_id_str) || str(cellObject.cell_id);
    const key = id || name;
    if (seen.has(key)) continue;
    seen.add(key);
    sections.push({
      id,
      name,
      alias: str(cellObject.cell_alias),
      books,
    });
  }
  const nextOffset = int(active?.next_offset, 0);
  return {
    tab: target.type,
    tabs,
    sections,
    nextOffset: nextOffset > offset ? nextOffset : 0,
    sessionId: str(active?.session_id) || sessionId,
  };
}

export interface FanqieCategoryTab {
  name: string;
  value: string;
}

export interface FanqieCategoryDim {
  name: string;
  value: string;
}

export interface FanqieCategoryTile {
  id: string;
  name: string;
  dim: string;
  hot: boolean;
}

export interface FanqieCategoryGroup {
  name: string;
  value: string;
  tiles: FanqieCategoryTile[];
}

export interface FanqieCategories {
  tabs: FanqieCategoryTab[];
  dims: FanqieCategoryDim[];
  groups: FanqieCategoryGroup[];
}

export async function getCategories(
  client: FanqieClient,
  tab: number,
): Promise<FanqieCategories> {
  const key = String(tab);
  const cached = categoryCache.get(key);
  if (cached) return cached;
  const params = reading724({
    category_tab: String(tab),
    need_hot: '0',
    last_chose_tab: String(tab),
    source: '0',
    distinct_style: '0',
    new_category_tab: '1',
    sub_category_tab: '0',
    req_scene: '0',
    category_tab_v2: '1',
    last_choose_tab_v2: '1',
  });
  const url = `${HOST}${CATEGORY_PATH}?${params.toString()}`;
  const { data } = await client.json<JsonObject>(url, {
    headers: { 'user-agent': DRAGON_UA },
  });
  const root = asObject(data.data) ?? data;
  const rule = asObject(root.rule) ?? {};
  const tabs: FanqieCategoryTab[] = asArray(rule.tab)
    .map((entry) => asObject(entry))
    .filter((entry): entry is JsonObject => Boolean(entry))
    .map((entry) => ({ name: str(entry.name), value: str(entry.value) }))
    .filter((entry) => entry.name && entry.value)
    .sort(
      (left, right) =>
        (Number.parseInt(left.value, 10) || 99) -
        (Number.parseInt(right.value, 10) || 99),
    );
  const dims: FanqieCategoryDim[] = asArray(rule.dim)
    .map((entry) => asObject(entry))
    .filter((entry): entry is JsonObject => Boolean(entry))
    .map((entry) => ({ name: str(entry.name), value: str(entry.value) }))
    .filter((entry) => entry.name);
  const tiles: FanqieCategoryTile[] = asArray(root.down_category)
    .map((entry) => asObject(entry))
    .filter((entry): entry is JsonObject => Boolean(entry))
    .map((entry) => ({
      id: str(entry.id),
      name: str(entry.name),
      dim: str(entry.dim),
      hot: int(entry.tag) === 1,
    }))
    .filter((entry) => entry.name);

  const groups: FanqieCategoryGroup[] = [];
  const hotTiles = tiles.filter((entry) => entry.hot);
  if (hotTiles.length) {
    groups.push({ name: '热门标签', value: 'hot', tiles: hotTiles });
  }
  for (const dim of dims) {
    if (dim.value === '0') continue;
    const grouped = tiles.filter((entry) => entry.dim === dim.value);
    if (grouped.length) {
      groups.push({ name: dim.name, value: dim.value, tiles: grouped });
    }
  }
  const result: FanqieCategories = { tabs, dims, groups };
  categoryCache.set(key, result);
  return result;
}

export interface FanqieRankTab {
  name: string;
  algo: number;
}

export interface FanqieRankCategory {
  id: number;
  name: string;
  cover: string;
}

export interface FanqieRankCatalog {
  rankId: string;
  ranks: FanqieRankTab[];
  categories: FanqieRankCategory[];
}

function findRankCard(node: unknown, depth = 0): JsonObject | null {
  if (depth > 12 || !node || typeof node !== 'object') return null;
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findRankCard(child, depth + 1);
      if (found) return found;
    }
    return null;
  }
  const object = node as JsonObject;
  if (asObject(object.rank_with_category_data)) return object;
  for (const value of Object.values(object)) {
    const found = findRankCard(value, depth + 1);
    if (found) return found;
  }
  return null;
}

export async function getRankCatalog(
  client: FanqieClient,
): Promise<FanqieRankCatalog> {
  const cached = catalogCache.get('catalog');
  if (cached) return cached;
  const root = await homeRaw(client, 2);
  const card = findRankCard(root);
  const rankData = asObject(card?.rank_with_category_data);
  if (!card || !rankData) {
    throw new FanqieError('榜单目录暂时取不到', {
      status: 502,
      code: 'rank_catalog_missing',
    });
  }
  const ranks: FanqieRankTab[] = asArray(rankData.rank_algo_list)
    .map((entry) => asObject(entry))
    .filter((entry): entry is JsonObject => Boolean(entry))
    .map((entry) => ({
      name: str(entry.rank_name),
      algo: int(entry.rank_algo, -1),
    }))
    .filter((entry) => entry.name && entry.algo >= 0);
  const categories: FanqieRankCategory[] = asArray(
    rankData.category_list ?? rankData.sub_info_list,
  )
    .map((entry) => asObject(entry))
    .filter((entry): entry is JsonObject => Boolean(entry))
    .map((entry) => ({
      id: int(entry.category_id ?? entry.info_id),
      name: str(entry.category_name ?? entry.info_name),
      cover: str(entry.pic_url),
    }))
    .filter((entry) => entry.name);
  const catalog: FanqieRankCatalog = {
    rankId: str(card.cell_id_str) || str(card.cell_id),
    ranks,
    categories,
  };
  if (!catalog.rankId || !ranks.length) {
    throw new FanqieError('榜单目录暂时取不到', {
      status: 502,
      code: 'rank_catalog_missing',
    });
  }
  catalogCache.set('catalog', catalog);
  return catalog;
}

export interface FanqieRankEntry extends FanqieBookCard {
  position: number;
}

export interface FanqieGuessFeed {
  books: FanqieBookCard[];
  hasMore: boolean;
  nextOffset: number;
}

/**
 * 官方「猜你喜欢」推荐流。
 *
 * 首页 `bookmall/tab/v` 的猜你喜欢 cell 只给 12 本，但同一个 cell 可以走
 * `bookmall/cell/change/v1/` 按 offset 一直翻，每页固定 12 本。推荐 tab 的
 * cell 不区分男生/女生，男生/女生 tab 没有独立推荐流，统一用这一条。
 */
export async function getGuessFeed(
  client: FanqieClient,
  offset = 0,
  pages = 2,
): Promise<FanqieGuessFeed> {
  const home = await getHome(client, 2);
  const section = home.sections.find((entry) =>
    entry.name.includes('猜你喜欢'),
  );
  if (!section?.id) {
    throw new FanqieError('官方推荐流暂时取不到', {
      status: 502,
      code: 'guess_feed_missing',
    });
  }

  const books: FanqieBookCard[] = [];
  const seen = new Set<string>();
  let cursor = offset;
  let hasMore = true;
  const pageCount = Math.max(1, Math.min(pages, 3));

  for (let page = 0; page < pageCount && hasMore; page += 1) {
    const board = await getRankBoard(client, {
      rankId: section.id,
      algo: 101,
      offset: cursor,
      limit: 12,
      cellGender: 2,
      listGender: 1,
      tabType: 2,
    });
    for (const entry of board.entries) {
      if (seen.has(entry.id)) continue;
      seen.add(entry.id);
      books.push(entry);
    }
    hasMore = board.hasMore;
    cursor = board.nextOffset;
    if (!board.entries.length) break;
  }

  return { books, hasMore, nextOffset: cursor };
}

export interface FanqieRankBoard {
  rankId: string;
  algo: number;
  category: number;
  entries: FanqieRankEntry[];
  hasMore: boolean;
  nextOffset: number;
}

export interface RankBoardOptions {
  rankId: string;
  algo: number;
  category?: number;
  offset?: number;
  limit?: number;
  cellGender?: number;
  listGender?: number;
  tabType?: number;
}

export async function getRankBoard(
  client: FanqieClient,
  options: RankBoardOptions,
): Promise<FanqieRankBoard> {
  const algo = options.algo;
  const category = options.category ?? 0;
  const offset = options.offset ?? 0;
  const limit = options.limit ?? 20;
  const cellGender = options.cellGender ?? 2;
  const listGender = options.listGender ?? 1;
  const tabType = options.tabType ?? 2;
  const key = `${options.rankId}:${algo}:${category}:${offset}:${limit}:${cellGender}:${listGender}:${tabType}`;
  const cached = boardCache.get(key);
  if (cached) return cached;
  const params = reading724({
    cell_gender: String(cellGender),
    main_algo_type: '101,100,108,207,109,102,200,208,188,111,205',
    genre_tab: '2',
    gender_list_type: '1',
    change_type: '1',
    rank_list_sub_tab_type_list: '1,2',
    algo_type: String(algo),
    web_page_version_code: '1',
    tab_type: String(tabType),
    list_gender: String(listGender),
    limit: String(limit),
    genre_tab_name_list: '小说,出版,短剧,漫剧,听书,短篇',
    support_gender_list: 'true',
    cell_id: options.rankId,
    rank_sub_info_type: '0',
    book_type: '0',
    genre_tab_list: '2,3,4,5,6,7',
    rank_sub_info_id: String(category),
    offset: String(offset),
    web_page_key: 'common-rank-list-v1',
    main_algo_name:
      '推荐榜,完本榜,新书榜,书友榜,追更榜,黑马榜,巅峰榜,书荒榜,礼物榜,阅读榜,作者榜',
    list_type: 'daily',
    rank_list_style_type: '1',
    client_req_type: '1',
  });
  const url = `${HOST}${RANK_PATH}?${params.toString()}`;
  const { data } = await client.json<JsonObject>(url, {
    headers: { 'user-agent': DRAGON_UA },
  });
  const root = asObject(data.data) ?? data;
  const cellView = asObject(root.cell_view);
  const entries: FanqieRankEntry[] = [];
  const seen = new Set<string>();
  for (const cell of asArray(cellView?.cell_data)) {
    for (const book of collectBooks(cell)) {
      if (seen.has(book.id)) continue;
      seen.add(book.id);
      entries.push({ ...book, position: offset + entries.length + 1 });
    }
  }
  const board: FanqieRankBoard = {
    rankId: options.rankId,
    algo,
    category,
    entries,
    hasMore: root.has_more === true,
    nextOffset: int(root.next_offset),
  };
  boardCache.set(key, board);
  return board;
}

export interface FanqieHotTag {
  title: string;
  meta: string;
  note: string;
  label: string;
}

export interface FanqieHotSearch {
  title: string;
  tags: FanqieHotTag[];
}

export async function getHotSearch(
  client: FanqieClient,
): Promise<FanqieHotSearch> {
  const cached = hotCache.get('hot');
  if (cached) return cached;
  const params = reading724({ show_type: '472' });
  const url = `${HOST_SEARCH}${HOT_SEARCH_PATH}?${params.toString()}`;
  const { data } = await client.json<JsonObject>(url, {
    headers: { 'user-agent': DRAGON_UA },
  });
  const cells = asArray(data.data)
    .map((entry) => asObject(entry))
    .filter((entry): entry is JsonObject => Boolean(entry));
  const tags: FanqieHotTag[] = [];
  const seen = new Set<string>();
  for (const cell of cells) {
    for (const entry of asArray(cell.search_tag_data)) {
      const tag = asObject(entry);
      if (!tag) continue;
      const title = str(tag.tag_title);
      if (!title || seen.has(title)) continue;
      seen.add(title);
      const display = asObject(asArray(tag.display_tag)[0]);
      tags.push({
        title,
        meta: str(tag.tag_attached),
        note: str(tag.recommend_info),
        label: str(display?.text),
      });
    }
  }
  const result: FanqieHotSearch = {
    title: str(cells[0]?.cell_name) || '番茄热搜榜',
    tags,
  };
  hotCache.set('hot', result);
  return result;
}
