import { TtlCache } from '../cache/ttl.js';
import {
  upstreamFetch,
  type OutboundChannel,
  type UpstreamRequestInit,
} from '../net/outbound.js';
import {
  GALGAME_BASE,
  GALGAME_TIMEOUT_MS,
  GALGAME_TTL,
  GALGAME_UA,
} from './config.js';

const MAX_JSON_BYTES = 4 * 1024 * 1024;
const MAX_LIST_LIMIT = 100;

export class GalgameError extends Error {
  readonly status: number;
  readonly code: string;
  readonly retryAfter: number | undefined;

  constructor(
    message: string,
    status = 502,
    code = 'galgame_unavailable',
    retryAfter?: number,
  ) {
    super(message);
    this.name = 'GalgameError';
    this.status = status;
    this.code = code;
    this.retryAfter = retryAfter;
  }
}

type Fetcher = (
  input: string | URL,
  init?: UpstreamRequestInit,
  channel?: OutboundChannel,
) => Promise<Response>;

let fetcher: Fetcher = upstreamFetch;
const cache = new TtlCache<unknown>(300);
const downloadCache = new TtlCache<unknown>(100);

/** 测试用：替换上游请求并清空缓存。 */
export function setGalgameFetcherForTests(next: Fetcher | null): void {
  fetcher = next ?? upstreamFetch;
  cache.clear();
  downloadCache.clear();
}

export function resetGalgameCacheForTests(): void {
  cache.clear();
  downloadCache.clear();
}

// ---------- 上游枚举 ----------

const WORK_SORTS = new Set([
  'resource_updated_desc',
  'resource_updated_asc',
  'created_desc',
  'created_asc',
  'view_desc',
  'view_asc',
  'view_1d_desc',
  'view_1d_asc',
  'view_7d_desc',
  'view_7d_asc',
  'view_30d_desc',
  'view_30d_asc',
  'release_date_desc',
  'release_date_asc',
  'rating_desc',
  'rating_asc',
]);

const RESOURCE_TYPES = new Set([
  'game',
  'patch',
  'collection',
  'crack_fix',
  'mod',
  'tool',
  'walkthrough',
  'ost',
  'voice',
  'cg',
  'wallpaper',
  'artbook',
  'video',
  'other',
]);

const PLATFORMS = new Set([
  'win',
  'and',
  'ios',
  'mac',
  'lin',
  'web',
  'mob',
  'swi',
  'sw2',
  'n3d',
  'nds',
  'wii',
  'wiu',
  'gba',
  'gbc',
  'nes',
  'sfc',
  'ps1',
  'ps2',
  'ps3',
  'ps4',
  'ps5',
  'psp',
  'psv',
  'xb1',
  'xb3',
  'xbo',
  'xxs',
  'sat',
  'smd',
  'scd',
  'drc',
  'pce',
  'pcf',
  'tdo',
  'p88',
  'p98',
  'x1s',
  'x68',
  'fm7',
  'fm8',
  'fmt',
  'msx',
  'dos',
  'dvd',
  'bdp',
  'vnd',
  'oth',
]);

const LANGUAGES = new Set(['zh-cn', 'zh-tw', 'ja-jp', 'en-us', 'other']);

const RUNTIMES = new Set([
  'native-win',
  'native-and',
  'tyranor-next',
  'yukihub',
  'native-ios',
  'winlator',
  'gamehub',
  'kirikiroid2',
  'krkrsdl2',
  'onscripter',
  'joiplay',
  'easyrpg',
  'renpy-android',
  'tyranor',
  'emulator',
  'other',
]);

const PROVIDERS = new Set([
  'baidu',
  'aliyun',
  'quark',
  'pan123',
  'tianyiyun',
  'caiyun',
  'xunlei',
  'uc',
  'lanzou',
  'other',
]);

const GAME_TYPES = new Set(['ba_saku', 'plot', 'moe', 'daily', 'uncategorized']);

const RESOURCE_STATES = new Set(['valid', 'expired']);
const RESOURCE_SORTS = new Set(['created_desc', 'created_asc', 'download_desc']);
const SEARCH_SORTS = new Set([
  'relevance_desc',
  'popularity_desc',
  'released_desc',
  'released_asc',
  'updated_desc',
]);

// ---------- 参数解析 ----------

