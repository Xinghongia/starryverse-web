import { deriveSpadeContentKey } from '../crypto/spade.js';
import { FanqieError, errorMessage } from '../errors.js';
import type { FanqieClient } from '../upstream/client.js';
import { fanqieFetch, parseJson } from '../upstream/http.js';
import { decryptCencMp4 } from '../audio/cenc.js';
import { getCachedAudio, type CachedAudio } from '../audio/cache.js';
import {
  asArray,
  asObject,
  int,
  normalizeBookCard,
  str,
  type FanqieBookCard,
  type JsonObject,
} from './util.js';
import { searchNovels, type FanqieSearchItem } from './novel.js';

const HOST = 'https://api5-normal-sinfonlineb.fqnovel.com';
const TONES_PATH = '/reading/bookapi/audio/toneinfo/';
const PLAYINFO_PATH = '/reading/reader/audio/playinfo/';
const AUDIO_DETAIL_PATH = '/reading/bookapi/audio/detail/';
const TIMELINE_HOST = 'https://api-sinfonlinea.fanqiesdk.com';
const TIMELINE_PATH = '/api/novel/audio/speech/text/v1/';
const TIMEPOINT_PATH = '/reading/reader/audio/timepoint/';
const RANK_HOST = 'https://api.fanqiesdk.com';
const RANK_PATH = '/api/novel/channel/homepage/rank/rank_list/v2/';

/**
 * 听书接口对 app 版本/设备参数比书籍接口敏感：用 `reading724` 的
 * 7.2.4.32 参数请求 playinfo 会得到 200 空响应（和本机注册的
 * `com.dragon.read` 6.5.1.32 设备对不上）。这里沿用正文接口的
 * 6.5.1.32 参数，实测 tones/playinfo 都正常。
 */
const AUDIO_SUFFIX =
  '&aid=1967&app_name=novelapp&channel=xiaomi_1967_64&version_code=65132&version_name=6.5.1.32&device_platform=android&os=android&device_id={device_id}&iid={install_id}&ssmix=a&device_type=FRD-AL10&device_brand=honor&language=zh&os_api=28&os_version=9&manifest_version_code=65132&resolution=1080*1920&dpi=480&update_version_code=65132&pv_player=65132&ac=wifi&host_abi=arm64-v8a&dragon_device_type=phone&rom_version=FRD-AL10%2B8.0.0.556%28C00%29&compliance_status=0';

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

const toneCache = new TtlCache<FanqieAudioToneSet>(10 * 60_000);
const playinfoCache = new TtlCache<FanqieAudioStream>(4 * 60_000);
const audioHomeCache = new TtlCache<FanqieAudioHome>(10 * 60_000);
const rankCache = new TtlCache<FanqieAudioRankBoard>(3 * 60_000);
const timelineCache = new TtlCache<FanqieAudioTimeline>(10 * 60_000);
const timepointCache = new TtlCache<FanqieAudioTimepoint>(10 * 60_000);

export interface FanqieAudioTone {
  id: string;
  title: string;
  description: string;
  badge: string;
  iconUrl: string;
  isMultiTone: boolean;
  gender: number;
}

export interface FanqieAudioToneSet {
  genreType: number;
  hasFixedTone: boolean;
  relatedNovelId: string;
  relatedNovelTitle: string;
  /** 这本书关联的有声版（精确 ID，来自 book_infos）。 */
  audioBookIds: string[];
  recommendTone: string;
  ttsTones: FanqieAudioTone[];
  narratorTones: FanqieAudioTone[];
  offlineTones: FanqieAudioTone[];
}

export interface FanqieAudioStream {
  bookId: string;
  itemId: string;
  toneId: string;
  duration: number;
  size: number;
  mime: string;
  encrypted: boolean;
  /** 服务端内部使用，不返回给前端。 */
  url: string;
  backupUrl: string;
  keyHex: string;
}

