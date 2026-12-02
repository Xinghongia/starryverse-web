/**
 * 图床头像上传。只在服务端使用上传 Token，浏览器永远拿不到。
 *
 * 需要 IMGBED_BASE 和 IMGBED_UPLOAD_TOKEN；缺任意一个时禁用头像上传。
 * 上游是 CloudFlare-ImgBed：
 * - 上传 POST /upload，multipart 字段 file，Authorization: Bearer <upload token>
 * - 删除 POST /api/manage/delete/batch { fileIds: [...] }
 * 参考 docs 的 upload / delete 接口；上传 Token 至少要有 upload 权限，
 * 配了 delete 权限才能在换头像时清理旧文件。
 */
import { FormData } from 'undici';
import { ApiError } from './api/http.js';
import {
  buildFileUrl,
  normalizeFolder,
} from './backgrounds-utils.js';
import { upstreamFetch } from './net/outbound.js';
import { currentImagebedSettings } from './imagebed-settings.js';

const DEFAULT_AVATAR_DIR = '头像';
const MAX_AVATAR_BYTES = 1.5 * 1024 * 1024;
const MAX_AVATAR_DIMENSION = 4096;
const UPLOAD_TIMEOUT_MS = 20_000;
const DELETE_TIMEOUT_MS = 10_000;

export interface AvatarUploadResult {
  url: string;
  fileId: string;
  mime: string;
  bytes: number;
}

interface ParsedImage {
  bytes: Buffer;
  mime: string;
  extension: 'webp' | 'jpg' | 'png';
}

function uploadConfig(): {
  base: string;
  token: string;
  avatarDir: string;
} {
  const imagebed = currentImagebedSettings();
  return {
    base: imagebed.base,
    token: imagebed.uploadToken,
    avatarDir:
      normalizeFolder(process.env.IMGBED_AVATAR_DIR?.trim() || '') ||
      DEFAULT_AVATAR_DIR,
  };
}

export function imageBedUploadConfigured(): boolean {
  const { base, token } = uploadConfig();
  return Boolean(base && token);
}

function parseBaseUrl(base: string): URL {
  let baseUrl: URL;
  try {
    baseUrl = new URL(base.endsWith('/') ? base : `${base}/`);
  } catch {
    throw new ApiError(503, 'imagebed_not_configured', '图床地址格式不对');
  }
  if (baseUrl.protocol !== 'http:' && baseUrl.protocol !== 'https:') {
    throw new ApiError(503, 'imagebed_not_configured', '图床地址必须是 http/https');
  }
  return baseUrl;
}

function magicMatches(bytes: Buffer, mime: string): boolean {
  if (mime === 'image/webp') {
    return (
      bytes.length >= 12 &&
      bytes.toString('ascii', 0, 4) === 'RIFF' &&
      bytes.toString('ascii', 8, 12) === 'WEBP'
    );
  }
  if (mime === 'image/jpeg') {
    return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }
  if (mime === 'image/png') {
    return (
      bytes.length >= 8 &&
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47 &&
      bytes[4] === 0x0d &&
      bytes[5] === 0x0a &&
      bytes[6] === 0x1a &&
      bytes[7] === 0x0a
    );
  }
  return false;
}

function readPngSize(bytes: Buffer): { width: number; height: number } | null {
  if (bytes.length < 24) return null;
  return {
    width: bytes.readUInt32BE(16),
    height: bytes.readUInt32BE(20),
  };
}

function readWebpSize(bytes: Buffer): { width: number; height: number } | null {
  if (bytes.length < 30) return null;
  const chunk = bytes.toString('ascii', 12, 16);
  if (chunk === 'VP8X') {
    return {
      width: 1 + bytes.readUIntLE(24, 3),
      height: 1 + bytes.readUIntLE(27, 3),
    };
  }
  if (chunk === 'VP8 ') {
    if (bytes[23] !== 0x9d || bytes[24] !== 0x01 || bytes[25] !== 0x2a) return null;
    return {
      width: bytes.readUInt16LE(26) & 0x3fff,
      height: bytes.readUInt16LE(28) & 0x3fff,
    };
  }
  if (chunk === 'VP8L') {
    if (bytes[20] !== 0x2f) return null;
    const bits = bytes.readUInt32LE(21);
    return {
      width: (bits & 0x3fff) + 1,
      height: ((bits >>> 14) & 0x3fff) + 1,
    };
  }
  return null;
}