function clampInt(
  value: string | null,
  fallback: number,
  min: number,
  max: number,
): number {
  const parsed = Number.parseInt(value ?? '', 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

function oneOf(
  value: string | null,
  allowed: Set<string>,
  fallback?: string,
): string | undefined {
  const raw = value?.trim();
  if (!raw || !allowed.has(raw)) return fallback;
  return raw;
}

function multi(value: string | null, allowed: Set<string>, max = 20): string[] {
  if (!value) return [];
  const seen = new Set<string>();
  for (const part of value.split(',')) {
    const token = part.trim();
    if (token && allowed.has(token)) seen.add(token);
    if (seen.size >= max) break;
  }
  return [...seen];
}

function yearMonth(value: string | null): string | undefined {
  const raw = value?.trim();
  if (!raw) return undefined;
  return /^[0-9]{4}(-(0[1-9]|1[0-2]))?$/.test(raw) ? raw : undefined;
}

function decimalId(value: string | null): string | undefined {
  const raw = value?.trim();
  if (!raw) return undefined;
  return /^[1-9][0-9]{0,18}$/.test(raw) ? raw : undefined;
}

function tagIds(value: string | null): string[] {
  if (!value) return [];
  const seen = new Set<string>();
  for (const part of value.split(',')) {
    const token = part.trim();
    if (/^[0-9]{1,20}$/.test(token)) seen.add(token);
    if (seen.size >= 10) break;
  }
  return [...seen];
}

function booleanFlag(value: string | null): boolean {
  return value === '1' || value === 'true';
}

export interface WorkListQuery {
  page: number;
  limit: number;
  sort: string;
  resourceType?: string;
  resourcePlatforms: string[];
  resourceLanguages: string[];
  resourceRuntimes: string[];
  resourceProviders: string[];
  gameType?: string;
  releasedFrom?: string;
  releasedTo?: string;
  minRating?: number;
  minRatingCount?: number;
  companyId?: string;
  tagIds: string[];
  includeResourceless: boolean;
  includeAllOriginalLanguages: boolean;
  includeNsfw: boolean;
}

export function parseWorkListQuery(
  params: URLSearchParams,
  includeNsfw: boolean,
): WorkListQuery {
  const ratingRaw = Number.parseFloat(params.get('min_rating') ?? '');
  const countRaw = Number.parseInt(params.get('min_rating_count') ?? '', 10);
  return {
    page: clampInt(params.get('page'), 1, 1, 10_000),
    limit: clampInt(params.get('limit'), 24, 1, MAX_LIST_LIMIT),
    sort: oneOf(params.get('sort'), WORK_SORTS, 'resource_updated_desc')!,
    resourceType: oneOf(params.get('resource_type'), RESOURCE_TYPES),
    resourcePlatforms: multi(params.get('resource_platforms'), PLATFORMS),
    resourceLanguages: multi(params.get('resource_languages'), LANGUAGES),
    resourceRuntimes: multi(params.get('resource_runtimes'), RUNTIMES),
    resourceProviders: multi(params.get('resource_providers'), PROVIDERS),
    gameType: oneOf(params.get('game_type'), GAME_TYPES),
    releasedFrom: yearMonth(params.get('released_from')),
    releasedTo: yearMonth(params.get('released_to')),
    minRating: Number.isFinite(ratingRaw)
      ? Math.min(10, Math.max(0, ratingRaw))
      : undefined,
    minRatingCount:
      Number.isInteger(countRaw) && countRaw >= 0 ? countRaw : undefined,
    companyId: decimalId(params.get('company_id')),
    tagIds: tagIds(params.get('tag_ids')),
    includeResourceless: booleanFlag(params.get('include_resourceless')),
    includeAllOriginalLanguages: booleanFlag(
      params.get('include_all_original_languages'),
    ),
    includeNsfw,
  };
}

function workQueryRecord(query: WorkListQuery): Record<string, string | number | boolean | undefined> {
  return {
    page: query.page,
    limit: query.limit,
    sort: query.sort,
    resource_type: query.resourceType,
    resource_platforms: query.resourcePlatforms.join(',') || undefined,
    resource_languages: query.resourceLanguages.join(',') || undefined,
    resource_runtimes: query.resourceRuntimes.join(',') || undefined,
    resource_providers: query.resourceProviders.join(',') || undefined,
    game_type: query.gameType,
    released_from: query.releasedFrom,
    released_to: query.releasedTo,
    min_rating: query.minRating,
    min_rating_count: query.minRatingCount,
    company_id: query.companyId,
    tag_ids: query.tagIds.join(',') || undefined,
    include_resourceless: query.includeResourceless || undefined,
    include_all_original_languages: query.includeAllOriginalLanguages || undefined,
    include_nsfw: query.includeNsfw,
  };
}

const LIBRARY_SORTS = new Set([
  'popularity_desc',
  'released_desc',
  'released_asc',
  'updated_desc',
]);

export interface LibraryWorkQuery {
  page: number;
  limit: number;
  q?: string;
  sort: string;
  releasedFrom?: string;
  releasedTo?: string;
  includeAllOriginalLanguages: boolean;
  includeNsfw: boolean;
}

export function parseLibraryWorkQuery(
  params: URLSearchParams,
  includeNsfw: boolean,
): LibraryWorkQuery {
  const q = (params.get('q') ?? '').trim().slice(0, 107);
  return {
    page: clampInt(params.get('page'), 1, 1, 10_000),
    limit: clampInt(params.get('limit'), 24, 1, MAX_LIST_LIMIT),
    q: q || undefined,
    sort: oneOf(params.get('sort'), LIBRARY_SORTS, 'popularity_desc')!,
    releasedFrom: yearMonth(params.get('released_from')),
    releasedTo: yearMonth(params.get('released_to')),
    includeAllOriginalLanguages: booleanFlag(
      params.get('include_all_original_languages'),
    ),
    includeNsfw,
  };
}

export interface WorkSearchQuery {
  q: string;
  page: number;
  limit: number;
  sort: string;
  releasedFrom?: string;
  releasedTo?: string;
  companyId?: string;
  tagIds: string[];
  includeNsfw: boolean;
}

export function parseWorkSearchQuery(
  params: URLSearchParams,
  includeNsfw: boolean,
): WorkSearchQuery | null {
  const q = (params.get('q') ?? '').trim().slice(0, 107);
  if (!q) return null;
  return {
    q,
    page: clampInt(params.get('page'), 1, 1, 10_000),
    limit: clampInt(params.get('limit'), 24, 1, MAX_LIST_LIMIT),
    sort: oneOf(params.get('sort'), SEARCH_SORTS, 'relevance_desc')!,
    releasedFrom: yearMonth(params.get('released_from')),
    releasedTo: yearMonth(params.get('released_to')),
    companyId: decimalId(params.get('company_id')),
    tagIds: tagIds(params.get('tag_ids')),
    includeNsfw,
  };
}

export interface ResourceListQuery {
  page: number;
  limit: number;
  q?: string;
  state?: string;
  sort: string;
  includeNsfw: boolean;
}

export function parseResourceListQuery(
  params: URLSearchParams,
  includeNsfw: boolean,
): ResourceListQuery {
  const q = (params.get('q') ?? '').trim().slice(0, 107);
  return {
    page: clampInt(params.get('page'), 1, 1, 10_000),
    limit: clampInt(params.get('limit'), 24, 1, MAX_LIST_LIMIT),
    q: q || undefined,
    state: oneOf(params.get('state'), RESOURCE_STATES),
    sort: oneOf(params.get('sort'), RESOURCE_SORTS, 'created_desc')!,
    includeNsfw,
  };
}

// ---------- 请求 ----------

function upstreamError(
  status: number,
  text: string,
  retryAfterHeader: string | null,
): GalgameError {
  let detail = '';
  try {
    const problem = JSON.parse(text) as { title?: string; detail?: string };
    detail = (problem.detail || problem.title || '').trim();
  } catch {
    // 上游偶尔返回 HTML 错误页，保留通用文案。
  }
  if (status === 404) {
    return new GalgameError(detail || '没有找到这个条目', 404, 'galgame_not_found');
  }
  if (status === 409) {
    return new GalgameError(detail || '条目已合并，请从新条目进入', 409, 'galgame_merged');
  }
  if (status === 429) {
    const retry = Number.parseInt(retryAfterHeader ?? '', 10);
    return new GalgameError(
      '上游请求太频繁，请稍后再试',
      429,
      'galgame_rate_limited',
      Number.isFinite(retry) ? retry : 60,
    );
  }
  if (status === 400 || status === 422) {
    return new GalgameError(
      detail || '请求参数不正确',
      400,
      'galgame_invalid_request',
    );
  }
  return new GalgameError(
    detail || 'Galgame 上游暂时不可用',
    502,
    'galgame_unavailable',
  );
}

async function requestJson<T>(
  path: string,
  query: Record<string, string | number | boolean | undefined> = {},
  options: { method?: 'GET' | 'POST'; ttlMs?: number } = {},
): Promise<T> {
  const url = new URL(`${GALGAME_BASE}${path}`);
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === '') continue;
    url.searchParams.set(key, String(value));
  }
  const method = options.method ?? 'GET';
  const key = `${method} ${url.pathname}?${url.searchParams.toString()}`;
  const load = async (): Promise<T> => {
    let response: Response;
    try {
      response = await fetcher(
        url,
        {
          method,
          headers: {
            accept: 'application/json',
            'user-agent': GALGAME_UA,
          },
          signal: AbortSignal.timeout(GALGAME_TIMEOUT_MS),
        },
        'galgame',
      );
    } catch {
      throw new GalgameError(
        'Galgame 上游暂时连不上，请稍后再试',
        502,
        'galgame_unavailable',
      );
    }
    const text = await response.text();
    if (Buffer.byteLength(text, 'utf8') > MAX_JSON_BYTES) {
      throw new GalgameError(
        'Galgame 上游返回内容过大',
        502,
        'galgame_upstream_too_large',
      );
    }
    if (!response.ok) {
      throw upstreamError(
        response.status,
        text,
        response.headers.get('retry-after'),
      );
    }
    try {
      return JSON.parse(text) as T;
    } catch {
      throw new GalgameError(
        'Galgame 上游返回格式异常',
        502,
        'galgame_upstream_invalid',
      );
    }
  };
  if (options.ttlMs) {
    return cache.getOrLoad(key, options.ttlMs, load) as Promise<T>;
  }
  return load();
}

