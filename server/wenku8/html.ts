import { WENKU8_BASE } from './config.js';

export interface Wenku8BookCard {
  aid: number;
  title: string;
  author: string;
  category: string;
  cover: string;
  status: string;
  updated: string;
  wordCount: string;
  tags: string[];
  intro: string;
  anime: boolean;
}

export interface Wenku8Download {
  type: string;
  label: string;
  url: string;
}

export interface Wenku8BookDetail extends Wenku8BookCard {
  heat: string;
  latestChapterId: number | null;
  latestChapterTitle: string;
  latestChapterUrl: string;
  directoryUrl: string;
  downloads: Wenku8Download[];
}

export interface Wenku8ChapterRef {
  id: number;
  title: string;
  volume: string;
}

export interface Wenku8Volume {
  id: string;
  title: string;
  chapters: { id: number; title: string }[];
}

export interface Wenku8Directory {
  volumes: Wenku8Volume[];
  chapters: Wenku8ChapterRef[];
}

export type Wenku8ContentBlock =
  | { type: 'text'; text: string }
  | { type: 'image'; src: string; alt: string };

export interface Wenku8Chapter {
  title: string;
  blocks: Wenku8ContentBlock[];
}

export interface Wenku8ShelfItem {
  bid: number;
  aid: number;
  classId: number;
  title: string;
  author: string;
  cover: string;
  cid: number | null;
  chapterTitle: string;
  sortOrder: number;
}

export interface Wenku8Tag {
  label: string;
  href: string;
}

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

export function decodeEntities(value: string): string {
  return value
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) =>
      String.fromCodePoint(Number.parseInt(hex, 16) || 0),
    )
    .replace(/&#(\d+);/g, (_, dec: string) =>
      String.fromCodePoint(Number.parseInt(dec, 10) || 0),
    )
    .replace(/&([a-z]+);/gi, (match, name: string) => {
      const key = name.toLowerCase();
      return NAMED_ENTITIES[key] ?? match;
    });
}

export function stripTags(value: string): string {
  return decodeEntities(value.replace(/<[^>]*>/g, ''))
    .replace(/\s+/g, ' ')
    .trim();
}

function firstMatch(value: string, pattern: RegExp): string {
  return pattern.exec(value)?.[1]?.trim() ?? '';
}

function toNumber(value: string): number | null {
  const parsed = Number.parseInt(value, 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

function splitList(value: string): string[] {
  return value
    .split(/\s+/)
    .map((part) => part.trim())
    .filter(Boolean);
}

function normalizeImageUrl(value: string): string {
  const raw = decodeEntities(value).trim();
  if (!raw) return '';
  try {
    return new URL(raw, WENKU8_BASE).toString();
  } catch {
    return '';
  }
}

function parseCardChunk(chunk: string): Wenku8BookCard | null {
  const aid = toNumber(firstMatch(chunk, /\/book\/(\d+)\.htm/));
  if (!aid) return null;
  const title =
    firstMatch(chunk, /<b><a[^>]*title="([^"]*)"/) ||
    stripTags(firstMatch(chunk, /<b><a[^>]*>([\s\S]*?)<\/a><\/b>/));
  if (!title) return null;
  const authorClass = /作者:([^<]*?)\/分类:([^<]*?)<\/p>/.exec(chunk);
  const update = /更新:([^<]*?)\/字数:([^<]*?)\/(连载中|已完结)/.exec(
    chunk,
  );
  const tags = splitList(
    stripTags(
      firstMatch(chunk, /Tags:<span[^>]*>([\s\S]*?)<\/span>/),
    ),
  );
  const intro = stripTags(firstMatch(chunk, /简介:([\s\S]*?)<\/p>/));
  return {
    aid,
    title: decodeEntities(title),
    author: stripTags(authorClass?.[1] ?? ''),
    category: stripTags(authorClass?.[2] ?? ''),
    cover: normalizeImageUrl(firstMatch(chunk, /<img src="([^"]+)"/)),
    status: update?.[3] ?? '',
    updated: update?.[1]?.trim() ?? '',
    wordCount: update?.[2]?.trim() ?? '',
    tags,
    intro,
    anime: chunk.includes('已动画化'),
  };
}

/** 列表/榜单/标签页共用同一种 373px 书卡。 */
export function parseBookCards(html: string): Wenku8BookCard[] {
  const chunks = html.split(
    /<div style="width:\s*373px;height:\s*136px[^"]*">/i,
  );
  const books: Wenku8BookCard[] = [];
  for (const chunk of chunks.slice(1)) {
    const book = parseCardChunk(chunk);
    if (book) books.push(book);
  }
  return books;
}

