/**
 * 指纹所需的设备信息。字段顺序、含义与旧项目 `DeviceProfile` 一致。
 * 版本/包名/签名沿用官方客户端；桌面端没有真机字段，使用一组稳定的合成值。
 */
export interface DeviceProfile {
  deviceId: string;
  brand: string;
  model: string;
  manufacturer: string;
  os: string;
  osVersion: string;
  appVersion: string;
  appVersionCode: number;
  packageName: string;
  appSignature: string;
  width: number;
  height: number;
  language: string;
  timeZone: string;
  network: string;
  deviceType: number;
}

export const displayName = (p: DeviceProfile): string => `${p.brand} ${p.model}`;

/**
 * 桌面/网页使用的稳定身份。API 按 Android 客户端对待，这里模拟一台常见机型。
 *
 * 上游只给「新官方包名 + 官方签名」返回真实内容；旧包名或伪造签名会被判定为
 * 破解版。`appSignature` 是官方证书 DER 的 SHA-256（小写十六进制），
 * 换新版官方 APK 后按 `keytool -printcert -jarfile` 更新。
 */
export function desktopProfile(deviceId: string): DeviceProfile {
  return {
    deviceId,
    brand: 'Xiaomi',
    model: '2211133C',
    manufacturer: 'Xiaomi',
    os: 'Android',
    osVersion: '13',
    appVersion: '1.0.8',
    appVersionCode: 109,
    packageName: 'com.sdmnfowa.soad.p1',
    appSignature: 'de17140c22b492a9e38d188c675a185d9d67e1607342f03ed0a181d9f3696e74',
    width: 1080,
    height: 2400,
    language: 'zh-CN',
    timeZone: 'Asia/Shanghai',
    network: 'wifi',
    deviceType: 1,
  };
}

/** 生成/读取稳定的本地设备 ID：16 字节随机数的十六进制。 */
export function randomDeviceId(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}
