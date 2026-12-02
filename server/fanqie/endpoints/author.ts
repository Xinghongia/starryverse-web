import { FanqieError } from '../errors.js';
import type { FanqieClient } from '../upstream/client.js';
import { DRAGON_UA, reading724 } from './discover.js';
import {
  asArray,
  asObject,
  int,
  normalizeBookCard,
  str,
  type FanqieBookCard,
  type JsonObject,
} from './util.js';

const HOST = 'https://api5-normal-sinfonlineb.fqnovel.com';
const AUTHOR_INFO_PATH = '/reading/user/basic_info/get/v';

export interface FanqieAuthorProfile {
  id: string;
  name: string;
  avatar: string;
  description: string;
  level: string;
  followerCount: number;
  workCount: number;
  works: FanqieBookCard[];
  hasMore: boolean;
}

function levelLabel(value: unknown): string {
  for (const entry of asArray(value)) {
    const title = asObject(entry);
    const text = str(title?.title_text);
    if (text) return text;
  }
  return '';
}

export function normalizeAuthorProfile(payload: JsonObject): FanqieAuthorProfile {
  const root = asObject(payload.data) ?? payload;
  const works = asArray(root.author_book_info)
    .map((entry) => normalizeBookCard(entry))
    .filter((entry): entry is FanqieBookCard => Boolean(entry));
  return {
    id: str(root.user_id),
    name: str(root.user_name),
    avatar: str(root.user_avatar) || str(root.expand_user_avatar),
    description: str(root.description) || str(root.author_desc),
    level: levelLabel(root.user_title_infos),
    followerCount: int(root.fans_num),
    workCount: int(root.author_book_num, works.length),
    works,
    hasMore: root.has_more === true,
  };
}

export async function getAuthorProfile(
  client: FanqieClient,
  authorId: string,
): Promise<FanqieAuthorProfile> {
  const params = reading724({ user_id: authorId });
  const { data } = await client.json<JsonObject>(
    `${HOST}${AUTHOR_INFO_PATH}?${params.toString()}`,
    { headers: { 'user-agent': DRAGON_UA } },
  );
  const code = int(data.code, 0);
  if (code !== 0 && code !== 200) {
    throw new FanqieError('作者信息暂时取不到', {
      status: 502,
      code: 'author_unavailable',
    });
  }
  const profile = normalizeAuthorProfile(data);
  if (!profile.id && !profile.name) {
    throw new FanqieError('没找到这位作者', {
      status: 404,
      code: 'author_not_found',
    });
  }
  return profile;
}
