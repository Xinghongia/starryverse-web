import {
  aesCbcDecrypt,
  base64ToBytes,
  goQueryEscape,
  maybeGunzip,
  pkcs7Unpad,
} from '../crypto/bytes.js';
import { FanqieError, errorMessage } from '../errors.js';
import type { FanqieClient } from '../upstream/client.js';
import {
  asArray,
  asObject,
  cleanAuthorName,
  int,
  isAudioBook,
  splitTags,
  str,
  type JsonObject,
} from './util.js';

const HOST = 'https://api5-normal-sinfonlineb.fqnovel.com';
const DETAIL_PATH = '/reading/bookapi/detail/v';
const DIRECTORY_PATH = '/reading/bookapi/directory/all_items/v';
const CONTENT_URL =
  'https://reading.snssdk.com/reading/reader/full/v/';
const BATCH_URL =
  'https://api5-normal-sinfonlineb.fqnovel.com/reading/reader/batch_full/v';
const SEARCH_PATH = '/reading/bookapi/search/tab/v';
const DIRECTORY_SUFFIX =
  '&book_info_md5=&need_version=true&device_id={device_id}&ac=wifi&channel=xiaomi_1967_64&aid=1967&app_name=novelapp&version_code=65132&version_name=6.5.1.32&device_platform=android&os=android&ssmix=a&device_type=FRD-AL10&device_brand=honor&language=zh&os_api=28&os_version=9&manifest_version_code=65132&resolution=1080*1920&dpi=480&update_version_code=65132&pv_player=65132&=&need_personal_recommend=1&player_so_load=1&is_android_pad_screen=0&host_abi=arm64-v8a&dragon_device_type=phone&rom_version=FRD-AL10+8.0.0.556%28C00%29&compliance_status=0';
const DETAIL_SUFFIX =
  '&aid=1967&app_name=novelapp&channel=xiaomi_1967_64&version_code=65132&version_name=6.5.1.32&device_platform=android&os=android&device_id={device_id}&iid={install_id}&ssmix=a&device_type=FRD-AL10&device_brand=honor&language=zh&os_api=28&os_version=9&manifest_version_code=65132&resolution=1080*1920&dpi=480&update_version_code=65132&pv_player=65132&ac=wifi&host_abi=arm64-v8a&dragon_device_type=phone&rom_version=FRD-AL10%2B8.0.0.556%28C00%29&compliance_status=0';
const SEARCH_SUFFIX =
  '&tab_name=store&pad_column_cover=0&is_first_enter_search=false&iid={install_id}&device_id={device_id}&ac=wifi&channel=xiaomi_1967_64&aid=1967&app_name=novelapp&version_code=65132&version_name=6.5.1.32&device_platform=android&os=android&ssmix=a&device_type=FRD-AL10&device_brand=honor&language=zh&os_api=28&os_version=9&manifest_version_code=65132&resolution=1080%2A1920&dpi=480&update_version_code=65132&pv_player=65132&gender=2&need_personal_recommend=1&player_so_load=1&is_android_pad_screen=0&host_abi=arm64-v8a&dragon_device_type=phone&rom_version=FRD-AL10%2B8.0.0.556%28C00%29&compliance_status=0';
const BROWSER_UA = 'Mozilla/5.0 (Linux; Android 13)';

export interface FanqieBookDetail {
  bookId: string;
  title: string;
  author: string;
  authorId: string;
  authorAvatar: string;
  abstract: string;
  cover: string;
  category: string;
  creationStatus: number;
  wordNumber: number;
  serialCount: number;
  readCount: string;
  score: string;
  tags: string[];
  lastChapterTitle: string;
  subInfo: string;
  /** 番茄畅听听书条目；作者和字数会尽量从关联原作补齐。 */
  isAudio: boolean;
  /** 听书条目关联的原作 book_id。 */
  originalBookId: string;
}

export interface FanqieChapter {
  id: string;
  title: string;
  volume: string;
  index: number;
  version: string;
}

