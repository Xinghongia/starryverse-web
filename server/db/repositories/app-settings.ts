import type { DatabaseSync } from 'node:sqlite';
import {
  normalizeOutboundChannels,
  type OutboundChannels,
} from '../../net/outbound.js';

export function readAppSetting(db: DatabaseSync, key: string): unknown {
  const row = db
    .prepare('SELECT value_json FROM app_settings WHERE key = ?')
    .get(key) as { value_json: string } | undefined;
  if (!row) return null;
  try {
    return JSON.parse(row.value_json) as unknown;
  } catch {
    return null;
  }
}

export function writeAppSetting(
  db: DatabaseSync,
  key: string,
  value: unknown,
): void {
  db.prepare(
    `INSERT INTO app_settings (key, value_json, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET
       value_json = excluded.value_json,
       updated_at = excluded.updated_at`,
  ).run(key, JSON.stringify(value), Date.now());
}

export function deleteAppSetting(db: DatabaseSync, key: string): void {
  db.prepare('DELETE FROM app_settings WHERE key = ?').run(key);
}

export const OUTBOUND_PROXY_KEY = 'outbound_proxy_url';
export const OUTBOUND_CHANNELS_KEY = 'outbound_channels';

/** 空字符串表示直连。 */
export function readOutboundProxyUrl(db: DatabaseSync): string {
  const value = readAppSetting(db, OUTBOUND_PROXY_KEY);
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const url = (value as { url?: unknown }).url;
    return typeof url === 'string' ? url.trim() : '';
  }
  if (typeof value === 'string') return value.trim();
  const env = process.env.OUTBOUND_PROXY_URL?.trim() ?? '';
  return env;
}

export function readOutboundChannels(db: DatabaseSync): OutboundChannels {
  return normalizeOutboundChannels(readAppSetting(db, OUTBOUND_CHANNELS_KEY));
}