// ---------- 作品 ----------

export function listWorks(query: WorkListQuery): Promise<unknown> {
  return requestJson('/works', workQueryRecord(query), {
    ttlMs: GALGAME_TTL.list,
  });
}

export function listLibraryWorks(query: LibraryWorkQuery): Promise<unknown> {
  return requestJson(
    '/library-works',
    {
      page: query.page,
      limit: query.limit,
      q: query.q,
      sort: query.sort,
      released_from: query.releasedFrom,
      released_to: query.releasedTo,
      include_all_original_languages:
        query.includeAllOriginalLanguages || undefined,
      include_nsfw: query.includeNsfw,
    },
    { ttlMs: GALGAME_TTL.list },
  );
}

export function getWork(
  workId: string,
  includeNsfw: boolean,
): Promise<unknown> {
  return requestJson(
    `/works/${workId}`,
    { include_nsfw: includeNsfw },
    { ttlMs: GALGAME_TTL.detail },
  );
}

// ---------- 资源 ----------

export function getWorkResources(
  workId: string,
  page: number,
  limit: number,
  state?: string,
): Promise<unknown> {
  return requestJson(
    `/works/${workId}/resources`,
    { page, limit, state },
    { ttlMs: GALGAME_TTL.resources },
  );
}

export function listResources(query: ResourceListQuery): Promise<unknown> {
  return requestJson(
    '/galgame-resources',
    {
      page: query.page,
      limit: query.limit,
      q: query.q,
      state: query.state,
      sort: query.sort,
      include_nsfw: query.includeNsfw,
    },
    { ttlMs: GALGAME_TTL.resources },
  );
}