export interface FanqieAudioHomeSection {
  id: string;
  title: string;
  books: FanqieSearchItem[];
}

export interface FanqieAudioHome {
  sections: FanqieAudioHomeSection[];
}

export interface FanqieAudioRankEntry extends FanqieBookCard {
  position: number;
}

export interface FanqieAudioRankBoard {
  type: number;
  title: string;
  entries: FanqieAudioRankEntry[];
  hasMore: boolean;
  nextOffset: number;
}

export interface FanqieAudioCue {
  startMs: number;
  text: string;
}

export interface FanqieAudioTimeline {
  cues: FanqieAudioCue[];
}

export interface FanqieAudioTimepointEntry {
  startTime: number;
  startPara: number;
  startOff: number;
  endPara: number;
  endOff: number;
}

export interface FanqieAudioTimepoint {
  novelBookId: string;
  novelItemId: string;
  novelItemTitle: string;
  entries: FanqieAudioTimepointEntry[];
}

function audioDetailData(payload: JsonObject): JsonObject | null {
  const data = asObject(payload.data) ?? payload;
  const nested = asObject(data.data);
  return nested ?? data;
}

function toneFromRaw(raw: unknown): FanqieAudioTone | null {
  const value = asObject(raw);
  if (!value) return null;
  const id = str(value.id);
  const title = str(value.title);
  if (!id && !title) return null;
  return {
    id,
    title,
    description: str(value.description),
    badge: str(value.badge),
    iconUrl: str(value.icon_url),
    isMultiTone: value.is_multi_tone === true,
    gender: int(value.tone_gender, 0),
  };
}

function toneList(raw: unknown): FanqieAudioTone[] {
  return asArray(raw)
    .map((entry) => toneFromRaw(entry))
    .filter((entry): entry is FanqieAudioTone => Boolean(entry));
}

function parseIdList(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.map((entry) => str(entry)).filter(Boolean);
  }
  const text = str(raw);
  if (!text) return [];
  // 上游把 ID 列表写成字符串形式的 JSON 数组，但 JSON.parse 会把 19 位
  // 数字转成 double 丢掉后几位；直接抽数字串才能保住精确 ID。
  return (text.match(/\d{1,24}/g) ?? []).filter(Boolean);
}

/**
 * 音色列表。
 *
 * `book_infos` 里的 book_id 是精确字符串；`relate_novel_bookid` 的数字
 * 版本会被 JSON 截断，所以优先用 `_str` 字段。
 */
export function normalizeAudioTones(
  payload: JsonObject,
  requestedBookId = '',
): FanqieAudioToneSet {
  const data = audioDetailData(payload) ?? {};
  const books = asArray(data.book_infos)
    .map((entry) => asObject(entry))
    .filter((entry): entry is JsonObject => Boolean(entry));
  const novelEntry =
    books.find(
      (entry) => str(entry.genre) !== '4' && str(entry.is_ebook) === '1',
    ) ?? null;
  const relatedNovelId =
    str(data.relate_novel_bookid_str) ||
    str(novelEntry?.book_id) ||
    str(data.relate_novel_bookid);
  const audioBookIds: string[] = [];
  const pushId = (id: string): void => {
    if (!id || id === requestedBookId || audioBookIds.includes(id)) return;
    audioBookIds.push(id);
  };
  for (const entry of books) {
    for (const id of parseIdList(entry.related_audio_bookids)) pushId(id);
  }
  for (const entry of books) {
    if (str(entry.genre) === '4' || str(entry.book_type) === '1') {
      pushId(str(entry.book_id));
    }
  }
  const genreType = int(data.req_book_genre_type, 0);
  const ttsTones = toneList(data.tts_tones);
  const narratorTones = toneList(data.audio_tones).map((tone) => {
    if (tone.id) return tone;
    const title = tone.title.replace(/^主播[:：]\s*/, '').replace(/\s+/g, '');
    const match = books.find((entry) => {
      const author = str(entry.author)
        .replace(/^主播[:：]\s*/, '')
        .replace(/\s+/g, '');
      return author === title;
    });
    return { ...tone, id: str(match?.book_id) };
  });
  const recommendRaw = int(data.recommend_tone, -1);
  const recommendTone =
    recommendRaw >= 0
      ? String(recommendRaw)
      : ttsTones.find((tone) => tone.isMultiTone)?.id || ttsTones[0]?.id || '';
  return {
    genreType,
    hasFixedTone: genreType === 1,
    relatedNovelId: relatedNovelId === requestedBookId ? '' : relatedNovelId,
    relatedNovelTitle: str(novelEntry?.book_name),
    audioBookIds,
    recommendTone,
    ttsTones,
    narratorTones: narratorTones.filter((tone) => Boolean(tone.id)),
    offlineTones: toneList(data.offline_tts_tones),
  };
}