export function parsePagination(html: string): {
  page: number;
  totalPages: number;
} {
  const stats = /<em id="pagestats">(\d+)\s*\/\s*(\d+)<\/em>/.exec(html);
  if (stats) {
    return {
      page: Math.max(1, Number.parseInt(stats[1] ?? '1', 10) || 1),
      totalPages: Math.max(1, Number.parseInt(stats[2] ?? '1', 10) || 1),
    };
  }
  const current = /<strong>(\d+)<\/strong>/.exec(html);
  return {
    page: Math.max(1, Number.parseInt(current?.[1] ?? '1', 10) || 1),
    totalPages: 1,
  };
}

const DOWNLOAD_LABELS: Record<string, string> = {
  txt: 'TXT 分卷',
  txtfull: 'TXT 全本',
  umd: 'UMD 全本',
  jar: 'JAR 全本',
};

function parseDownloads(html: string): Wenku8Download[] {
  const downloads: Wenku8Download[] = [];
  const seen = new Set<string>();
  const pattern =
    /<a[^>]+href=["']?([^"'\s>]*packshow\.php\?id=\d+&(?:amp;)?type=(txtfull|txt|umd|jar))(?=["'\s>])["']?[^>]*>([\s\S]*?)<\/a>/gi;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(html)) !== null) {
    const type = match[2] ?? '';
    if (!type || seen.has(type)) continue;
    const url = normalizeImageUrl(match[1] ?? '');
    if (!url) continue;
    seen.add(type);
    downloads.push({
      type,
      label: stripTags(match[3] ?? '') || DOWNLOAD_LABELS[type] || type,
      url,
    });
  }
  return downloads;
}

export function parseBookDetail(
  html: string,
  aid: number,
): Wenku8BookDetail | null {
  const title =
    firstMatch(html, /<b>([^<]+)<\/b>\[<a href="[^"]*uservote\.php/) ||
    firstMatch(html, /<title>([^<]+?) - [^-]+ - 轻小说文库/);
  if (!title) return null;
  const latest = /最近章节：<\/span><br\s*\/?><span[^>]*><a href="([^"]+)">([\s\S]*?)<\/a>/.exec(
    html,
  );
  const introHtml = firstMatch(
    html,
    /内容简介：<\/span><br\s*\/?><span[^>]*>([\s\S]*?)<\/span><br/,
  );
  const latestUrl = latest?.[1] ? normalizeImageUrl(latest[1]) : '';
  const latestId = latest?.[1]
    ? toNumber(/[/](\d+)\.htm/.exec(latest[1])?.[1] ?? '')
    : null;
  return {
    aid,
    title: decodeEntities(title),
    author: stripTags(firstMatch(html, /小说作者：([^<]*)/)),
    category: stripTags(firstMatch(html, /文库分类：([^<]*)/)),
    cover: normalizeImageUrl(
      firstMatch(html, /<img src="(https?:\/\/img\.wenku8\.com\/image\/[^"]+)"/),
    ),
    status: stripTags(firstMatch(html, /文章状态：([^<]*)/)),
    updated: stripTags(firstMatch(html, /最后更新：([^<]*)/)),
    wordCount: stripTags(firstMatch(html, /全文长度：([^<]*)/)),
    tags: splitList(stripTags(firstMatch(html, /作品Tags：([^<]*)/))),
    intro: stripTags(introHtml),
    anime: html.includes('本作已动画化'),
    heat: stripTags(firstMatch(html, /作品热度：([^<]*)/)),
    latestChapterId: latestId,
    latestChapterTitle: stripTags(latest?.[2] ?? ''),
    latestChapterUrl: latestUrl,
    directoryUrl: `/novel/${Math.floor(aid / 1000)}/${aid}/index.htm`,
    downloads: parseDownloads(html),
  };
}