export function getResource(resourceId: string): Promise<unknown> {
  return requestJson(`/galgame-resources/${resourceId}`, {}, {
    ttlMs: GALGAME_TTL.resource,
  });
}

export function listWorkComments(
  workId: string,
  cursor: string | undefined,
  limit: number,
): Promise<unknown> {
  return requestJson(
    '/wall-comments',
    {
      subject_type: 'galgame',
      subject_id: workId,
      cursor,
      limit,
    },
    { ttlMs: GALGAME_TTL.comments },
  );
}

export function listWorkRatings(
  workId: string,
  page: number,
  limit: number,
  includeNsfw: boolean,
): Promise<unknown> {
  return requestJson(
    '/ratings',
    {
      work_id: workId,
      page,
      limit,
      sort: 'created_desc',
      include_nsfw: includeNsfw,
    },
    { ttlMs: GALGAME_TTL.ratings },
  );
}

/** 匿名领取下载；60 秒内同一资源复用结果，避免连点刷下载数。 */
export function downloadResource(resourceId: string): Promise<unknown> {
  const key = `download:${resourceId}`;
  return downloadCache.getOrLoad(key, GALGAME_TTL.download, () =>
    requestJson(`/galgame-resources/${resourceId}/downloads`, {}, {
      method: 'POST',
    }),
  );
}