export async function getAudioTones(
  client: FanqieClient,
  bookId: string,
): Promise<FanqieAudioToneSet> {
  const cached = toneCache.get(bookId);
  if (cached) return cached;
  const url = `${HOST}${TONES_PATH}?book_id=${encodeURIComponent(bookId)}&is_exempt=false&is_local_book=false${AUDIO_SUFFIX}`;
  const { data } = await client.json<JsonObject>(url);
  const result = normalizeAudioTones(data, bookId);
  toneCache.set(bookId, result);
  return result;
}

interface PlayinfoRow {
  row: JsonObject;
  model: JsonObject | null;
}

function playinfoRows(payload: JsonObject): PlayinfoRow[] {
  const body = payload;
  const direct = asArray(body.data);
  const nested = asObject(body.data);
  const rows = direct.length ? direct : asArray(nested?.data);
  return rows
    .map((entry) => asObject(entry))
    .filter((entry): entry is JsonObject => Boolean(entry))
    .map((row) => {
      let model: JsonObject | null = null;
      const raw = row.video_model;
      if (typeof raw === 'string' && raw.trim()) {
        try {
          model = asObject(JSON.parse(raw));
        } catch {
          model = null;
        }
      } else {
        model = asObject(raw);
      }
      return { row, model };
    });
}

function streamFromRow(
  row: JsonObject,
  model: JsonObject | null,
  bookId: string,
  itemId: string,
  toneId: string,
): FanqieAudioStream | null {
  const status = model ? int(model.status, 10) : 10;
  if (status !== 10) {
    const message = str(model?.message) || '音频资源暂不可用';
    throw new FanqieError(message, { code: 'audio_unavailable' });
  }
  const streams = asArray(model?.video_list);
  for (const entry of streams) {
    const stream = asObject(entry);
    if (!stream) continue;
    const encryption = asObject(stream.encrypt_info);
    const encrypted = encryption?.encrypt === true;
    let keyHex = '';
    if (encrypted) {
      const method = str(encryption?.encryption_method);
      if (method && method !== 'cenc-aes-ctr') continue;
      const key = deriveSpadeContentKey(str(encryption?.spade_a));
      if (!key) continue;
      keyHex = key.toString('hex');
    }
    const url = str(stream.main_url) || str(stream.backup_url);
    const backupUrl = str(stream.backup_url);
    if (!url) continue;
    const meta = asObject(stream.video_meta);
    return {
      bookId,
      itemId,
      toneId,
      duration:
        typeof model?.video_duration === 'number' &&
        Number.isFinite(model.video_duration)
          ? model.video_duration
          : 0,
      size: int(meta?.size, 0),
      mime: 'audio/mp4',
      encrypted,
      url,
      backupUrl,
      keyHex,
    };
  }
  // 老响应没有 video_model，直接给 main_url。
  const directUrl = str(row.main_url) || str(row.backup_url);
  if (directUrl) {
    return {
      bookId,
      itemId,
      toneId,
      duration: 0,
      size: 0,
      mime: 'audio/mp4',
      encrypted: false,
      url: directUrl,
      backupUrl: str(row.backup_url),
      keyHex: '',
    };
  }
  return null;
}