export function parseDirectory(html: string): Wenku8Directory {
  const volumes: Wenku8Volume[] = [];
  const chapters: Wenku8ChapterRef[] = [];
  let current: Wenku8Volume = {
    id: '0',
    title: '正文',
    chapters: [],
  };
  volumes.push(current);
  const cell = /<td class="(vcss|ccss)"([^>]*)>([\s\S]*?)<\/td>/gi;
  let match: RegExpExecArray | null;
  while ((match = cell.exec(html)) !== null) {
    const kind = match[1];
    const attrs = match[2] ?? '';
    const inner = match[3] ?? '';
    if (kind === 'vcss') {
      const title = stripTags(inner);
      if (!title) continue;
      const id = firstMatch(attrs, /vid="(\d+)"/) || String(volumes.length);
      current = { id, title, chapters: [] };
      volumes.push(current);
      continue;
    }
    const href = firstMatch(inner, /href="(\d+)\.htm"/);
    const id = toNumber(href);
    const title = stripTags(inner);
    if (!id || !title) continue;
    current.chapters.push({ id, title });
    chapters.push({ id, title, volume: current.title });
  }
  return {
    volumes: volumes.filter((volume) => volume.chapters.length > 0),
    chapters,
  };
}

function imageToken(src: string): string {
  return `@@WENKU8_IMG:${src}@@`;
}

export function parseChapter(html: string): Wenku8Chapter {
  const title = stripTags(
    firstMatch(html, /<div id="title">([\s\S]*?)<\/div>/),
  );
  const contentStart = html.indexOf('<div id="content">');
  const contentEnd = html.lastIndexOf('<ul id="contentdp">');
  if (contentStart < 0) {
    return { title, blocks: [] };
  }
  let section = html.slice(
    contentStart + '<div id="content">'.length,
    contentEnd > contentStart ? contentEnd : undefined,
  );
  section = section
    .replace(
      /<div class="divimage">[\s\S]*?<img[^>]+src="([^"]+)"[\s\S]*?<\/div>/gi,
      (_, src: string) => `\n${imageToken(src)}\n`,
    )
    .replace(
      /<img[^>]+src="([^"]+)"[^>]*>/gi,
      (_, src: string) => `\n${imageToken(src)}\n`,
    )
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]*>/g, '');

  const blocks: Wenku8ContentBlock[] = [];
  for (const raw of section.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    const image = /^@@WENKU8_IMG:(.+)@@$/.exec(line);
    if (image) {
      const src = normalizeImageUrl(image[1] ?? '');
      if (src) blocks.push({ type: 'image', src, alt: '插图' });
      continue;
    }
    const text = decodeEntities(line)
      .replace(/\u00a0/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!text) continue;
    if (
      text.includes('本文来自 轻小说文库') ||
      text.includes('最新最全的日本动漫轻小说')
    ) {
      continue;
    }
    blocks.push({ type: 'text', text });
  }
  return { title, blocks };
}

function coverForAid(aid: number): string {
  return `http://img.wenku8.com/image/${Math.floor(aid / 1000)}/${aid}/${aid}s.jpg`;
}

export function parseShelf(
  html: string,
  classId = 0,
): Wenku8ShelfItem[] {
  const items: Wenku8ShelfItem[] = [];
  const rows = html.split(/<tr[\s>]/i).slice(1);
  for (const row of rows) {
    const ids = /readbookcase\.php\?aid=(\d+)&bid=(\d+)/.exec(row);
    const aid = toNumber(ids?.[1] ?? '');
    const bid = toNumber(ids?.[2] ?? '');
    if (!aid || !bid) continue;
    const title = stripTags(
      firstMatch(
        row,
        /readbookcase\.php\?aid=\d+&bid=\d+"[^>]*>([\s\S]*?)<\/a>/,
      ),
    );
    if (!title) continue;
    const author = stripTags(
      firstMatch(
        row,
        /authorarticle\.php\?author=[^>]*>([\s\S]*?)<\/a>/,
      ),
    );
    const chapterLinks: { cid: number; title: string }[] = [];
    const linkPattern =
      /readbookcase\.php\?aid=\d+&bid=\d+&cid=(\d+)"[^>]*>([\s\S]*?)<\/a>/g;
    let link: RegExpExecArray | null;
    while ((link = linkPattern.exec(row)) !== null) {
      const cid = toNumber(link[1] ?? '');
      if (cid) chapterLinks.push({ cid, title: stripTags(link[2] ?? '') });
    }
    items.push({
      bid,
      aid,
      classId,
      title,
      author,
      cover: coverForAid(aid),
      cid: chapterLinks[0]?.cid ?? null,
      chapterTitle: chapterLinks[0]?.title ?? '',
      sortOrder: items.length,
    });
  }
  return items;
}

export function parseTags(html: string): Wenku8Tag[] {
  const tags: Wenku8Tag[] = [];
  const seen = new Set<string>();
  const pattern =
    /<a href=["']?(tags\.php\?t=[^"'\s>]+)["']?[^>]*>([\s\S]*?)<\/a>/gi;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(html)) !== null) {
    const href = decodeEntities(match[1] ?? '').trim();
    const label = stripTags(match[2] ?? '');
    if (!href || !label || seen.has(href)) continue;
    seen.add(href);
    tags.push({ label, href });
  }
  return tags;
}