// ---------- 分类与发现 ----------

export function listTags(
  page: number,
  limit: number,
  q: string | undefined,
  includeNsfw: boolean,
): Promise<unknown> {
  return requestJson(
    '/tags',
    { page, limit, q, include_nsfw: includeNsfw },
    { ttlMs: GALGAME_TTL.entity },
  );
}

export function listCompanies(
  page: number,
  limit: number,
  q: string | undefined,
  companyKind: string | undefined,
): Promise<unknown> {
  return requestJson(
    '/companies',
    { page, limit, q, company_kind: companyKind },
    { ttlMs: GALGAME_TTL.entity },
  );
}

export function getCompany(companyId: string): Promise<unknown> {
  return requestJson(`/companies/${companyId}`, {}, {
    ttlMs: GALGAME_TTL.entity,
  });
}

export function getCompanyWorks(
  companyId: string,
  page: number,
  limit: number,
  includeNsfw: boolean,
): Promise<unknown> {
  return requestJson(
    `/companies/${companyId}/works`,
    {
      page,
      limit,
      sort: 'resource_updated_desc',
      include_nsfw: includeNsfw,
    },
    { ttlMs: GALGAME_TTL.list },
  );
}

export function getTag(
  tagId: string,
  includeNsfw: boolean,
): Promise<unknown> {
  return requestJson(
    `/tags/${tagId}`,
    { include_nsfw: includeNsfw },
    { ttlMs: GALGAME_TTL.entity },
  );
}

export function getTagDescendants(
  tagId: string,
  includeNsfw: boolean,
): Promise<unknown> {
  return requestJson(
    `/tags/${tagId}/descendants`,
    { include_nsfw: includeNsfw },
    { ttlMs: GALGAME_TTL.entity },
  );
}

export function getTagWorks(
  tagId: string,
  page: number,
  limit: number,
  includeNsfw: boolean,
): Promise<unknown> {
  return requestJson(
    `/tags/${tagId}/works`,
    {
      page,
      limit,
      sort: 'resource_updated_desc',
      include_nsfw: includeNsfw,
    },
    { ttlMs: GALGAME_TTL.list },
  );
}

export function listSeries(
  page: number,
  limit: number,
  includeNsfw: boolean,
): Promise<unknown> {
  return requestJson(
    '/series',
    { page, limit, include_nsfw: includeNsfw },
    { ttlMs: GALGAME_TTL.entity },
  );
}

export function getSeries(
  seriesId: string,
  includeNsfw: boolean,
): Promise<unknown> {
  return requestJson(
    `/series/${seriesId}`,
    { include_nsfw: includeNsfw },
    { ttlMs: GALGAME_TTL.entity },
  );
}

export function getSeriesWorks(
  seriesId: string,
  page: number,
  limit: number,
  includeNsfw: boolean,
): Promise<unknown> {
  return requestJson(
    `/series/${seriesId}/works`,
    {
      page,
      limit,
      sort: 'resource_updated_desc',
      include_nsfw: includeNsfw,
    },
    { ttlMs: GALGAME_TTL.list },
  );
}

export function listCharacters(
  page: number,
  limit: number,
  includeNsfw: boolean,
): Promise<unknown> {
  return requestJson(
    '/characters',
    { page, limit, sort: 'popularity_desc', include_nsfw: includeNsfw },
    { ttlMs: GALGAME_TTL.entity },
  );
}

export function getCharacter(
  characterId: string,
  includeNsfw: boolean,
): Promise<unknown> {
  return requestJson(
    `/characters/${characterId}`,
    { include_nsfw: includeNsfw },
    { ttlMs: GALGAME_TTL.entity },
  );
}