export interface FanqieDirectory {
  bookId: string;
  title: string;
  author: string;
  cover: string;
  abstract: string;
  chapters: FanqieChapter[];
  volumes: string[];
}

export interface FanqieChapterParagraph {
  /** 上游 HTML 的 `p[idx]`；没有 idx 时按出现顺序补。 */
  index: number;
  text: string;
}

export interface FanqieChapterContent {
  id: string;
  title: string;
  text: string;
  paragraphs: FanqieChapterParagraph[];
  source: 'content' | 'batch';
}

export interface FanqieSearchItem {
  id: string;
  title: string;
  author: string;
  cover: string;
  abstract: string;
  category: string;
  wordNumber: number;
  creationStatus: number;
  score: string;
  isAudio: boolean;
}

export interface FanqieSearchResult {
  query: string;
  tabTitle: string;
  items: FanqieSearchItem[];
  hasMore: boolean;
  nextOffset: number | null;
}

function detailData(payload: JsonObject): JsonObject | null {
  const data = asObject(payload.data) ?? payload;
  const nested = asObject(data.data);
  return nested ?? data;
}

export function normalizeBookDetail(payload: JsonObject): FanqieBookDetail {
  const data = detailData(payload);
  if (!data) {
    return {
      bookId: '',
      title: '',
      author: '',
      authorId: '',
      authorAvatar: '',
      abstract: '',
      cover: '',
      category: '',
      creationStatus: -1,
      wordNumber: 0,
      serialCount: 0,
      readCount: '',
      score: '',
      tags: [],
      lastChapterTitle: '',
      subInfo: '',
      isAudio: false,
      originalBookId: '',
    };
  }
  const author = asObject(data.author_info);
  const tags = splitTags(data.tags);
  const category = str(data.category) || tags[0] || '';
  const rawAuthor = str(author?.user_name) || str(data.author);
  return {
    bookId: str(data.book_id),
    title: str(data.book_name) || str(data.title),
    author: cleanAuthorName(str(data.original_author) || rawAuthor),
    authorId: str(author?.user_id),
    authorAvatar: str(author?.user_avatar),
    abstract: str(data.abstract) || str(data.book_abstract),
    cover:
      str(data.detail_page_thumb_url) ||
      str(data.thumb_url) ||
      str(data.cover),
    category,
    creationStatus: int(data.creation_status, -1),
    wordNumber: int(data.word_number) || int(data.word_count),
    serialCount: int(data.serial_count, int(data.content_chapter_number)),
    readCount: str(data.read_count),
    score: str(data.score),
    tags,
    lastChapterTitle:
      str(data.last_chapter_title) || str(data.last_chapter_title_text),
    subInfo: str(data.sub_info),
    isAudio: isAudioBook(data, rawAuthor),
    originalBookId: str(data.related_novel_bookid),
  };
}

function chapterId(entry: JsonObject): string {
  for (const key of [
    'itemId',
    'item_id',
    'chapter_id',
    'item_ids',
    'id',
    'chapterId',
  ]) {
    const value = str(entry[key]);
    if (value && value !== '0') return value;
  }
  return '';
}

function chapterTitle(entry: JsonObject, index: number): string {
  for (const key of ['title', 'chapter_title', 'name', 'item_title']) {
    const value = str(entry[key]);
    if (value) return value;
  }
  return `第${index + 1}章`;
}

function pushChapter(
  output: FanqieChapter[],
  entry: unknown,
  volume: string,
): void {
  const object = asObject(entry);
  if (!object) return;
  const id = chapterId(object);
  if (!id) return;
  output.push({
    id,
    title: chapterTitle(object, output.length),
    volume,
    index: output.length,
    version: str(object.version) || str(object.item_version),
  });
}

