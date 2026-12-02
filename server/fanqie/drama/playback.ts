/**
 * 短剧取流：V5 签名拿 video_model → 下载加密 MP4 → CENC 解密 →（可选）转 H.264。
 *
 * 浏览器不能自己解 CENC，Chrome 也大多不能解 HEVC；服务端把整集解密后落盘，
 * 有 ffmpeg 时再转一份 H.264，前端按 Range 播放。缓存按 vid+清晰度+编码分文件，
 * 默认上限 2GB，超出按最久未用清理。
 */

import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { fanqieConfig } from '../config.js';
import { FanqieError, errorMessage } from '../errors.js';
import { fanqieFetch } from '../upstream/http.js';
import { deriveSpadeContentKey } from '../crypto/spade.js';
import { decryptCencMp4 } from '../audio/cenc.js';
import { getPlaybackIdentity, refreshPlaybackIdentity, type PlaybackIdentity } from './identity.js';
import { signOfficial } from './v5/signer.js';

const PLAYER_HOSTS = [
  'https://api5-normal-sinfonlinea.fqnovel.com',
  'https://api5-normal-sinfonlineb.fqnovel.com',
];
const PLAYER_PATHS = [
  '/novel/player/multi_video_model/player/v1',
  '/novel/player/multi_video_model/preload/v1',
];
const UA =
  'com.phoenix.read/73932 (Linux; U; Android 12; zh_CN_#Hans; PGT-AN10; Build/V417IR;tt-ok/3.12.13.20)';
const CACHE_DIR = path.join(fanqieConfig.dataDir, 'drama-cache');
const MODEL_TTL_MS = 5 * 60_000;
const VIDEO_MAX_BYTES = 96 * 1024 * 1024;

export type DramaFormat = 'auto' | 'h264' | 'hevc';

export interface DramaRendition {
  url: string;
  backupUrl: string;
  definition: string;
  codec: string;
  width: number;
  height: number;
  size: number;
  bitrate: number;
  encrypted: boolean;
  spadeA: string;
  kid: string;
}

export interface DramaPlaybackModel {
  vid: string;
  duration: number;
  renditions: DramaRendition[];
  fetchedAt: number;
}

const modelCache = new Map<string, DramaPlaybackModel>();
const mediaInflight = new Map<string, Promise<CachedMedia>>();

/**
 * 同时最多准备几条视频（下载 + 解密 + ffmpeg）。刷剧页会连续换剧，
 * 不限制的话多个 ffmpeg 和整段 Buffer 叠在一起，内存会飙。
 */
const PREPARE_LIMIT = Math.max(
  1,
  Number.parseInt(process.env.FANQIE_DRAMA_PREPARE_CONCURRENCY ?? '', 10) ||
    2,
);
let activePrepare = 0;
const prepareQueue: Array<() => void> = [];

async function withPrepareSlot<T>(task: () => Promise<T>): Promise<T> {
  if (activePrepare >= PREPARE_LIMIT) {
    await new Promise<void>((resolve) => prepareQueue.push(resolve));
  }
  activePrepare += 1;
  try {
    return await task();
  } finally {
    activePrepare -= 1;
    const next = prepareQueue.shift();
    if (next) next();
  }
}