export function getCharacterAppearances(
  characterId: string,
  cursor: string | undefined,
  limit: number,
  includeNsfw: boolean,
): Promise<unknown> {
  return requestJson(
    `/characters/${characterId}/appearances`,
    { cursor, limit, include_nsfw: includeNsfw },
    { ttlMs: GALGAME_TTL.list },
  );
}

export function listEngines(
  page: number,
  limit: number,
): Promise<unknown> {
  return requestJson(
    '/engines',
    { page, limit },
    { ttlMs: GALGAME_TTL.entity },
  );
}

export function getEngine(engineId: string): Promise<unknown> {
  return requestJson(`/engines/${engineId}`, {}, {
    ttlMs: GALGAME_TTL.entity,
  });
}

export function getEngineWorks(
  engineId: string,
  page: number,
  limit: number,
  includeNsfw: boolean,
): Promise<unknown> {
  return requestJson(
    `/engines/${engineId}/works`,
    {
      page,
      limit,
      sort: 'resource_updated_desc',
      include_nsfw: includeNsfw,
    },
    { ttlMs: GALGAME_TTL.list },
  );
}

export function listStaff(
  q: string,
  page: number,
  limit: number,
): Promise<unknown> {
  return requestJson(
    '/credit-names',
    { q, page, limit },
    { ttlMs: GALGAME_TTL.search },
  );
}

export function getStaff(staffId: string): Promise<unknown> {
  return requestJson(`/credit-names/${staffId}`, {}, {
    ttlMs: GALGAME_TTL.entity,
  });
}

export function getStaffCredits(
  staffId: string,
  cursor: string | undefined,
  limit: number,
  includeNsfw: boolean,
): Promise<unknown> {
  return requestJson(
    `/credit-names/${staffId}/credits`,
    { cursor, limit, include_nsfw: includeNsfw },
    { ttlMs: GALGAME_TTL.list },
  );
}

export function searchWorks(query: WorkSearchQuery): Promise<unknown> {
  return requestJson(
    '/search/works',
    {
      q: query.q,
      page: query.page,
      limit: query.limit,
      sort: query.sort,
      released_from: query.releasedFrom,
      released_to: query.releasedTo,
      company_id: query.companyId,
      tag_ids: query.tagIds.join(',') || undefined,
      include_nsfw: query.includeNsfw,
    },
    { ttlMs: GALGAME_TTL.search },
  );
}

export function releaseCalendar(
  month: string | undefined,
  includeNsfw: boolean,
): Promise<unknown> {
  return requestJson(
    '/release-calendar',
    { month, include_nsfw: includeNsfw },
    { ttlMs: GALGAME_TTL.discover },
  );
}

export function rankings(
  kind: 'works' | 'rated-works',
  limit: number,
  includeNsfw: boolean,
): Promise<unknown> {
  return requestJson(
    `/rankings/${kind}`,
    { limit, include_nsfw: includeNsfw },
    { ttlMs: GALGAME_TTL.discover },
  );
}

export function listWalkthroughs(
  cursor: string | undefined,
  limit: number,
  includeNsfw: boolean,
): Promise<unknown> {
  return requestJson(
    '/walkthroughs',
    { cursor, limit, include_nsfw: includeNsfw },
    { ttlMs: GALGAME_TTL.detail },
  );
}

export function getWalkthrough(walkthroughId: string): Promise<unknown> {
  return requestJson(`/walkthroughs/${walkthroughId}`, {}, {
    ttlMs: GALGAME_TTL.detail,
  });
}

export function getWebsite(host: string): Promise<unknown> {
  return requestJson(`/websites/${encodeURIComponent(host)}`, {}, {
    ttlMs: GALGAME_TTL.entity,
  });
}

export function listWebsiteCategories(): Promise<unknown> {
  return requestJson('/website-categories', { limit: 100 }, {
    ttlMs: GALGAME_TTL.entity,
  });
}

export function listWebsites(
  cursor: string | undefined,
  limit: number,
  categoryId: string | undefined,
  tagId: string | undefined,
  includeNsfw: boolean,
): Promise<unknown> {
  return requestJson(
    '/websites',
    {
      cursor,
      limit,
      website_category_id: categoryId,
      website_tag_id: tagId,
      include_nsfw: includeNsfw,
    },
    { ttlMs: GALGAME_TTL.detail },
  );
}