function extractChapters(payload: JsonObject): FanqieChapter[] {
  const root = asObject(payload.data) ?? payload;
  const data = asObject(root.data) ?? root;
  const output: FanqieChapter[] = [];

  const volumeList =
    asArray(data.chapterListWithVolume).length > 0
      ? asArray(data.chapterListWithVolume)
      : asArray(data.chapter_list_with_volume);
  if (volumeList.length) {
    for (const volumeEntry of volumeList) {
      const volumeObject = asObject(volumeEntry);
      if (!volumeObject) {
        pushChapter(output, volumeEntry, '');
        continue;
      }
      const volumeName =
        str(volumeObject.volume_name) || str(volumeObject.volumeName);
      const chapters =
        asArray(volumeObject.chapterList).length > 0
          ? asArray(volumeObject.chapterList)
          : asArray(volumeObject.chapter_list);
      if (chapters.length) {
        for (const chapter of chapters) {
          pushChapter(output, chapter, volumeName);
        }
      } else if (chapterId(volumeObject)) {
        pushChapter(output, volumeObject, volumeName);
      }
    }
  }

  if (!output.length) {
    for (const key of [
      'item_data_list',
      'item_list',
      'chapterList',
      'chapter_list',
      'lists',
    ]) {
      const list = asArray(data[key]);
      if (!list.length) continue;
      for (const entry of list) pushChapter(output, entry, '');
      if (output.length) break;
    }
  }

  if (!output.length && Array.isArray(root)) {
    for (const entry of root) pushChapter(output, entry, '');
  }

  return output;
}

function extractBookInfo(payload: JsonObject): JsonObject | null {
  const root = asObject(payload.data) ?? payload;
  const data = asObject(root.data) ?? root;
  return (
    asObject(data.book_info) ??
    asObject(data.bookInfo) ??
    asObject(root.book_info) ??
    null
  );
}

export function normalizeDirectory(
  payload: JsonObject,
  fallbackBookId: string,
): FanqieDirectory {
  const info = extractBookInfo(payload);
  const chapters = extractChapters(payload);
  const volumes = [...new Set(chapters.map((chapter) => chapter.volume).filter(Boolean))];
  return {
    bookId: str(info?.book_id) || fallbackBookId,
    title: str(info?.book_name) || str(info?.title),
    author: cleanAuthorName(
      str(info?.original_author) ||
        str(info?.author) ||
        str(asObject(info?.author_info)?.user_name),
    ),
    cover: str(info?.thumb_url) || str(info?.cover),
    abstract: str(info?.abstract),
    chapters,
    volumes,
  };
}

function decryptContent(
  encryptedBase64: string,
  secretKeyHex: string,
): string {
  const raw = base64ToBytes(encryptedBase64);
  if (raw.length < 16) throw new Error('content too short');
  const key = Buffer.from(secretKeyHex, 'hex');
  if (key.length !== 16) throw new Error('bad secret key');
  const iv = raw.subarray(0, 16);
  const ciphertext = raw.subarray(16);
  if (ciphertext.length % 16 !== 0) {
    throw new Error('content not block aligned');
  }
  const plaintext = pkcs7Unpad(
    aesCbcDecrypt(ciphertext, key, iv),
    16,
    false,
  );
  return maybeGunzip(plaintext).toString('utf8');
}

/**
 * 番茄正文里偶尔夹带站内注释，例如有声书占位：
 * `{!-- PGC_VOICE: {...} --}`。它不是正文，直接丢掉。
 */
function stripNovelComments(input: string): string {
  return input
    .replace(/\{!--[\s\S]*?--\}/g, '')
    .replace(/<!--[\s\S]*?-->/g, '');
}

/**
 * 有声书章节会在开头重复「第N集，」分段标记。
 * 只去掉正文最前面的一个，正文中间正常的“第一集”不动。
 */
function stripEpisodePrefix(input: string): string {
  return input.replace(
    /^第\s*[0-9０-９零〇一二三四五六七八九十百千万两]+\s*集\s*[，,、。：:；;·\-\s]*/u,
    '',
  );
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&#(\d+);/g, (_, dec: string) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'");
}

function paragraphHtmlToText(inner: string): string {
  return decodeHtmlEntities(
    inner
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<[^>]+>/g, ''),
  )
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * 保留上游段落编号：段评接口用 `para_index` 定位，不能按清洗后的行号猜。
 * 有 `<p idx="N">` 时直接用 N；没有 idx 的段落按出现顺序补。
 */