export async function getAudioStream(
  client: FanqieClient,
  bookId: string,
  itemId: string,
  toneId: string,
): Promise<FanqieAudioStream> {
  const cacheKey = `${bookId}:${itemId}:${toneId}`;
  const cached = playinfoCache.get(cacheKey);
  if (cached) return cached;
  const url = `${HOST}${PLAYINFO_PATH}?book_id=${encodeURIComponent(bookId)}&item_ids=${encodeURIComponent(itemId)}&tone_id=${encodeURIComponent(toneId)}&req_type=0&is_local_book=false${AUDIO_SUFFIX}`;
  const { data } = await client.json<JsonObject>(url);
  const rows = playinfoRows(data);
  if (!rows.length) {
    throw new FanqieError('音频资源暂不可用', { code: 'audio_unavailable' });
  }
  for (const { row, model } of rows) {
    const rowCode = int(row.code, 0);
    if (rowCode !== 0 && rowCode !== 200) {
      throw new FanqieError(str(row.message) || '音频资源暂不可用', {
        code: 'audio_unavailable',
      });
    }
    const stream = streamFromRow(row, model, bookId, itemId, toneId);
    if (stream) {
      playinfoCache.set(cacheKey, stream);
      return stream;
    }
  }
  throw new FanqieError('音频资源暂不可用', { code: 'audio_unavailable' });
}

async function fetchAudioBytes(stream: FanqieAudioStream): Promise<Buffer> {
  let lastError: unknown = null;
  for (const url of [stream.url, stream.backupUrl].filter(Boolean)) {
    try {
      const response = await fanqieFetch(url, {
        timeoutMs: 60_000,
        maxBytes: 96 * 1024 * 1024,
      });
      if (response.status !== 200) {
        lastError = new Error(`upstream HTTP ${response.status}`);
        continue;
      }
      if (!stream.encrypted) return response.body;
      if (!stream.keyHex) throw new Error('encrypted stream without key');
      return decryptCencMp4(response.body, Buffer.from(stream.keyHex, 'hex'));
    } catch (error) {
      lastError = error;
    }
  }
  throw new FanqieError(
    `音频下载失败：${lastError instanceof Error ? errorMessage(lastError) : '未知错误'}`,
    { code: 'audio_download_failed', status: 502, cause: lastError },
  );
}

/** 下载、解密并按章节缓存。 */
export async function getDecryptedAudio(
  client: FanqieClient,
  bookId: string,
  itemId: string,
  toneId: string,
): Promise<CachedAudio> {
  return getCachedAudio(bookId, itemId, toneId, async () => {
    const stream = await getAudioStream(client, bookId, itemId, toneId);
    return fetchAudioBytes(stream);
  });
}

/**
 * 听书详情（上游 audio detail v3）。
 *
 * 目前只用来补音色/关联原著；详情页本身仍走普通书籍详情接口。
 */
export async function getAudioDetail(
  client: FanqieClient,
  bookId: string,
): Promise<JsonObject> {
  const url = `${HOST}${AUDIO_DETAIL_PATH}?version=v3&book_id=${encodeURIComponent(bookId)}${AUDIO_SUFFIX}`;
  const { data } = await client.json<JsonObject>(url);
  return audioDetailData(data) ?? {};
}

