/**
 * 构造 `X-Device-Fingerprint` / `X-FP-Sign` 等请求头。
 *
 * 指纹明文是一个固定字段顺序的紧凑 JSON（与旧项目 `fingerprintHeaders` 一致）：
 * fp, dn, dm, os, osv, av, avc, pkg, asig, hv, pt, dt, sw, sh, lang, tz, net, ts, bi。
 * `bi` 末尾的四个零宽字符对应官方客户端的不可见标记。
 */
import { utf8Bytes } from './int-utils';
import { displayName, type DeviceProfile } from './device-profile';
import { maesEncrypt, mbase64Encode, sign } from './fingerprint';

export function buildFingerprintHeaders(options: {
  device: DeviceProfile;
  fpSecret: Uint8Array;
  mbase64Table: Uint8Array;
  fpAlgoVersion: number;
  now?: Date;
}): Record<string, string> {
  const { device, fpSecret, mbase64Table, fpAlgoVersion } = options;
  if (fpSecret.length !== 32) {
    throw new Error(`fpSecret 必须是 32 字节，实际 ${fpSecret.length}`);
  }
  if (mbase64Table.length !== 64) {
    throw new Error(`mbase64Table 必须是 64 字节，实际 ${mbase64Table.length}`);
  }

  const ts = (options.now ?? new Date()).getTime();
  const bitString = `${device.appVersion}-${device.appVersionCode}\u200b\u200b\u200b\u200b`;

  // 字段顺序必须与官方客户端一致；不要改成无序对象或重新排序。
  const ctx = {
    fp: device.deviceId,
    dn: displayName(device),
    dm: `${device.manufacturer} ${device.model}`,
    os: device.os,
    osv: device.osVersion,
    av: device.appVersion,
    avc: device.appVersionCode,
    pkg: device.packageName,
    asig: device.appSignature,
    hv: '1.0.8',
    pt: 'android',
    dt: device.deviceType,
    sw: device.width,
    sh: device.height,
    lang: device.language,
    tz: device.timeZone,
    net: device.network,
    ts,
    bi: bitString,
  };
  const plain = utf8Bytes(JSON.stringify(ctx));
  const encrypted = maesEncrypt(
    fpSecret.subarray(0, 16),
    fpSecret.subarray(16, 32),
    plain,
  );
  const fingerprintBytes = mbase64Encode(mbase64Table, encrypted);
  const fingerprint = String.fromCharCode(...fingerprintBytes);

  return {
    'X-Device-Id': device.deviceId,
    'X-Device-Fingerprint': fingerprint,
    'X-FP-Sign': sign(fpSecret, fingerprint),
    'X-FP-Algo': String(fpAlgoVersion),
  };
}