export function parseNovelParagraphs(input: string): FanqieChapterParagraph[] {
  const html = stripNovelComments(input);
  const output: FanqieChapterParagraph[] = [];
  const pattern = /<p\b([^>]*)>([\s\S]*?)<\/p\s*>/gi;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(html)) !== null) {
    const attrs = match[1] ?? '';
    const idx = /(?:^|\s)idx\s*=\s*["']?(\d+)["']?/i.exec(attrs);
    const index = idx ? Number.parseInt(idx[1]!, 10) : output.length;
    const text = paragraphHtmlToText(match[2] ?? '');
    if (text) output.push({ index, text });
  }
  if (output.length > 0) {
    const first = output[0]!;
    const stripped = stripEpisodePrefix(first.text);
    if (stripped !== first.text) output[0] = { ...first, text: stripped };
    return output;
  }
  return cleanNovelHtml(input)
    .split(/\n+/)
    .map((text) => text.trim())
    .filter(Boolean)
    .map((text, index) => ({ index, text }));
}

export function cleanNovelHtml(input: string): string {
  let text = stripNovelComments(input)
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p\s*>/gi, '\n')
    .replace(/<p[^>]*>/gi, '')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'");
  text = text.replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n');
  return stripEpisodePrefix(text.trim()).trimStart();
}

function chapterContentFromHtml(
  id: string,
  title: string,
  html: string,
  source: FanqieChapterContent['source'],
): FanqieChapterContent {
  const paragraphs = parseNovelParagraphs(html);
  return {
    id,
    title,
    text: paragraphs.map((paragraph) => paragraph.text).join('\n\n'),
    paragraphs,
    source,
  };
}

/**
 * 上游对“被风控/失效”的设备会返回 `crypt_status: 2` + `content: "Invalid"`。
 * 搜索和详情仍正常，只有正文不可读；换一个新设备即可恢复。
 */
function contentNeedsNewDevice(root: JsonObject | null): boolean {
  if (!root) return false;
  return int(root.crypt_status, 0) === 2 || str(root.content) === 'Invalid';
}

async function replaceContentDevice(
  client: FanqieClient,
  deviceId: string,
  chapterIdValue: string,
): Promise<boolean> {
  try {
    await client.replaceDevice(deviceId);
    console.warn(
      `fanqie chapter ${chapterIdValue} device ${deviceId} cannot read content, replaced`,
    );
    return true;
  } catch (error) {
    console.warn(
      `fanqie chapter ${chapterIdValue} device replacement failed: ${errorMessage(error)}`,
    );
    return false;
  }
}

/**
 * 备用正文：批量正文接口。
 *
 * `novelfm-hl.snssdk.com/novelfm/playerapi/full/mget/v1` 目前对任何版本参数
 * 都返回 code 6000「当前版本不安全」，已不可用；`batch_full` 仍正常，且和
 * 单章接口一样用设备 `secret_key` 解密。
 */
async function batchChapter(
  client: FanqieClient,
  chapterIdValue: string,
): Promise<FanqieChapterContent> {
  const url = `${BATCH_URL}?aid=1967&app_name=novelapp&channel=0&device_platform=android&device_id={device_id}&device_type=Honor10&os_version=0&version_code=66.9&book_id=0&item_ids=${goQueryEscape(chapterIdValue)}&novel_text_type=1&req_type=1`;
  const first = await client.json<JsonObject>(url, {
    headers: { 'user-agent': BROWSER_UA },
  });
  let data = first.data;
  let device = first.device;
  let root = asObject(data.data) ?? data;
  let entry =
    asObject(root[chapterIdValue]) ??
    asObject(asArray(root)[0]) ??
    asObject(root);
  if (entry && contentNeedsNewDevice(entry)) {
    if (await replaceContentDevice(client, device.deviceId, chapterIdValue)) {
      const retry = await client.json<JsonObject>(url, {
        headers: { 'user-agent': BROWSER_UA },
      });
      data = retry.data;
      device = retry.device;
      root = asObject(data.data) ?? data;
      entry =
        asObject(root[chapterIdValue]) ??
        asObject(asArray(root)[0]) ??
        asObject(root);
    }
  }
  if (!entry) {
    throw new FanqieError('batch chapter returned no item', {
      code: 'chapter_missing',
    });
  }
  const encrypted = str(entry.content);
  if (!encrypted || encrypted === 'Invalid') {
    throw new FanqieError('batch chapter returned no content', {
      code: 'chapter_missing',
    });
  }
  const plaintext = decryptContent(encrypted, device.secretKey);
  return chapterContentFromHtml(
    chapterIdValue,
    str(entry.title) || str(entry.chapter_title),
    plaintext,
    'batch',
  );
}