/** 番茄畅听公开榜：side_type=17，type 1 男生听书榜、0 女生听书。 */
export async function getAudioRank(
  type: number,
  offset = 0,
): Promise<FanqieAudioRankBoard> {
  const sideType = type === 0 ? 0 : 1;
  const safeOffset = Math.max(0, Math.min(Math.trunc(offset), 10_000));
  const cacheKey = `${sideType}:${safeOffset}`;
  const cached = rankCache.get(cacheKey);
  if (cached) return cached;
  const params = new URLSearchParams({
    aid: '13',
    limit: '30',
    offset: String(safeOffset),
    side_type: '17',
    type: String(sideType),
  });
  const response = await fanqieFetch(
    `${RANK_HOST}${RANK_PATH}?${params.toString()}`,
    {
      headers: { 'user-agent': 'Mozilla/5.0' },
      timeoutMs: 20_000,
    },
  );
  if (response.status !== 200) {
    throw new FanqieError('听书榜暂时取不到', {
      code: 'audio_rank_failed',
      status: 502,
    });
  }
  const payload = parseJson<JsonObject>(response.body, 'audio rank');
  const board = normalizeAudioRank(payload, sideType, safeOffset);
  rankCache.set(cacheKey, board);
  return board;
}

export function normalizeAudioRank(
  payload: JsonObject,
  type: number,
  offset: number,
): FanqieAudioRankBoard {
  const sideType = type === 0 ? 0 : 1;
  const safeOffset = Math.max(0, Math.min(Math.trunc(offset), 10_000));
  const data = asObject(payload.data) ?? {};
  const entries: FanqieAudioRankEntry[] = [];
  for (const raw of asArray(data.result)) {
    const row = asObject(raw);
    if (!row) continue;
    if (str(row.genre) !== '4') continue;
    const card = normalizeBookCard(row);
    if (!card) continue;
    entries.push({
      ...card,
      isAudio: true,
      position: safeOffset + entries.length + 1,
    });
  }
  return {
    type: sideType,
    title: sideType === 1 ? '听书榜' : '女生听书',
    entries,
    hasMore: entries.length >= 30,
    nextOffset: safeOffset + entries.length,
  };
}

/**
 * 边听边读字幕：`[3025,0]<3025,0,0>对不起`，只取行首毫秒和正文。
 * 这个接口必须显式传 genre/tone_id，默认参数会返回 1301008。
 */
const TIMELINE_SUFFIX =
  '&device_platform=android&os=android&ssmix=a&aid=6589&app_name=gold_browser&version_code=150800&version_name=15.8.0&manifest_version_code=15800&update_version_code=158004&ab_group=94569,102754&ab_feature=94563,102749&resolution=1080*1920&dpi=480&device_type=FRD-AL10&device_brand=honor&language=zh&os_api=28&os_version=9&ac=wifi&current_launch_mode=enter_launch&pass_through=update64&recommend_switch=true&current_launch_mode_hot=enter_launch&is_db=0&today_first_launch_mode=enter_launch&dq_param=1&isTTWebViewHeifSupport=0&plugin=0&openlive_plugin_status=0&client_vid=13599182,15697199,13812938&rom_version=28&iid={install_id}&device_id={device_id}';

export async function getAudioTimeline(
  client: FanqieClient,
  itemId: string,
  toneId = '0',
  genre = 1,
): Promise<FanqieAudioTimeline> {
  const cacheKey = `${itemId}:${toneId}:${genre}`;
  const cached = timelineCache.get(cacheKey);
  if (cached) return cached;
  const url = `${TIMELINE_HOST}${TIMELINE_PATH}?item_id=${encodeURIComponent(itemId)}&genre=${genre}&tone_id=${encodeURIComponent(toneId)}${TIMELINE_SUFFIX}`;
  const { data } = await client.json<JsonObject>(url);
  const timeline = normalizeAudioTimeline(data);
  timelineCache.set(cacheKey, timeline);
  return timeline;
}

export function normalizeAudioTimeline(payload: JsonObject): FanqieAudioTimeline {
  const root = asObject(payload.data) ?? payload;
  const inner = asObject(root.data) ?? root;
  const text = str(inner.speech_text) || str(root.speech_text);
  const cues: FanqieAudioCue[] = [];
  if (text) {
    for (const line of text.split('\n')) {
      const match = /^\[(\d+),\d+\]<\d+,\d+,\d+>(.*)$/.exec(line.trim());
      if (!match) continue;
      const startMs = Number.parseInt(match[1] ?? '', 10);
      const cueText = (match[2] ?? '').trim();
      if (!Number.isFinite(startMs) || !cueText) continue;
      cues.push({ startMs, text: cueText });
    }
    cues.sort((left, right) => left.startMs - right.startMs);
  }
  return { cues };
}

