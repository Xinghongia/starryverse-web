import {
  GALLERY_BASE,
  GALLERY_TIMEOUT_MS,
  GALLERY_UA,
} from './config.js';
import { TtlCache } from './cache.js';
import { upstreamFetch } from '../net/outbound.js';

const MAX_JSON_BYTES = 4 * 1024 * 1024;
const CARD_FIELDS =
  'id,date,slug,link,title,excerpt,featured_media,categories,tags';

export class GalleryError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, status = 502, code = 'gallery_unavailable') {
    super(message);
    this.name = 'GalleryError';
    this.status = status;
    this.code = code;
  }
}

interface WpPostRow {
  id: number;
  date: string;
  slug: string;
  link: string;
  title: { rendered: string };
  excerpt?: { rendered: string };
  content?: { rendered: string };
  featured_media: number;
  categories?: number[];
  tags?: number[];
  pageviews?: number;
}

interface WpMediaRow {
  id: number;
  source_url: string;
}

interface WpTermRow {
  id: number;
  name: string;
  slug: string;
  count: number;
}

export interface GalleryCard {
  id: number;
  title: string;
  slug: string;
  link: string;
  date: string;
  image: string;
  categories: number[];
  tags: number[];
  photos: number;
  videos: number;
  views?: number;
}

export interface GalleryTerm {
  id: number;
  name: string;
  slug: string;
  count: number;
  kind: 'category' | 'tag';
}

export interface GalleryTaxonomy {
  types: GalleryTerm[];
  series: GalleryTerm[];
  cosplayers: GalleryTerm[];
  tags: GalleryTerm[];
}

export interface GalleryListResult {
  items: GalleryCard[];
  page: number;
  perPage: number;
  totalPages: number;
  total: number;
}

export interface GalleryPostDetail extends GalleryCard {
  images: string[];
  videoId: string;
  videoMasterUrl: string;
  externalUrl: string;
  related: GalleryCard[];
}

export type GalleryRange = 'last24hours' | 'last7days' | 'last30days';

export const GALLERY_RANGES: { range: GalleryRange; label: string }[] = [
  { range: 'last24hours', label: '24 小时' },
  { range: 'last7days', label: '7 天' },
  { range: 'last30days', label: '30 天' },
];

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

export function decodeEntities(value: string): string {
  return value.replace(
    /&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g,
    (match, code: string) => {
      try {
        if (code.startsWith('#x') || code.startsWith('#X')) {
          const parsed = Number.parseInt(code.slice(2), 16);
          return Number.isFinite(parsed) ? String.fromCodePoint(parsed) : match;
        }
        if (code.startsWith('#')) {
          const parsed = Number.parseInt(code.slice(1), 10);
          return Number.isFinite(parsed) ? String.fromCodePoint(parsed) : match;
        }
        return NAMED_ENTITIES[code] ?? match;
      } catch {
        return match;
      }
    },
  );
}

export function stripHtml(value: string): string {
  return decodeEntities(value.replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

export function isGalleryImageUrl(value: string): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  const base = new URL(GALLERY_BASE);
  return (
    url.protocol === 'https:' &&
    url.hostname === base.hostname &&
    url.pathname.startsWith('/wp-content/uploads/') &&
    /\.(?:webp|jpe?g|png|gif|avif)$/i.test(url.pathname)
  );
}

export function extractImages(html: string): string[] {
  const found: string[] = [];
  const seen = new Set<string>();
  for (const match of html.matchAll(/<img\b[^>]*>/gi)) {
    const tag = match[0];
    const src =
      /(?:src|data-src)=["']([^"']+)["']/i.exec(tag)?.[1]?.trim() ?? '';
    if (!src || !isGalleryImageUrl(src) || seen.has(src)) continue;
    seen.add(src);
    found.push(src);
  }
  return found;
}

export function extractVideoId(html: string): string {
  const match = /(?:https?:)?\/\/cossora\.stream\/embed\/([0-9a-fA-F-]{36})/i.exec(
    html,
  );
  return match?.[1] ?? '';
}

function parseCount(value: string, unit: 'photos?' | 'videos?'): number {
  const match = new RegExp(`(\\d+)\\s*${unit}`, 'i').exec(value);
  return match ? Number.parseInt(match[1] ?? '0', 10) || 0 : 0;
}

function postLink(post: WpPostRow): string {
  try {
    const url = new URL(post.link);
    if (url.origin === GALLERY_BASE) return url.href;
  } catch {
    // 忽略。
  }
  return `${GALLERY_BASE}/${post.slug}/`;
}

function toCard(post: WpPostRow, image: string): GalleryCard {
  const title = stripHtml(post.title?.rendered ?? '');
  return {
    id: post.id,
    title,
    slug: post.slug,
    link: postLink(post),
    date: post.date,
    image,
    categories: Array.isArray(post.categories) ? post.categories : [],
    tags: Array.isArray(post.tags) ? post.tags : [],
    photos: parseCount(title, 'photos?'),
    videos: parseCount(title, 'videos?'),
  };
}

async function readLimited(
  response: Response,
  limit: number,
): Promise<string> {
  if (!response.body) return '';
  const reader = response.body.getReader();
  const chunks: Buffer[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const chunk = Buffer.from(value);
      total += chunk.length;
      if (total > limit) {
        throw new GalleryError('美图上游响应过大', 502, 'gallery_too_large');
      }
      chunks.push(chunk);
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // 忽略。
    }
  }
  return Buffer.concat(chunks, total).toString('utf8');
}