export interface CachedMedia {
  file: string;
  codec: 'h264' | 'hevc';
  width: number;
  height: number;
  definition: string;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function num(value: unknown, fallback = 0): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const parsed = Number.parseFloat(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

function str(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function normalizeRenditions(model: Record<string, unknown>): DramaRendition[] {
  const list = Array.isArray(model.video_list) ? model.video_list : [];
  const output: DramaRendition[] = [];
  for (const raw of list) {
    const entry = asRecord(raw);
    if (!entry) continue;
    const meta = asRecord(entry.video_meta) ?? {};
    const encrypt = asRecord(entry.encrypt_info) ?? {};
    const url = str(entry.main_url);
    if (!url) continue;
    output.push({
      url,
      backupUrl: str(entry.backup_url),
      definition: str(meta.definition) || '720p',
      codec: str(meta.codec_type) || 'unknown',
      width: num(meta.vwidth),
      height: num(meta.vheight),
      size: num(meta.size),
      bitrate: num(meta.bitrate),
      encrypted: encrypt.encrypt === true,
      spadeA: str(encrypt.spade_a),
      kid: str(encrypt.kid),
    });
  }
  const rank = (definition: string): number => {
    const parsed = Number.parseInt(definition, 10);
    return Number.isFinite(parsed) ? parsed : 0;
  };
  output.sort((left, right) => rank(left.definition) - rank(right.definition));
  return output;
}

async function fetchModelOnce(
  identity: PlaybackIdentity,
  vid: string,
  host: string,
  playerPath: string,
): Promise<DramaPlaybackModel | null> {
  const values = {
    aid: '8662',
    app_name: 'novelread',
    version_code: '74532',
    version_name: '7.4.5.32',
    manifest_version_code: '74532',
    channel: 'vivo_8662_64',
    device_platform: 'android',
    device_type: 'PGT-AN10',
    os_version: '12',
    update_version_code: '74532',
    iid: identity.installId,
    cdid: identity.cdid,
    device_id: identity.deviceId,
  };
  const body = gzipSync(
    Buffer.from(
      JSON.stringify({
        biz_param: {
          detail_page_version: 0,
          device_level: 1,
          disable_digg_stat: false,
          disable_video_relate_book: false,
          need_all_video_definition: true,
          need_mp4_align: false,
          use_os_player: false,
          use_server_dns: false,
          video_platform: 1024,
        },
        mixed_video_id_map: { '1004': [vid] },
        dr_scene: 'player',
      }),
    ),
  );
  const signed = signOfficial(values, body, Date.now()) as {
    query: string;
    headers: Record<string, string>;
  };
  const headers: Record<string, string> = {
    ...signed.headers,
    'user-agent': UA,
    accept: 'application/json',
    'content-type': 'application/json; charset=utf-8',
    'content-encoding': 'gzip',
  };
  const response = await fanqieFetch(`${host}${playerPath}?${signed.query}`, {
    method: 'POST',
    headers,
    body,
    timeoutMs: 20_000,
    maxBytes: 8 * 1024 * 1024,
  });
  if (!response.body.length) return null;
  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(response.body.toString('utf8')) as Record<string, unknown>;
  } catch {
    return null;
  }
  const data = asRecord(payload.data);
  if (!data) return null;
  const entry = asRecord(data[vid]) ?? data;
  const modelRaw = entry?.video_model;
  if (typeof modelRaw !== 'string' || !modelRaw) return null;
  let model: Record<string, unknown>;
  try {
    model = JSON.parse(modelRaw) as Record<string, unknown>;
  } catch {
    return null;
  }
  const renditions = normalizeRenditions(model);
  if (!renditions.length) return null;
  return {
    vid,
    duration: num(model.video_duration),
    renditions,
    fetchedAt: Date.now(),
  };
}

export async function getDramaPlaybackModel(vid: string): Promise<DramaPlaybackModel> {
  const cached = modelCache.get(vid);
  if (cached && cached.fetchedAt + MODEL_TTL_MS > Date.now()) return cached;

  let identity = await getPlaybackIdentity();
  for (let round = 0; round < 2; round += 1) {
    for (const host of PLAYER_HOSTS) {
      for (const playerPath of PLAYER_PATHS) {
        try {
          const model = await fetchModelOnce(identity, vid, host, playerPath);
          if (model) {
            modelCache.set(vid, model);
            return model;
          }
        } catch (error) {
          console.warn(
            `drama playback ${host}${playerPath} failed: ${errorMessage(error)}`,
          );
        }
      }
    }
    if (round === 0) identity = await refreshPlaybackIdentity();
  }
  throw new FanqieError('短剧取流暂时不可用', {
    status: 502,
    code: 'drama_playback_unavailable',
  });
}

function pickRendition(
  model: DramaPlaybackModel,
  quality: string,
): DramaRendition {
  const target = Number.parseInt(quality, 10);
  const usable = model.renditions.filter((entry) => entry.codec !== 'bytevc2');
  if (!usable.length) {
    throw new FanqieError('这一集只有 ByteVC2 编码，网页暂时不能播放', {
      status: 415,
      code: 'drama_bytevc2_unsupported',
    });
  }
  if (!Number.isFinite(target) || target <= 0) {
    return (
      usable.find((entry) => entry.definition === '720p') ??
      usable[Math.floor(usable.length / 2)] ??
      usable[0]!
    );
  }
  const exact = usable.find(
    (entry) => Number.parseInt(entry.definition, 10) === target,
  );
  if (exact) return exact;
  const higher = usable.find(
    (entry) => Number.parseInt(entry.definition, 10) > target,
  );
  return higher ?? usable[usable.length - 1]!;
}

let ffmpegChecked = false;
let ffmpegPath = '';

function findFfmpeg(): string {
  if (ffmpegChecked) return ffmpegPath;
  ffmpegChecked = true;
  ffmpegPath = process.env.FFMPEG_PATH?.trim() || 'ffmpeg';
  return ffmpegPath;
}

let ffmpegProbe: Promise<boolean> | null = null;

async function ffmpegAvailable(): Promise<boolean> {
  // 探测只做一次；之前每个播放请求都 spawn 一次 ffmpeg -version。
  ffmpegProbe ??= new Promise<boolean>((resolve) => {
    const child = spawn(findFfmpeg(), ['-version'], { windowsHide: true });
    child.on('error', () => resolve(false));
    child.on('exit', (code) => resolve(code === 0));
  });
  return ffmpegProbe;
}

function cacheLimitBytes(): number {
  const parsed = Number.parseInt(process.env.FANQIE_DRAMA_CACHE_MB ?? '', 10);
  const mb = Number.isFinite(parsed) && parsed > 0 ? parsed : 2048;
  return mb * 1024 * 1024;
}

const SAFE_VID = /^\d{1,32}$/;

function cacheFile(vid: string, definition: string, codec: string): string | null {
  if (!SAFE_VID.test(vid)) return null;
  const safeDefinition = definition.replace(/[^0-9a-zA-Zp]/g, '').slice(0, 12);
  return path.join(CACHE_DIR, `${vid}-${safeDefinition || 'auto'}-${codec}.mp4`);
}

async function fileExists(file: string): Promise<boolean> {
  try {
    const stat = await fs.stat(file);
    return stat.isFile() && stat.size > 0;
  } catch {
    return false;
  }
}

async function writeAtomic(file: string, data: Buffer): Promise<void> {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const temp = `${file}.tmp-${process.pid}-${Math.random().toString(36).slice(2, 8)}`;
  await fs.writeFile(temp, data);
  await fs.rename(temp, file);
}

async function pruneCache(): Promise<void> {
  const limit = cacheLimitBytes();
  const files: Array<{ file: string; size: number; mtime: number }> = [];
  let total = 0;
  try {
    const entries = await fs.readdir(CACHE_DIR, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isFile() || !entry.name.endsWith('.mp4')) continue;
      const full = path.join(CACHE_DIR, entry.name);
      try {
        const stat = await fs.stat(full);
        files.push({ file: full, size: stat.size, mtime: stat.mtimeMs });
        total += stat.size;
      } catch {
        // 文件刚被别的清理任务删掉。
      }
    }
  } catch {
    return;
  }
  if (total <= limit) return;
  files.sort((left, right) => left.mtime - right.mtime);
  for (const entry of files) {
    if (total <= limit) break;
    try {
      await fs.unlink(entry.file);
      total -= entry.size;
    } catch {
      // 忽略删除失败，下次再清。
    }
  }
}

function contentKeyOf(rendition: DramaRendition): Buffer {
  const key = deriveSpadeContentKey(rendition.spadeA);
  if (!key) {
    throw new FanqieError('这一集缺少解密密钥', {
      status: 502,
      code: 'drama_key_missing',
    });
  }
  return key;
}

async function downloadRendition(rendition: DramaRendition): Promise<Buffer> {
  const urls = [rendition.url, rendition.backupUrl].filter(Boolean);
  let lastError: unknown = null;
  for (const url of urls) {
    try {
      const response = await fanqieFetch(url, {
        headers: { 'user-agent': UA },
        timeoutMs: 60_000,
        maxBytes: VIDEO_MAX_BYTES,
      });
      if (response.status !== 200 || !response.body.length) {
        lastError = new Error(`video CDN HTTP ${response.status}`);
        continue;
      }
      return response.body;
    } catch (error) {
      lastError = error;
    }
  }
  throw new FanqieError(
    `短剧视频下载失败：${lastError instanceof Error ? lastError.message : 'unknown'}`,
    { status: 502, code: 'drama_download_failed' },
  );
}

async function transcodeToH264(
  source: string,
  output: string,
): Promise<void> {
  const binary = findFfmpeg();
  const temp = `${output}.tmp-${process.pid}-${Math.random().toString(36).slice(2, 8)}.mp4`;
  await fs.mkdir(path.dirname(output), { recursive: true });
  await new Promise<void>((resolve, reject) => {
    const child = spawn(
      binary,
      [
        '-hide_banner',
        '-loglevel',
        'error',
        '-y',
        '-i',
        source,
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-crf',
        '24',
        '-c:a',
        'aac',
        '-b:a',
        '96k',
        '-movflags',
        '+faststart',
        temp,
      ],
      { windowsHide: true },
    );
    let stderr = '';
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8');
      if (stderr.length > 4000) stderr = stderr.slice(-4000);
    });
    child.on('error', reject);
    child.on('exit', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`ffmpeg exit ${code}: ${stderr.slice(-500)}`));
    });
  });
  await fs.rename(temp, output);
}