export async function getChapterContent(
  client: FanqieClient,
  chapterIdValue: string,
): Promise<FanqieChapterContent> {
  const url = `${CONTENT_URL}?aid=1967&app_name=novelapp&channel=0&device_platform=android&device_id={device_id}&device_type=Honor10&item_id=${goQueryEscape(chapterIdValue)}&os_version=0&version_code=66.9`;
  try {
    const first = await client.json<JsonObject>(url);
    let data = first.data;
    let device = first.device;
    let root = asObject(data.data) ?? data;
    if (contentNeedsNewDevice(root)) {
      if (await replaceContentDevice(client, device.deviceId, chapterIdValue)) {
        const retry = await client.json<JsonObject>(url);
        data = retry.data;
        device = retry.device;
        root = asObject(data.data) ?? data;
      }
    }
    const encrypted = str(root.content);
    if (encrypted && encrypted !== 'Invalid') {
      const plaintext = decryptContent(encrypted, device.secretKey);
      return chapterContentFromHtml(
        chapterIdValue,
        str(root.title) || str(root.chapter_title),
        plaintext,
        'content',
      );
    }
  } catch (error) {
    console.warn(
      `fanqie chapter ${chapterIdValue} content failed: ${errorMessage(error)}`,
    );
  }
  try {
    return await batchChapter(client, chapterIdValue);
  } catch (error) {
    console.warn(
      `fanqie chapter ${chapterIdValue} batch failed: ${errorMessage(error)}`,
    );
    throw new FanqieError('这一章的正文暂时取不到，请稍后再试', {
      status: 502,
      code: 'chapter_unavailable',
      cause: error,
    });
  }
}

async function fetchBookDetail(
  client: FanqieClient,
  bookId: string,
): Promise<FanqieBookDetail> {
  const url = `${HOST}${DETAIL_PATH}?book_id=${goQueryEscape(bookId)}${DETAIL_SUFFIX}`;
  const { data } = await client.json<JsonObject>(url);
  return normalizeBookDetail(data);
}

/**
 * 番茄畅听的听书条目本身没有 word_number，作者写成「原作者（主播：…）」。
 * 详情页再用关联原作补作者和字数；失败不影响听书本身可读。
 */
export async function getBookDetail(
  client: FanqieClient,
  bookId: string,
): Promise<FanqieBookDetail> {
  const detail = await fetchBookDetail(client, bookId);
  if (
    !detail.isAudio ||
    detail.wordNumber > 0 ||
    !detail.originalBookId ||
    detail.originalBookId === bookId
  ) {
    return detail;
  }
  try {
    const original = await fetchBookDetail(client, detail.originalBookId);
    return {
      ...detail,
      author: original.author || detail.author,
      authorId: original.authorId || detail.authorId,
      authorAvatar: original.authorAvatar || detail.authorAvatar,
      wordNumber: original.wordNumber || detail.wordNumber,
      originalBookId: original.bookId || detail.originalBookId,
    };
  } catch (error) {
    console.warn(
      `fanqie audio ${bookId} related novel ${detail.originalBookId} failed: ${errorMessage(error)}`,
    );
    return detail;
  }
}

