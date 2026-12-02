/**
 * 图床配置：后台「设置 → 图床」优先，没保存过时读环境变量。
 * 只保存地址和两个 Token；背景图/头像目录仍由环境变量控制。
 */
import type { DatabaseSync } from 'node:sqlite';
import {
  deleteAppSetting,
  readAppSetting,
  writeAppSetting,
} from './db/repositories/app-settings.js';

export interface ImagebedSettings {
  base: string;
  listToken: string;
  uploadToken: string;
}

export const IMGBED_CONFIG_KEY = 'imagebed_config';

let applied: ImagebedSettings | null = null;

function envSettings(): ImagebedSettings {
  return {
    base: safeBase(process.env.IMGBED_BASE?.trim() ?? ''),
    listToken: process.env.IMGBED_TOKEN?.trim() ?? '',
    uploadToken: process.env.IMGBED_UPLOAD_TOKEN?.trim() ?? '',
  };
}

function safeBase(value: string): string {
  try {
    return normalizeImagebedBase(value);
  } catch {
    return '';
  }
}

/** 校验并规范化图床地址；空字符串表示不配置。 */
export function normalizeImagebedBase(value: string): string {
  const raw = value.trim();
  if (!raw) return '';
  let url: URL;
  try {
    url = new URL(raw.endsWith('/') ? raw : `${raw}/`);
  } catch {
    throw new Error('图床地址格式不正确');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error('图床地址只支持 http:// 或 https://');
  }
  if (url.search || url.hash) {
    throw new Error('图床地址不要带查询参数或锚点');
  }
  return `${url.origin}${url.pathname.replace(/\/+$/, '')}`;
}

function fromUnknown(value: unknown): ImagebedSettings {
  const record =
    value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  return {
    base: safeBase(typeof record.base === 'string' ? record.base : ''),
    listToken:
      typeof record.listToken === 'string' ? record.listToken.trim() : '',
    uploadToken:
      typeof record.uploadToken === 'string'
        ? record.uploadToken.trim()
        : '',
  };
}

/** 后台提交时用严格校验，坏地址和坏 Token 直接报错。 */
export function parseImagebedSettings(value: unknown): ImagebedSettings {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('图床设置格式不正确');
  }
  const record = value as Record<string, unknown>;
  if (record.base !== undefined && typeof record.base !== 'string') {
    throw new Error('图床地址格式不正确');
  }
  if (record.listToken !== undefined && typeof record.listToken !== 'string') {
    throw new Error('列表 Token 格式不正确');
  }
  if (
    record.uploadToken !== undefined &&
    typeof record.uploadToken !== 'string'
  ) {
    throw new Error('上传 Token 格式不正确');
  }
  return {
    base: normalizeImagebedBase(
      typeof record.base === 'string' ? record.base : '',
    ),
    listToken:
      typeof record.listToken === 'string' ? record.listToken.trim() : '',
    uploadToken:
      typeof record.uploadToken === 'string'
        ? record.uploadToken.trim()
        : '',
  };
}

/** 当前生效配置：后台保存过就用保存值，否则读环境变量。 */
export function currentImagebedSettings(): ImagebedSettings {
  return applied ? { ...applied } : envSettings();
}

export function applyImagebedSettings(value: unknown): ImagebedSettings {
  applied = fromUnknown(value);
  return { ...applied };
}

export function readImagebedSettings(db: DatabaseSync): ImagebedSettings {
  const value = readAppSetting(db, IMGBED_CONFIG_KEY);
  return value === null ? envSettings() : fromUnknown(value);
}

export function writeImagebedSettings(
  db: DatabaseSync,
  settings: ImagebedSettings,
): void {
  writeAppSetting(db, IMGBED_CONFIG_KEY, settings);
}

/** 删掉后台覆盖值，回到环境变量默认值。 */
export function deleteImagebedSettings(db: DatabaseSync): void {
  deleteAppSetting(db, IMGBED_CONFIG_KEY);
  applied = null;
}

export function resetImagebedSettingsForTests(): void {
  applied = null;
}