/**
 * 真人讲书的音频时间 → 原著段落/字符偏移。
 * req_type=3 是实测唯一能给出可用偏移的类型。
 */
export async function getAudioTimepoint(
  client: FanqieClient,
  bookId: string,
  itemId: string,
  toneId = '0',
  reqType = 3,
): Promise<FanqieAudioTimepoint> {
  const type = reqType === 2 ? 2 : 3;
  const cacheKey = `${bookId}:${itemId}:${toneId}:${type}`;
  const cached = timepointCache.get(cacheKey);
  if (cached) return cached;
  const url = `${HOST}${TIMEPOINT_PATH}?book_id=${encodeURIComponent(bookId)}&item_id=${encodeURIComponent(itemId)}&tone_id=${encodeURIComponent(toneId)}&req_type=${type}${AUDIO_SUFFIX}`;
  const { data } = await client.json<JsonObject>(url);
  const timepoint = normalizeAudioTimepoint(data);
  timepointCache.set(cacheKey, timepoint);
  return timepoint;
}

export function normalizeAudioTimepoint(
  payload: JsonObject,
): FanqieAudioTimepoint {
  const root = asObject(payload.data) ?? payload;
  const match = asObject(root.para_match_data);
  const audioMatch = asObject(match?.audio_para_match_data);
  const novelBookId = audioMatch ? Object.keys(audioMatch)[0] ?? '' : '';
  const rows = asArray(audioMatch?.[novelBookId]);
  const itemIds = asObject(match?.item_ids)?.[novelBookId];
  const first = asObject(rows[0]);
  const entries: FanqieAudioTimepointEntry[] = [];
  for (const raw of rows) {
    const row = asObject(raw);
    if (!row) continue;
    entries.push({
      startTime: int(row.start_time, 0),
      startPara: int(row.start_para, 0),
      startOff: int(row.start_para_off, 0),
      endPara: int(row.end_para, 0),
      endOff: int(row.end_para_off, 0),
    });
  }
  entries.sort((left, right) => left.startTime - right.startTime);
  return {
    novelBookId,
    novelItemId:
      str(first?.item_id) ||
      str(asObject(itemIds)?.['0']) ||
      str(first?.item_id),
    novelItemTitle: str(first?.item_title),
    entries,
  };
}

const AUDIO_HOME_SEEDS = [
  { id: 'xuanhuan', title: '玄幻听书', query: '玄幻' },
  { id: 'dushi', title: '都市听书', query: '都市' },
  { id: 'chongsheng', title: '重生听书', query: '重生' },
  { id: 'xuanyi', title: '悬疑听书', query: '悬疑' },
] as const;

export async function getAudioHome(
  client: FanqieClient,
): Promise<FanqieAudioHome> {
  const cached = audioHomeCache.get('home');
  if (cached) return cached;
  const results = await Promise.allSettled(
    AUDIO_HOME_SEEDS.map(async (seed) => {
      const result = await searchNovels(client, seed.query, 0, 12, 2);
      const seen = new Set<string>();
      const books = result.items.filter((book) => {
        if (seen.has(book.id)) return false;
        seen.add(book.id);
        return true;
      });
      return { id: seed.id, title: seed.title, books };
    }),
  );
  const sections: FanqieAudioHomeSection[] = [];
  for (const result of results) {
    if (result.status === 'fulfilled' && result.value.books.length) {
      sections.push(result.value);
    }
  }
  if (!sections.length) {
    throw new FanqieError('听书推荐暂时取不到', {
      code: 'audio_home_empty',
      status: 502,
    });
  }
  const home = { sections };
  audioHomeCache.set('home', home);
  return home;
}