export async function getDirectory(
  client: FanqieClient,
  bookId: string,
): Promise<FanqieDirectory> {
  const url = `${HOST}${DIRECTORY_PATH}?book_type=0&item_data_list_md5=&catalog_data_md5=&book_id=${goQueryEscape(bookId)}${DIRECTORY_SUFFIX}`;
  const { data } = await client.json<JsonObject>(url, {
    headers: { 'user-agent': BROWSER_UA },
  });
  return normalizeDirectory(data, bookId);
}

function searchItemsFromTab(tab: JsonObject): FanqieSearchItem[] {
  const output: FanqieSearchItem[] = [];
  const seen = new Set<string>();
  const add = (value: JsonObject): void => {
    const id = str(value.book_id) || str(value.id) || str(value.item_id);
    const title =
      str(value.book_name) || str(value.title) || str(value.name);
    if (!id || !title || seen.has(id)) return;
    seen.add(id);
    const rawAuthor =
      str(value.author) || str(asObject(value.author_info)?.user_name);
    output.push({
      id,
      title,
      author: cleanAuthorName(str(value.original_author) || rawAuthor),
      cover:
        str(value.thumb_url) ||
        str(value.cover) ||
        str(value.cover_url) ||
        str(value.poster),
      abstract: str(value.abstract) || str(value.book_abstract),
      category: splitTags(value.category)[0] || '',
      wordNumber: int(value.word_number) || int(value.word_count),
      creationStatus: int(value.creation_status, -1),
      score: str(value.score),
      isAudio: isAudioBook(value, rawAuthor),
    });
  };

  for (const entry of asArray(tab.data)) {
    const item = asObject(entry);
    if (!item) continue;
    const books = asArray(item.book_data);
    if (books.length) {
      for (const book of books) {
        const object = asObject(book);
        if (object) add({ ...item, ...object });
      }
    } else {
      add(item);
    }
  }
  return output;
}

/** 原始搜索页签，供短剧搜索等需要自己解析 `video_data` 的调用方使用。 */
export async function searchTabRaw(
  client: FanqieClient,
  query: string,
  offset = 0,
  count = 10,
  tabType = 1,
): Promise<JsonObject> {
  const passback = String(offset);
  const url = `${HOST}${SEARCH_PATH}?bookshelf_search_plan=4&offset=${offset}&user_is_login=1&bookstore_tab=2&passback=${goQueryEscape(passback)}&query=${goQueryEscape(query)}&count=${count}&search_source=1&clicked_content=search_history&use_lynx=false&use_correct=true&tab_type=${tabType}${SEARCH_SUFFIX}`;
  const { data } = await client.json<JsonObject>(url);
  return asObject(data.data) ?? data;
}

export async function searchNovels(
  client: FanqieClient,
  query: string,
  offset = 0,
  count = 10,
  tabType = 1,
): Promise<FanqieSearchResult> {
  const root = await searchTabRaw(client, query, offset, count, tabType);
  const tabs = asArray(root.search_tabs)
    .map((entry) => asObject(entry))
    .filter((entry): entry is JsonObject => Boolean(entry));
  const selected =
    tabs.find((tab) => int(tab.tab_type, -1) === tabType) ??
    tabs.find((tab) => str(tab.title) === '书籍') ??
    tabs.find((tab) => str(tab.title) === '综合') ??
    tabs[0];
  if (!selected) {
    return {
      query,
      tabTitle: '',
      items: [],
      hasMore: false,
      nextOffset: null,
    };
  }
  const items = searchItemsFromTab(selected);
  const nextOffsetRaw = selected.next_offset;
  const nextOffset =
    typeof nextOffsetRaw === 'number'
      ? nextOffsetRaw
      : typeof nextOffsetRaw === 'string' && nextOffsetRaw.trim()
        ? Number.parseInt(nextOffsetRaw, 10)
        : null;
  return {
    query,
    tabTitle: str(selected.title),
    items,
    hasMore: selected.has_more === true || Boolean(nextOffset),
    nextOffset: Number.isFinite(nextOffset) ? nextOffset : null,
  };
}
