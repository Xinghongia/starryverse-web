import type { FanqieClient } from '../upstream/client.js';
import { DRAGON_UA, reading724 } from './discover.js';
import { asObject, str, type JsonObject } from './util.js';

const HOST = 'https://api5-normal-sinfonlineb.fqnovel.com';
const BASIC_INFO_PATH = '/reading/user/basic_info/get/v';
const TTL_MS = 60 * 60_000;
const CONCURRENCY = 10;

export interface FanqieUserAvatar {
  name: string;
  avatar: string;
}

interface CacheEntry {
  value: FanqieUserAvatar;
  expiresAt: number;
}

const cache = new Map<string, CacheEntry>();

function httpsUrl(value: string): string {
  return value.startsWith('http://') ? `https://${value.slice(7)}` : value;
}

async function fetchUserAvatar(
  client: FanqieClient,
  userId: string,
): Promise<FanqieUserAvatar> {
  const cached = cache.get(userId);
  if (cached && cached.expiresAt > Date.now()) return cached.value;
  const params = reading724({ user_id: userId });
  const { data } = await client.json<JsonObject>(
    `${HOST}${BASIC_INFO_PATH}?${params.toString()}`,
    { headers: { 'user-agent': DRAGON_UA } },
  );
  const root = asObject(data.data) ?? data;
  const value: FanqieUserAvatar = {
    name: str(root.user_name),
    avatar: httpsUrl(
      str(root.user_avatar) || str(root.expand_user_avatar),
    ),
  };
  if (value.avatar) {
    cache.set(userId, { value, expiresAt: Date.now() + TTL_MS });
  }
  return value;
}

/**
 * 段评接口给的是 HEIC 头像，Chrome/Windows 解不了；用户资料接口同一张图
 * 会返回 JPEG/PNG 版本。这里按用户批量补一次，服务端缓存一小时。
 */
export async function getUserAvatars(
  client: FanqieClient,
  userIds: string[],
): Promise<Record<string, FanqieUserAvatar>> {
  const unique = [...new Set(userIds)];
  const output: Record<string, FanqieUserAvatar> = {};
  for (let index = 0; index < unique.length; index += CONCURRENCY) {
    const chunk = unique.slice(index, index + CONCURRENCY);
    await Promise.all(
      chunk.map(async (userId) => {
        try {
          output[userId] = await fetchUserAvatar(client, userId);
        } catch {
          output[userId] = { name: '', avatar: '' };
        }
      }),
    );
  }
  return output;
}
