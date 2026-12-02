import type { GalgameWorkSummary } from '../../lib/galgame/types';

const PLATFORM_LABELS: Record<string, string> = {
  win: 'Windows',
  and: 'Android',
  ios: 'iOS',
  mac: 'macOS',
  lin: 'Linux',
  web: '网页',
  swi: 'Switch',
  sw2: 'Switch 2',
  ps1: 'PS1',
  ps2: 'PS2',
  ps3: 'PS3',
  ps4: 'PS4',
  ps5: 'PS5',
  psp: 'PSP',
  psv: 'PSV',
  xb1: 'Xbox One',
  xb3: 'Xbox 360',
  oth: '其他',
};

const LANGUAGE_LABELS: Record<string, string> = {
  'zh-cn': '简体中文',
  'zh-tw': '繁体中文',
  'ja-jp': '日语',
  'en-us': '英语',
  other: '其他',
};

const RESOURCE_TYPE_LABELS: Record<string, string> = {
  game: '游戏本体',
  patch: '补丁',
  collection: '合集',
  crack_fix: '破解修正',
  mod: 'MOD',
  tool: '工具',
  walkthrough: '攻略',
  ost: '原声',
  voice: '语音包',
  cg: 'CG',
  wallpaper: '壁纸',
  artbook: '设定集',
  video: '视频',
  other: '其他',
};

export function platformLabel(value: string): string {
  return PLATFORM_LABELS[value] ?? value.toUpperCase();
}

export function languageLabel(value: string): string {
  return LANGUAGE_LABELS[value] ?? value;
}

export function resourceTypeLabel(value: string): string {
  return RESOURCE_TYPE_LABELS[value] ?? value;
}

export function workTitle(work: GalgameWorkSummary): string {
  const localized = work.localized ?? {};
  return (
    localized['zh-Hans']?.value ||
    localized['zh-CN']?.value ||
    localized['zh-Hant']?.value ||
    work.display_name
  );
}

export function workCover(
  work: GalgameWorkSummary,
  nsfwEnabled = false,
): string {
  if (nsfwEnabled) return work.cover?.url || work.cover_sfw?.url || '';
  return work.cover_sfw?.url || work.cover?.url || '';
}