function readJpegSize(bytes: Buffer): { width: number; height: number } | null {
  let offset = 2;
  while (offset + 3 < bytes.length) {
    if (bytes[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    const marker = bytes[offset + 1] ?? 0;
    if (
      marker === 0xd8 ||
      marker === 0xd9 ||
      marker === 0x01 ||
      (marker >= 0xd0 && marker <= 0xd7)
    ) {
      offset += 2;
      continue;
    }
    if (marker === 0xda) return null;
    const length = bytes.readUInt16BE(offset + 2);
    if (length < 2) return null;
    const isSof =
      marker >= 0xc0 &&
      marker <= 0xcf &&
      marker !== 0xc4 &&
      marker !== 0xc8 &&
      marker !== 0xcc;
    if (isSof) {
      if (offset + 8 >= bytes.length) return null;
      return {
        width: bytes.readUInt16BE(offset + 7),
        height: bytes.readUInt16BE(offset + 5),
      };
    }
    offset += 2 + length;
  }
  return null;
}

function readImageSize(
  bytes: Buffer,
  mime: string,
): { width: number; height: number } | null {
  if (mime === 'image/png') return readPngSize(bytes);
  if (mime === 'image/webp') return readWebpSize(bytes);
  if (mime === 'image/jpeg') return readJpegSize(bytes);
  return null;
}

export function parseAvatarDataUrl(value: unknown): ParsedImage {
  if (typeof value !== 'string' || !value.startsWith('data:image/')) {
    throw new ApiError(400, 'avatar_invalid', '头像需要是图片数据');
  }
  const match = /^data:image\/(webp|jpeg|png);base64,/i.exec(value);
  if (!match) {
    throw new ApiError(400, 'avatar_invalid', '头像只支持 WebP、JPEG 或 PNG');
  }
  const mime = `image/${match[1]!.toLowerCase()}`;
  const base64 = value
    .slice(match[0].length)
    .replace(/\s+/g, '');
  if (!base64 || base64.length > Math.ceil((MAX_AVATAR_BYTES * 4) / 3) + 8) {
    throw new ApiError(413, 'avatar_too_large', '头像不能超过 1.5 MB');
  }
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(base64) || base64.length % 4 === 1) {
    throw new ApiError(400, 'avatar_invalid', '头像数据格式不正确');
  }
  const bytes = Buffer.from(base64, 'base64');
  if (bytes.length === 0 || bytes.length > MAX_AVATAR_BYTES) {
    throw new ApiError(413, 'avatar_too_large', '头像不能超过 1.5 MB');
  }
  if (!magicMatches(bytes, mime)) {
    throw new ApiError(400, 'avatar_invalid', '头像内容与图片格式不匹配');
  }
  const size = readImageSize(bytes, mime);
  if (!size || size.width <= 0 || size.height <= 0) {
    throw new ApiError(400, 'avatar_invalid', '无法读取头像尺寸');
  }
  if (size.width > MAX_AVATAR_DIMENSION || size.height > MAX_AVATAR_DIMENSION) {
    throw new ApiError(400, 'avatar_too_large', '头像尺寸不能超过 4096×4096');
  }
  const extension = mime === 'image/webp' ? 'webp' : mime === 'image/png' ? 'png' : 'jpg';
  return { bytes, mime, extension };
}

function fileIdFromUploadResponse(value: unknown): string {
  const payload = Array.isArray(value) ? value[0] : value;
  if (typeof payload !== 'object' || payload === null) {
    throw new ApiError(502, 'avatar_upload_failed', '图床没有返回头像地址');
  }
  const src = (payload as { src?: unknown }).src;
  if (typeof src !== 'string' || !src.trim()) {
    throw new ApiError(502, 'avatar_upload_failed', '图床没有返回头像地址');
  }
  let pathname: string;
  try {
    pathname = new URL(src, uploadConfig().base).pathname;
  } catch {
    throw new ApiError(502, 'avatar_upload_failed', '图床返回的头像地址不正确');
  }
  const marker = '/file/';
  const index = pathname.indexOf(marker);
  if (index < 0) {
    throw new ApiError(502, 'avatar_upload_failed', '图床返回的头像地址无法识别');
  }
  const raw = pathname.slice(index + marker.length);
  try {
    return raw
      .split('/')
      .map((segment) => decodeURIComponent(segment))
      .join('/');
  } catch {
    throw new ApiError(502, 'avatar_upload_failed', '图床返回的头像路径不正确');
  }
}

export async function uploadAvatarToImageBed(
  userId: number,
  dataUrl: unknown,
): Promise<AvatarUploadResult> {
  const { base, token, avatarDir } = uploadConfig();
  if (!base) {
    throw new ApiError(
      503,
      'avatar_upload_not_configured',
      '管理员还没有配置图床地址，暂时不能换头像',
    );
  }
  if (!token) {
    throw new ApiError(
      503,
      'avatar_upload_not_configured',
      '管理员还没有配置头像上传，暂时不能换头像',
    );
  }
  const image = parseAvatarDataUrl(dataUrl);
  const baseUrl = parseBaseUrl(base);
  const url = new URL('upload', baseUrl);
  url.searchParams.set('uploadFolder', avatarDir);
  url.searchParams.set('returnFormat', 'default');
  url.searchParams.set('responseFormat', 'object');
  url.searchParams.set('uploadNameType', 'default');

  const filename = `u${userId}-${Date.now()}.${image.extension}`;
  const form = new FormData();
  form.append(
    'file',
    new Blob([new Uint8Array(image.bytes)], { type: image.mime }),
    filename,
  );

  let response: Response;
  try {
    response = await upstreamFetch(
      url,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          accept: 'application/json',
        },
        body: form,
        signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
      },
      'imagebed',
    );
  } catch {
    throw new ApiError(502, 'avatar_upload_failed', '图床连接失败，请稍后再试');
  }

  if (response.status === 401 || response.status === 403) {
    throw new ApiError(
      502,
      'avatar_upload_failed',
      '图床上传凭据无效或没有上传权限',
    );
  }
  if (!response.ok) {
    throw new ApiError(
      502,
      'avatar_upload_failed',
      `图床上传失败（HTTP ${response.status}）`,
    );
  }

  const payload = (await response.json().catch(() => null)) as unknown;
  const fileId = fileIdFromUploadResponse(payload);
  return {
    url: buildFileUrl(base, fileId),
    fileId,
    mime: image.mime,
    bytes: image.bytes.length,
  };
}

/** 尽力删除图床文件；失败只记录警告，不影响账号操作。 */
export async function deleteAvatarFile(fileId: string): Promise<boolean> {
  const { base, token } = uploadConfig();
  if (!base || !token || !fileId) return false;
  let baseUrl: URL;
  try {
    baseUrl = parseBaseUrl(base);
  } catch {
    return false;
  }
  try {
    const response = await upstreamFetch(
      new URL('api/manage/delete/batch', baseUrl),
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'content-type': 'application/json',
          accept: 'application/json',
        },
        body: JSON.stringify({ fileIds: [fileId] }),
        signal: AbortSignal.timeout(DELETE_TIMEOUT_MS),
      },
      'imagebed',
    );
    if (!response.ok) {
      console.warn(`imagebed: 删除旧头像失败（HTTP ${response.status}）`);
      return false;
    }
    return true;
  } catch {
    console.warn('imagebed: 删除旧头像时连接失败');
    return false;
  }
}