export interface Wenku8FormResult {
  ok: boolean;
  message: string;
}

function formError(html: string): string {
  return stripTags(firstMatch(html, /错误原因：([\s\S]*?)(?:<\/|$)/));
}

export function parseLoginResult(html: string): Wenku8FormResult {
  const error = formError(html);
  if (error) return { ok: false, message: error };
  if (html.includes('登录成功') || html.includes('欢迎您到来')) {
    return { ok: true, message: '登录成功' };
  }
  if (html.includes('验证码')) {
    return { ok: false, message: '验证码错误或已过期' };
  }
  if (html.includes('密码')) {
    return { ok: false, message: '用户名或密码错误' };
  }
  return { ok: false, message: '登录失败，请检查账号密码和验证码' };
}

export function parseRegisterResult(html: string): Wenku8FormResult {
  const error = formError(html);
  if (error) return { ok: false, message: error };
  if (html.includes('注册成功') || html.includes('登录成功')) {
    return { ok: true, message: '注册成功，请用新账号登录' };
  }
  if (html.includes('该用户名已注册')) {
    return { ok: false, message: '该用户名已注册' };
  }
  if (html.includes('验证码')) {
    return { ok: false, message: '验证码错误或已过期' };
  }
  return { ok: false, message: '注册失败，请检查填写内容' };
}

export function parseRecoverResult(html: string): Wenku8FormResult {
  const error = formError(html);
  if (error) return { ok: false, message: error };
  return { ok: true, message: '如果账号和邮箱匹配，官方会发送找回邮件' };
}

export interface Wenku8UserInfo {
  uid: string;
  username: string;
}

export function parseUserDetail(html: string): Wenku8UserInfo | null {
  const uid = firstMatch(
    html,
    /用户ID：[\s\S]*?<td[^>]*>\s*(\d+)\s*<\/td>/,
  );
  const username = firstMatch(
    html,
    /用户名：[\s\S]*?<td[^>]*>\s*([^<]+?)\s*<\/td>/,
  );
  if (!uid || !username) return null;
  return { uid, username: decodeEntities(username) };
}

export interface Wenku8DownloadLink {
  label: string;
  url: string;
}

export interface Wenku8DownloadEntry {
  label: string;
  links: Wenku8DownloadLink[];
}

export interface Wenku8DownloadPage {
  type: string;
  title: string;
  entries: Wenku8DownloadEntry[];
}

const DOWNLOAD_HOSTS = new Set(['dl.wenku8.com']);

function downloadLink(href: string, label: string): Wenku8DownloadLink | null {
  const raw = decodeEntities(href).trim();
  if (!raw) return null;
  let url: URL;
  try {
    url = new URL(raw, WENKU8_BASE);
  } catch {
    return null;
  }
  if (!DOWNLOAD_HOSTS.has(url.hostname.toLowerCase())) return null;
  return { label: stripTags(label), url: url.toString() };
}

