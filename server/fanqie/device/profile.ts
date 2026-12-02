import {
  md5Hex,
  randomAlnum,
  randomHex,
  randomMac,
  randomUuid,
  sortedQuery,
} from '../crypto/bytes.js';

const PKG_NAME = 'com.dragon.read';
const SDK_VERSION = 'v04.04.05-ov-android';

export interface DevInfo {
  deviceType: string;
  osApi: string;
  osVersion: string;
  openudid: string;
  resolution: string;
  dpi: string;
  cdid: string;
  uuid: string;
  clientudid: string;
  rom: string;
  romVersion: string;
  deviceBrand: string;
  channel: string;
  versionCode: string;
  versionName: string;
  manifestVersionCode: string;
  updateVersionCode: string;
  userAgent: string;
}

export function newDevInfo(): DevInfo {
  const deviceType = 'MI 12';
  const osVersion = '10';
  const manifestVersionCode = '65132';
  return {
    deviceType,
    osApi: '29',
    osVersion,
    openudid: randomHex(16),
    resolution: '1440*2392',
    dpi: '560',
    cdid: randomUuid(),
    uuid: randomUuid(),
    clientudid: randomUuid(),
    rom: `EMUI-${randomAlnum(13)}`,
    romVersion: randomAlnum(2),
    deviceBrand: 'Xiaomi',
    channel: 'xiaomi_1967_64',
    versionCode: '65132',
    versionName: '6.5.1.32',
    manifestVersionCode,
    updateVersionCode: '65132',
    userAgent: `com.dragon.read/${manifestVersionCode} (Linux; U; Android ${osVersion}; zh_CN; ${deviceType}; Build/MMB29M; Cronet/TTNetVersion:9ac8d95c 2024-11-25 QuicVersion:3f326df4 2024-11-14)`,
  };
}

export function deviceQuery(
  info: DevInfo,
  extra: Array<[string, string]> = [],
): string {
  const params: Array<[string, string]> = [
    ['tt_data', 'a'],
    ['os_api', info.osApi],
    ['device_type', info.deviceType],
    ['ssmix', 'a'],
    ['manifest_version_code', info.manifestVersionCode],
    ['dpi', info.dpi],
    ['version_name', info.versionName],
    ['ts', String(Math.floor(Date.now() / 1000))],
    ['cpu_support64', 'true'],
    ['app_type', 'normal'],
    ['appTheme', 'light'],
    ['ac', 'wifi'],
    ['host_abi', 'arm64-v8a'],
    ['update_version_code', info.updateVersionCode],
    ['channel', info.channel],
    ['_rticket', String(Date.now())],
    ['device_platform', 'android'],
    ['version_code', info.versionCode],
    ['cdid', info.cdid],
    ['os', 'android'],
    ['is_android_pad', '0'],
    ['openudid', info.openudid],
    ['package', PKG_NAME],
    ['resolution', info.resolution],
    ['os_version', info.osVersion],
    ['language', 'zh'],
    ['device_brand', info.deviceBrand],
    ['need_personal_recommend', '1'],
    ['aid', '1967'],
    ['minor_status', '0'],
    ['app_name', 'novel'],
    ['mcc_mnc', '46007'],
  ];
  for (const [key, value] of extra) {
    const index = params.findIndex(([name]) => name === key);
    if (index >= 0) params.splice(index, 1);
    params.push([key, value]);
  }
  return sortedQuery(params);
}

export function deviceRegisterBody(info: DevInfo): Record<string, unknown> {
  const now = Date.now();
  return {
    magic_tag: 'ss_app_log',
    header: {
      display_name: '番茄小说',
      update_version_code: info.updateVersionCode,
      manifest_version_code: info.manifestVersionCode,
      aid: 1967,
      channel: info.channel,
      package: PKG_NAME,
      app_version: info.versionName,
      version_code: info.versionCode,
      sdk_version: SDK_VERSION,
      sdk_target_version: 29,
      os: 'Android',
      os_version: info.osVersion,
      os_api: info.osApi,
      device_model: info.deviceType,
      device_brand: info.deviceBrand,
      device_manufacturer: 'Google',
      device_category: 'phone',
      cpu_abi: 'arm64-v8a',
      release_build: randomUuid(),
      density_dpi: info.dpi,
      display_density: 'mdpi',
      resolution: info.resolution.replace('*', 'x'),
      language: 'zh',
      mac: randomMac(),
      timezone: 8,
      access: 'wifi',
      not_request_sender: 0,
      carrier: 'CHINA MOBILE',
      mcc_mnc: '46007',
      rom: info.rom,
      rom_version: info.romVersion,
      sig_hash: md5Hex(randomUuid()),
      openudid: info.openudid,
      clientudid: info.clientudid,
      sim_serial_number: [],
      region: 'CN',
      tz_name: 'Asia/Shanghai',
      tz_offset: 28800,
      sim_region: 'cn',
    },
    _gen_time: now,
  };
}