async function wpFetchJson<T>(
  pathname: string,
  params: Record<string, string | number | undefined> = {},
): Promise<{ data: T; headers: Headers }> {
  const url = new URL(pathname, GALLERY_BASE);
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === '') continue;
    url.searchParams.set(key, String(value));
  }
  let response: Response;
  try {
    response = await upstreamFetch(url, {
      headers: {
        'user-agent': GALLERY_UA,
        accept: 'application/json, text/plain, */*',
        'accept-language': 'zh-CN,zh;q=0.9,en;q=0.8',
      },
      signal: AbortSignal.timeout(GALLERY_TIMEOUT_MS),
      redirect: 'follow',
    }, 'gallery');
  } catch {
    throw new GalleryError('美图上游连接失败，请检查网络或代理设置');
  }
  const text = await readLimited(response, MAX_JSON_BYTES);
  if (!response.ok) {
    throw new GalleryError(
      `美图上游暂时不可用（HTTP ${response.status}）`,
      502,
      'gallery_unavailable',
    );
  }
  try {
    return { data: JSON.parse(text) as T, headers: response.headers };
  } catch {
    throw new GalleryError('美图上游返回格式异常', 502, 'gallery_bad_response');
  }
}

async function mediaMap(ids: number[]): Promise<Map<number, string>> {
  const unique = [...new Set(ids)]
    .filter((id) => Number.isInteger(id) && id > 0)
    .slice(0, 100);
  if (!unique.length) return new Map();
  const { data } = await wpFetchJson<WpMediaRow[]>(
    '/wp-json/wp/v2/media',
    {
      include: unique.join(','),
      per_page: 100,
      _fields: 'id,source_url',
    },
  );
  const map = new Map<number, string>();
  for (const media of data) {
    if (typeof media.source_url === 'string' && media.source_url) {
      map.set(media.id, media.source_url);
    }
  }
  return map;
}

async function cardsFromPosts(posts: WpPostRow[]): Promise<GalleryCard[]> {
  const media = await mediaMap(posts.map((post) => post.featured_media));
  return posts.map((post) =>
    toCard(post, media.get(post.featured_media) ?? ''),
  );
}

const listCache = new TtlCache<GalleryListResult>(300);
const detailCache = new TtlCache<GalleryPostDetail>(200);
const popularCache = new TtlCache<GalleryCard[]>(60);
const taxonomyCache = new TtlCache<GalleryTaxonomy>(4);

function clampInt(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, Math.trunc(value)));
}

export async function listPosts(options: {
  page?: number;
  perPage?: number;
  category?: number;
  tag?: number;
  search?: string;
}): Promise<GalleryListResult> {
  const page = clampInt(options.page ?? 1, 1, 1000);
  const perPage = clampInt(options.perPage ?? 20, 1, 50);
  const params: Record<string, string | number> = {
    per_page: perPage,
    page,
    orderby: 'date',
    order: 'desc',
    _fields: CARD_FIELDS,
  };
  if (options.category) params.categories = options.category;
  if (options.tag) params.tags = options.tag;
  if (options.search) params.search = options.search.slice(0, 120);
  const key = `list:${JSON.stringify(params)}`;
  return listCache.getOrLoad(key, 2 * 60 * 1000, async () => {
    const { data, headers } = await wpFetchJson<WpPostRow[]>(
      '/wp-json/wp/v2/posts',
      params,
    );
    const items = await cardsFromPosts(data);
    return {
      items,
      page,
      perPage,
      totalPages: Number(headers.get('x-wp-totalpages') ?? '1') || 1,
      total: Number(headers.get('x-wp-total') ?? String(items.length)) || 0,
    };
  });
}

