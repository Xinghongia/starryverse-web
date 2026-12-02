/**
 * 短剧取流用的匿名播放设备。
 *
 * 番茄短剧（phoenix.read，aid=8662）的播放接口要求一个独立的匿名设备身份，
 * 与小说设备池（dragon.read，aid=1967）不能混用；混用会得到 HTTP 200 + 0 字节。
 * 注册流程和字段来自 fqapp 的 Rust `playback_identity.rs`，注册头里的
 * `X-Gorgon` 使用 V5 变体（passport.gorgon）。
 *
 * 设备只在内存和 data/fanqie/drama-playback.json 里缓存 2 小时；过期或取流
 * 连续失败时重新注册，不保存任何账号凭据。
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import {
  aesCbcDecrypt,
  base64ToBytes,
  bytesToBase64,
  gzip,
  gunzip,
  md5Hex,
  pkcs7Unpad,
  randomBytes,
  randomHex,
  randomUuid,
  sha512,
  sortedQuery,
} from '../crypto/bytes.js';
import { fanqieConfig } from '../config.js';
import { errorMessage } from '../errors.js';
import { ttEncrypt } from '../device/crypto.js';
import { upstreamFetch } from '../../net/outbound.js';
import passport from './v5/passport.js';

const REGISTER_BASE = 'https://log5-applog-lq.fqnovel.com';
const ACTIVATE_BASE = 'https://log5-applog-lf.fqnovel.com';
const REGISTER_PATH = '/service/2/device_register/';
const ACTIVATE_PATH = '/service/2/app_alert_check/';
const UA =
  'com.phoenix.read/73932 (Linux; U; Android 14; zh_CN; 23127PN0CC; Build/UKQ1.230804.001; Cronet/TTNetVersion:8d40f833 2026-03-03 QuicVersion:21ac1950 2025-11-18)';

const TT_FIXED_STRING_B64 =
  'TdTC5rgxYgkOUrPHpnM7pByyRiuCmrWKGWs521cXdST0m69/COjWjSanLjfBqVovHwWlGJKu8pSXMrYqOKrdWA==';
const TT_MAGIC = Buffer.from([0x74, 0x63, 0x05, 0x10, 0x00, 0x00]);

const IDENTITY_TTL_MS = 2 * 60 * 60_000;
const IDENTITY_FILE = path.join(fanqieConfig.dataDir, 'drama-playback.json');

export interface PlaybackIdentity {
  deviceId: string;
  installId: string;
  cdid: string;
  egdi: string;
  expiresAt: number;
}

let cached: PlaybackIdentity | null = null;
let loading: Promise<PlaybackIdentity> | null = null;

function normalizeGzip(data: Buffer): Buffer {
  const out = Buffer.from(data);
  out.set([0x1f, 0x8b, 8, 0, 0, 0, 0, 0, 0, 0], 0);
  return out;
}

/** TTEncrypt V5 响应信封：magic || seed[32] || AES-128-CBC(SHA512(gzip)||gzip)。 */
function ttDecryptResponse(data: Buffer): Buffer {
  if (data.length < 118 || !data.subarray(0, 6).equals(TT_MAGIC)) {
    throw new Error('drama register response is not TTEncrypt');
  }
  const seed = data.subarray(6, 38);
  const fixed = base64ToBytes(TT_FIXED_STRING_B64);
  const derived = sha512(Buffer.concat([sha512(seed), fixed]));
  const plain = pkcs7Unpad(
    aesCbcDecrypt(data.subarray(38), derived.subarray(0, 16), derived.subarray(16, 32)),
    16,
    true,
  );
  const digest = plain.subarray(0, 64);
  const body = plain.subarray(64);
  if (!digest.equals(sha512(body))) {
    throw new Error('drama register response digest mismatch');
  }
  return gunzip(body);
}

function pickId(root: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const value = root[key];
    if (typeof value === 'string' && value) return value;
    if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  }
  return '';
}

function validId(value: string): boolean {
  return (
    value.length > 0 &&
    value !== '0' &&
    value.length <= 32 &&
    /^\d+$/.test(value)
  );
}