async function ensureHevcFile(
  vid: string,
  rendition: DramaRendition,
): Promise<CachedMedia> {
  const file = cacheFile(vid, rendition.definition, 'hevc');
  if (!file) throw new Error('invalid drama cache key');
  if (await fileExists(file)) {
    return {
      file,
      codec: 'hevc',
      width: rendition.width,
      height: rendition.height,
      definition: rendition.definition,
    };
  }
  const started = Date.now();
  const encrypted = await downloadRendition(rendition);
  const downloadedAt = Date.now();
  let data = encrypted;
  if (rendition.encrypted) {
    data = decryptCencMp4(encrypted, contentKeyOf(rendition));
  }
  await writeAtomic(file, data);
  console.info(
    `drama source vid=${vid} q=${rendition.definition} download=${downloadedAt - started}ms decrypt=${Date.now() - downloadedAt}ms size=${data.length}B`,
  );
  void pruneCache().catch((error: unknown) => {
    console.warn(`drama cache prune failed: ${errorMessage(error)}`);
  });
  return {
    file,
    codec: 'hevc',
    width: rendition.width,
    height: rendition.height,
    definition: rendition.definition,
  };
}

async function resolveMedia(
  vid: string,
  quality: string,
  format: DramaFormat,
): Promise<CachedMedia> {
  const started = Date.now();
  const model = await getDramaPlaybackModel(vid);
  const modelAt = Date.now();
  const rendition = pickRendition(model, quality);
  if (rendition.codec === 'h264') {
    const file = cacheFile(vid, rendition.definition, 'h264');
    if (!file) throw new Error('invalid drama cache key');
    if (!(await fileExists(file))) {
      const data = await downloadRendition(rendition);
      const decrypted = rendition.encrypted
        ? decryptCencMp4(data, contentKeyOf(rendition))
        : data;
      await writeAtomic(file, decrypted);
    }
    return {
      file,
      codec: 'h264',
      width: rendition.width,
      height: rendition.height,
      definition: rendition.definition,
    };
  }

  const hevc = await ensureHevcFile(vid, rendition);
  if (format === 'hevc') return hevc;
  const wantsH264 = format === 'h264' || format === 'auto';
  if (!wantsH264) return hevc;
  if (!(await ffmpegAvailable())) return hevc;
  const h264File = cacheFile(vid, rendition.definition, 'h264');
  if (!h264File) return hevc;
  if (await fileExists(h264File)) {
    console.info(
      `drama prepare vid=${vid} q=${rendition.definition} fmt=${format} cache=hit total=${Date.now() - started}ms`,
    );
    return {
      file: h264File,
      codec: 'h264',
      width: rendition.width,
      height: rendition.height,
      definition: rendition.definition,
    };
  }
  const encodeStarted = Date.now();
  try {
    await transcodeToH264(hevc.file, h264File);
    void pruneCache().catch((error: unknown) => {
      console.warn(`drama cache prune failed: ${errorMessage(error)}`);
    });
    console.info(
      `drama prepare vid=${vid} q=${rendition.definition} fmt=${format} model=${modelAt - started}ms encode=${Date.now() - encodeStarted}ms total=${Date.now() - started}ms`,
    );
    return {
      file: h264File,
      codec: 'h264',
      width: rendition.width,
      height: rendition.height,
      definition: rendition.definition,
    };
  } catch (error) {
    console.warn(`drama transcode failed: ${errorMessage(error)}`);
    return hevc;
  }
}

export async function getDramaMedia(
  vid: string,
  quality: string,
  format: DramaFormat,
): Promise<CachedMedia> {
  const key = `${vid}:${quality}:${format}`;
  const existing = mediaInflight.get(key);
  if (existing) return existing;
  const task = withPrepareSlot(() => resolveMedia(vid, quality, format));
  mediaInflight.set(key, task);
  try {
    return await task;
  } finally {
    mediaInflight.delete(key);
  }
}

export async function dramaPlaybackCapabilities(): Promise<{
  ffmpeg: boolean;
}> {
  return { ffmpeg: await ffmpegAvailable() };
}

/** 后台预热：用户还没点播放时先把模型、下载、解密、转码跑起来。 */
export function warmDramaMedia(
  vid: string,
  quality: string,
  format: DramaFormat,
): void {
  if (mediaInflight.has(`${vid}:${quality}:${format}`)) return;
  void getDramaMedia(vid, quality, format).catch((error: unknown) => {
    console.warn(`drama warm vid=${vid} failed: ${errorMessage(error)}`);
  });
}