/** packshow 页：TXT 分卷按卷分组，其他类型只有一个全本条目。 */
export function parseDownloadPage(
  html: string,
  type: string,
): Wenku8DownloadPage {
  const title = stripTags(
    firstMatch(html, /<caption>([\s\S]*?)<\/caption>/),
  );
  const entries: Wenku8DownloadEntry[] = [];
  if (type === 'txt') {
    const rows = html.split(/<tr[\s>]/i).slice(1);
    for (const row of rows) {
      const volume = stripTags(
        firstMatch(row, /<td class="odd"[^>]*>([\s\S]*?)<\/td>/),
      );
      if (!volume) continue;
      const links: Wenku8DownloadLink[] = [];
      const seen = new Set<string>();
      for (const match of row.matchAll(
        /<a[^>]+href=["']?([^"'\s>]*packtxt\.php[^"'\s>]*)["']?[^>]*>([\s\S]*?)<\/a>/gi,
      )) {
        const link = downloadLink(match[1] ?? '', match[2] ?? '');
        if (!link || seen.has(link.label)) continue;
        seen.add(link.label);
        links.push(link);
      }
      if (links.length) entries.push({ label: volume, links });
    }
    return { type, title, entries };
  }

  const labels: Record<string, string> = {
    txtfull: 'TXT 全本',
    umd: 'UMD 全本',
    jar: 'JAR 全本',
  };
  const links: Wenku8DownloadLink[] = [];
  const seen = new Set<string>();
  if (type === 'txtfull') {
    for (const group of html.matchAll(
      /(简体\(G\)|简体\(U\)|繁体\(U\))\s*（([\s\S]*?)）/g,
    )) {
      const encoding = group[1] ?? '';
      for (const match of (group[2] ?? '').matchAll(
        /<a[^>]+href=["']?([^"'\s>]*down\.php[^"'\s>]*)["']?[^>]*>([\s\S]*?)<\/a>/gi,
      )) {
        const link = downloadLink(match[1] ?? '', match[2] ?? '');
        if (!link) continue;
        const label = `${encoding} · ${link.label}`;
        if (seen.has(label)) continue;
        seen.add(label);
        links.push({ ...link, label });
      }
    }
  }
  if (!links.length) {
    const pattern =
      type === 'umd'
        ? /down\.php\?type=umd[^"'\s>]*/
        : type === 'jar'
          ? /down\.php\?type=jar[^"'\s>]*/
          : /down\.php[^"'\s>]*/;
    for (const match of html.matchAll(
      /<a[^>]+href=["']?([^"'\s>]+)["']?[^>]*>([\s\S]*?)<\/a>/gi,
    )) {
      const href = match[1] ?? '';
      if (!pattern.test(href)) continue;
      const link = downloadLink(href, match[2] ?? '');
      if (!link || seen.has(link.label)) continue;
      seen.add(link.label);
      links.push(link);
    }
  }
  if (links.length) {
    entries.push({ label: labels[type] ?? type, links });
  }
  return { type, title, entries };
}

export interface Wenku8AwardEntry {
  rank: number;
  title: string;
  aid: number | null;
  cover: string;
}

export interface Wenku8AwardDivision {
  id: 'bunko' | 'tankobon' | 'overall';
  title: string;
  entries: Wenku8AwardEntry[];
}

export interface Wenku8Awards {
  year: number;
  divisions: Wenku8AwardDivision[];
}

function awardDivisionId(
  caption: string,
): Wenku8AwardDivision['id'] {
  if (caption.includes('文库部门')) return 'bunko';
  if (caption.includes('单行本部门')) return 'tankobon';
  return 'overall';
}

/**
 * 「这本轻小说真厉害！」专题页：2017 年起分文库/单行本两个 TOP10，
 * 2005-2016 是单个 TOP20。官方没收录的作品 href="#"、封面是坏链，
 * 这里统一返回 aid=null、cover=''，由前端显示占位封面。
 */
export function parseAwardPage(html: string, year: number): Wenku8Awards {
  const divisions: Wenku8AwardDivision[] = [];
  for (const table of html.matchAll(
    /<table[^>]*>([\s\S]*?)<\/table>/gi,
  )) {
    const chunk = table[1] ?? '';
    const caption = stripTags(
      firstMatch(chunk, /<caption>([\s\S]*?)<\/caption>/i),
    );
    if (!caption.includes('轻小说真厉害')) continue;
    const entries: Wenku8AwardEntry[] = [];
    for (const cell of chunk.matchAll(
      /<div[^>]*width:\s*19%[^>]*>([\s\S]*?)<\/div>/gi,
    )) {
      const body = cell[1] ?? '';
      const title =
        decodeEntities(firstMatch(body, /<a[^>]*title="([^"]*)"/i)) ||
        stripTags(
          firstMatch(body, /<br\s*\/?>\s*<a[^>]*>([\s\S]*?)<\/a>/i),
        ) ||
        stripTags(firstMatch(body, /<a[^>]*>([\s\S]*?)<\/a>/i));
      if (!title) continue;
      const href = decodeEntities(
        firstMatch(body, /<a[^>]*href="([^"]*)"/i),
      ).trim();
      const aid = toNumber(
        /\/book\/(\d+)\.htm/i.exec(href)?.[1] ?? '',
      );
      const rawCover = decodeEntities(
        firstMatch(body, /<img[^>]*src="([^"]*)"/i),
      ).trim();
      const cover =
        !rawCover ||
        rawCover === '#' ||
        /\/image\/\/+\//.test(rawCover)
          ? ''
          : normalizeImageUrl(rawCover);
      entries.push({
        rank: entries.length + 1,
        title,
        aid,
        cover,
      });
    }
    if (entries.length) {
      divisions.push({
        id: awardDivisionId(caption),
        title: caption,
        entries,
      });
    }
  }
  return { year, divisions };
}

export interface Wenku8ReviewThread {
  rid: number;
  title: string;
  replies: number;
  views: number;
  author: string;
  updatedAt: string;
}

export interface Wenku8ReviewPost {
  floor: number;
  author: string;
  uid: string;
  level: string;
  joinedAt: string;
  experience: string;
  points: string;
  avatar: string;
  postedAt: string;
  content: string;
}

export interface Wenku8ReviewThreadDetail {
  title: string;
  bookTitle: string;
  posts: Wenku8ReviewPost[];
}

/** 书评列表：一行一个主题，标题/回复查看/发表人/时间。 */
export function parseReviewThreads(html: string): Wenku8ReviewThread[] {
  const threads: Wenku8ReviewThread[] = [];
  const seen = new Set<number>();
  const rows = html.split(/<tr[\s>]/i).slice(1);
  for (const row of rows) {
    const rid = toNumber(
      /reviewshow\.php\?rid=(\d+)/.exec(row)?.[1] ?? '',
    );
    if (!rid || seen.has(rid)) continue;
    const title = stripTags(
      firstMatch(
        row,
        /reviewshow\.php\?rid=\d+"[^>]*>([\s\S]*?)<\/a>/,
      ),
    );
    if (!title) continue;
    const counts = /(\d+)\s*\/\s*(\d+)/.exec(row);
    const author = stripTags(
      firstMatch(
        row,
        /userpage\.php\?uid=\d+"[^>]*>([\s\S]*?)<\/a>/,
      ),
    );
    const updatedAt = firstMatch(
      row,
      /(\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2})/,
    );
    seen.add(rid);
    threads.push({
      rid,
      title,
      replies: Number.parseInt(counts?.[1] ?? '0', 10) || 0,
      views: Number.parseInt(counts?.[2] ?? '0', 10) || 0,
      author,
      updatedAt,
    });
  }
  return threads;
}