async function readStored(): Promise<PlaybackIdentity | null> {
  try {
    const raw = await fs.readFile(IDENTITY_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<PlaybackIdentity>;
    if (
      typeof parsed.deviceId === 'string' &&
      typeof parsed.installId === 'string' &&
      typeof parsed.cdid === 'string' &&
      typeof parsed.expiresAt === 'number' &&
      parsed.expiresAt > Date.now() + 60_000 &&
      validId(parsed.deviceId) &&
      validId(parsed.installId)
    ) {
      return {
        deviceId: parsed.deviceId,
        installId: parsed.installId,
        cdid: parsed.cdid,
        egdi: typeof parsed.egdi === 'string' ? parsed.egdi : '',
        expiresAt: parsed.expiresAt,
      };
    }
  } catch {
    // 文件不存在或损坏都直接重新注册。
  }
  return null;
}

async function writeStored(identity: PlaybackIdentity): Promise<void> {
  try {
    await fs.mkdir(path.dirname(IDENTITY_FILE), { recursive: true });
    const temp = `${IDENTITY_FILE}.tmp-${process.pid}-${Math.random().toString(36).slice(2, 8)}`;
    await fs.writeFile(temp, JSON.stringify(identity), 'utf8');
    await fs.rename(temp, IDENTITY_FILE);
  } catch (error) {
    console.warn(`drama identity cache write failed: ${errorMessage(error)}`);
  }
}

async function activate(deviceId: string, installId: string): Promise<void> {
  const query = sortedQuery([
    ['aid', '8662'],
    ['app_name', 'novelread'],
    ['channel', 'xiaomi_8662_64'],
    ['device_id', deviceId],
    ['device_platform', 'android'],
    ['iid', installId],
    ['os', 'android'],
    ['_rticket', String(Date.now())],
    ['version_code', '73932'],
    ['version_name', '7.3.9.32'],
  ]);
  try {
    await upstreamFetch(
      `${ACTIVATE_BASE}${ACTIVATE_PATH}?${query}`,
      {
        headers: { 'user-agent': UA },
        signal: AbortSignal.timeout(5_000),
      },
      'fanqie',
    );
  } catch {
    // 激活失败不阻断取流；下一次注册会重试。
  }
}

async function register(): Promise<PlaybackIdentity> {
  const now = Date.now();
  const cdid = randomUuid();
  const clientudid = randomUuid();
  const openudid = randomHex(16);
  const seed = randomBytes(32);
  const header: Record<string, unknown> = {
    aid: 8662,
    access: 'wifi',
    app_version: '7.3.9.32',
    app_version_minor: '7.3.9.32',
    channel: 'xiaomi_8662_64',
    device_brand: 'Xiaomi',
    device_manufacturer: 'Xiaomi',
    device_model: '23127PN0CC',
    device_category: 'phone',
    device_platform: 'android',
    os: 'Android',
    os_api: 34,
    os_version: '14',
    density_dpi: 460,
    display_density: 'xxxhdpi',
    resolution: '2670x1200',
    language: 'zh',
    timezone: 8,
    tz_name: 'Asia/Shanghai',
    tz_offset: 28800,
    region: 'CN',
    package: 'com.phoenix.read',
    version_code: 73932,
    manifest_version_code: 73932,
    update_version_code: 73932,
    apk_first_install_time: now,
    cdid,
    clientudid,
    openudid,
    cpu_abi: 'arm64-v8a',
    display_name: '红果免费短剧',
    sdk_version: '3.7.2',
    sdk_target_version: 29,
    sdk_flavor: 'china',
    guest_mode: 0,
    is_system_app: 0,
    not_request_sender: 0,
    oaid_may_support: true,
    ipv6_list: [],
    sim_serial_number: [],
    custom: {
      is_android_fold: 0,
      filter_warn: 0,
      web_ua: '',
      is_android_pad: 0,
      client_ipv4: '',
    },
    device_id: '0',
    install_id: '0',
    req_id: clientudid,
    oaid: {
      req_id: cdid,
      hw_id_version_code: '0',
      take_ms: '6',
      is_track_limited: 'false',
      query_times: '1',
      id: cdid,
      time: String(now - 200),
    },
  };
  const payload = Buffer.from(
    JSON.stringify({ magic_tag: 'ss_app_log', header, _gen_time: now }),
  );
  const body = ttEncrypt(normalizeGzip(gzip(payload)), seed);

  const query = sortedQuery([
    ['ac', 'wifi'],
    ['aid', '8662'],
    ['app_name', 'novelread'],
    ['cdid', cdid],
    ['channel', 'xiaomi_8662_64'],
    ['compliance_status', '0'],
    ['device_brand', 'Xiaomi'],
    ['device_platform', 'android'],
    ['device_type', '23127PN0CC'],
    ['dpi', '460'],
    ['dragon_device_type', 'phone'],
    ['host_abi', 'arm64-v8a'],
    ['is_android_pad_screen', '0'],
    ['language', 'zh'],
    ['manifest_version_code', '73932'],
    ['need_personal_recommend', '1'],
    ['openudid', openudid],
    ['os', 'android'],
    ['os_api', '34'],
    ['os_version', '14'],
    ['package', 'com.phoenix.read'],
    ['player_so_load', '1'],
    ['pv_player', '73932'],
    ['resolution', '1200*2670'],
    ['ssmix', 'a'],
    ['tt_data', 'a'],
    ['ts', String(Math.floor(now / 1000))],
    ['update_version_code', '73932'],
    ['version_code', '73932'],
    ['version_name', '7.3.9.32'],
    ['_rticket', String(now)],
  ]);
  const ts = Math.floor(now / 1000);
  const nonce = Math.floor(Math.random() * 65536);
  const headers: Record<string, string> = {
    'user-agent': UA,
    'content-type': 'application/octet-stream;tt-data=a',
    accept: 'application/json; charset=utf-8,application/x-protobuf',
    'content-encoding': 'gzip',
    'x-tt-request-tag': 't=0;n=1',
    'log-encode-type': 'gzip',
    lc: '102',
    'sdk-version': '2',
    'passport-sdk-version': '60755',
    'passport-sdk-settings': 'device_transfer_s_0,device_transfer_ab_1',
    'x-ss-dp': '8662',
    'x-vc-bdturing-sdk-version': '4.0.3.cn',
    'x-tt-store-region': 'cn',
    'x-tt-store-region-src': 'did',
    'x-khronos': String(ts),
    'x-argus': bytesToBase64(Buffer.from(new Uint32Array([ts]).buffer)),
    'x-ss-req-ticket': String(now),
    'x-ss-stub': md5Hex(body),
    'x-gorgon': passport.gorgon(query, body, ts, nonce),
  };

  const response = await upstreamFetch(
    `${REGISTER_BASE}${REGISTER_PATH}?${query}`,
    {
      method: 'POST',
      headers,
      body,
      signal: AbortSignal.timeout(8_000),
    },
    'fanqie',
  );
  if (response.status !== 200) {
    throw new Error(`drama device register HTTP ${response.status}`);
  }
  const raw = Buffer.from(await response.arrayBuffer());
  const plain = raw.subarray(0, 6).equals(TT_MAGIC) ? ttDecryptResponse(raw) : raw;
  const root = JSON.parse(plain.toString('utf8')) as Record<string, unknown>;
  const deviceId = pickId(root, ['device_id_str', 'device_id']);
  const installId = pickId(root, ['install_id_str', 'install_id']);
  if (!validId(deviceId) || !validId(installId)) {
    throw new Error('drama device register returned no identity');
  }
  await activate(deviceId, installId);
  const identity: PlaybackIdentity = {
    deviceId,
    installId,
    cdid,
    egdi: pickId(root, ['klink_egdi', 'egdi']),
    expiresAt: Date.now() + IDENTITY_TTL_MS,
  };
  return identity;
}

export async function getPlaybackIdentity(): Promise<PlaybackIdentity> {
  if (cached && cached.expiresAt > Date.now()) return cached;
  if (loading) return loading;
  loading = (async () => {
    const stored = await readStored();
    if (stored) {
      cached = stored;
      return stored;
    }
    const identity = await register();
    cached = identity;
    void writeStored(identity);
    return identity;
  })();
  try {
    return await loading;
  } finally {
    loading = null;
  }
}

/** 取流连续空响应时强制换一个匿名身份。 */
export async function refreshPlaybackIdentity(): Promise<PlaybackIdentity> {
  cached = null;
  loading = null;
  const identity = await register();
  cached = identity;
  void writeStored(identity);
  return identity;
}