export async function popularPosts(
  range: GalleryRange,
  limit = 20,
): Promise<GalleryCard[]> {
  const safeLimit = clampInt(limit, 1, 50);
  return popularCache.getOrLoad(`${range}:${safeLimit}`, 10 * 60 * 1000, async () => {
    const { data } = await wpFetchJson<WpPostRow[]>(
      '/wp-json/wordpress-popular-posts/v1/popular-posts',
      { range, limit: safeLimit, fields: 'standard' },
    );
    const rows = data.slice(0, safeLimit);
    const media = await mediaMap(rows.map((post) => post.featured_media));
    return rows.map((post) => ({
      ...toCard(post, media.get(post.featured_media) ?? ''),
      views: Number(post.pageviews ?? 0) || 0,
    }));
  });
}

export async function postDetail(id: number): Promise<GalleryPostDetail> {
  return detailCache.getOrLoad(`post:${id}`, 10 * 60 * 1000, async () => {
    const { data: post } = await wpFetchJson<WpPostRow>(
      `/wp-json/wp/v2/posts/${id}`,
    );
    const media = await mediaMap([post.featured_media]);
    const card = toCard(post, media.get(post.featured_media) ?? '');
    const html = post.content?.rendered ?? '';
    const images = extractImages(html);
    const videoId = extractVideoId(html);
    let related: GalleryCard[] = [];
    const category = post.categories?.[0];
    if (category) {
      try {
        const list = await listPosts({ category, perPage: 12 });
        related = list.items
          .filter((item) => item.id !== post.id)
          .slice(0, 8);
      } catch {
        related = [];
      }
    }
    return {
      ...card,
      images: images.length ? images : card.image ? [card.image] : [],
      videoId,
      videoMasterUrl: videoId
        ? `/api/gallery/video/${post.id}/master.m3u8`
        : '',
      externalUrl: card.link,
      related,
    };
  });
}

const TYPE_SLUGS = new Set([
  'cosplay-nudee',
  'cosplay-ero',
  'free-style',
  'game',
  'video-cosplayyy',
  'anime',
  'cosplay',
  'ai-art',
  'xiuren',
  'unknown-cosplayer',
]);

async function fetchTaxonomy(
  kind: 'categories' | 'tags',
  limit: number,
): Promise<GalleryTerm[]> {
  const perPage = 100;
  const pages = Math.ceil(limit / perPage);
  const out: GalleryTerm[] = [];
  for (let page = 1; page <= pages; page += 1) {
    const { data } = await wpFetchJson<WpTermRow[]>(
      `/wp-json/wp/v2/${kind}`,
      {
        per_page: perPage,
        page,
        orderby: 'count',
        order: 'desc',
        _fields: 'id,name,slug,count',
      },
    );
    for (const term of data) {
      out.push({
        id: term.id,
        name: decodeEntities(term.name),
        slug: term.slug,
        count: Number(term.count) || 0,
        kind: kind === 'categories' ? 'category' : 'tag',
      });
    }
    if (data.length < perPage) break;
  }
  return out.slice(0, limit);
}

export async function taxonomy(): Promise<GalleryTaxonomy> {
  return taxonomyCache.getOrLoad('taxonomy', 6 * 60 * 60 * 1000, async () => {
    const [categories, tags] = await Promise.all([
      fetchTaxonomy('categories', 200),
      fetchTaxonomy('tags', 100),
    ]);
    const types: GalleryTerm[] = [];
    const series: GalleryTerm[] = [];
    const cosplayers: GalleryTerm[] = [];
    for (const term of categories) {
      if (TYPE_SLUGS.has(term.slug)) types.push(term);
      else if (/^Cosplay\s/i.test(term.name) && term.count >= 10) {
        series.push(term);
      } else {
        cosplayers.push(term);
      }
    }
    const byCount = (a: GalleryTerm, b: GalleryTerm) => b.count - a.count;
    types.sort(byCount);
    series.sort(byCount);
    cosplayers.sort(byCount);
    return {
      types,
      series: series.slice(0, 80),
      cosplayers: cosplayers.slice(0, 120),
      tags: tags.sort(byCount).slice(0, 100),
    };
  });
}

export async function homePayload(): Promise<{
  latest: GalleryCard[];
  popular: { range: GalleryRange; label: string; items: GalleryCard[] }[];
  taxonomy: GalleryTaxonomy;
}> {
  const [latest, hot24, hot7, tax] = await Promise.all([
    listPosts({ perPage: 24 }),
    popularPosts('last24hours', 12),
    popularPosts('last7days', 12),
    taxonomy(),
  ]);
  return {
    latest: latest.items,
    popular: [
      { range: 'last24hours', label: '24 小时', items: hot24 },
      { range: 'last7days', label: '7 天', items: hot7 },
    ],
    taxonomy: tax,
  };
}