function cleanPostContent(value: string): string {
  return decodeEntities(
    value.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]*>/g, ''),
  )
    .replace(/\u00a0/g, ' ')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .join('\n');
}

/** 书评帖子：主楼和回复共用同一种表格，用户信息在左、正文在右。 */
export function parseReviewThread(html: string): Wenku8ReviewThreadDetail {
  const title = stripTags(
    firstMatch(html, /<strong>主题：([\s\S]*?)<\/strong>/),
  );
  const bookTitle = stripTags(
    firstMatch(
      html,
      /<a href="\/book\/\d+\.htm"[^>]*>([\s\S]*?)<\/a>/,
    ),
  );
  const posts: Wenku8ReviewPost[] = [];
  const blocks =
    /<table class="grid" width="100%" align="center">([\s\S]*?)<\/table>/gi;
  let block: RegExpExecArray | null;
  while ((block = blocks.exec(html)) !== null) {
    const chunk = block[1] ?? '';
    if (!chunk.includes('class="avatar"')) continue;
    const user =
      /userpage\.php\?uid=(\d+)"[^>]*>([\s\S]*?)<\/a>/.exec(chunk);
    const author = stripTags(user?.[2] ?? '');
    if (!author) continue;
    const avatarRaw = firstMatch(
      chunk,
      /<img src="([^"]+)" class="avatar"/,
    );
    const avatar = avatarRaw.includes('/images/noavatar')
      ? ''
      : normalizeImageUrl(avatarRaw);
    const metaHtml =
      /<\/strong>([\s\S]*?)加入日期/.exec(chunk)?.[1] ?? '';
    const level = stripTags(metaHtml).split(' ')[0] ?? '';
    const contentHtml =
      /<hr\s*\/?>([\s\S]*?)<\/td>/i.exec(chunk)?.[1] ?? '';
    posts.push({
      floor: Number.parseInt(
        /(\d+)#/.exec(chunk)?.[1] ?? String(posts.length + 1),
        10,
      ) || posts.length + 1,
      author,
      uid: user?.[1] ?? '',
      level,
      joinedAt: stripTags(
        firstMatch(chunk, /加入日期：([^<]+)/),
      ),
      experience: stripTags(
        firstMatch(chunk, /经[^：]*验：([^<]+)/),
      ),
      points: stripTags(
        firstMatch(chunk, /积[^：]*分：([^<]+)/),
      ),
      avatar,
      postedAt: firstMatch(
        chunk,
        /(\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2})/,
      ),
      content: cleanPostContent(contentHtml),
    });
  }
  return { title, bookTitle, posts };
}
