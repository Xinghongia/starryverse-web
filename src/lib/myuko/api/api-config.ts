/**
 * API 基础配置与 bootstrap 下发的协议密钥。
 * appId 出现在请求参数里，不是密钥；masterSecret 等只在内存中使用，不写日志。
 */

export interface BootstrapSecrets {
  masterSecret: string;
  signSecret: string;
  mbase64TableVersion: number;
  mbase64Table: string;
  fpAlgoVersion: number;
  fpSecretHex: string;
  serverTime: number;
  keyVersion: number;
  configVersion: number;
  appName: string;
}

export class ApiConfig {
  static readonly appId = '315891530526580736';
  static readonly defaultBaseUrl = 'https://qbfbf.zshtys888.com';

  /** 动态寻址节点。上游会轮换 IP，启动时并发尝试，取最先成功的。 */
  static readonly resolveUrls: readonly string[] = [
    'http://101.32.65.111:8080/api/v1/resolve?app_id=2090385866238025728',
    'http://43.162.221.241:8080/api/v1/resolve?app_id=2090385866238025728',
    'http://43.162.222.119:8080/api/v1/resolve?app_id=2090385866238025728',
  ];

  masterSecret = '';
  signSecret = '';
  mbase64Table = '';
  fpSecretHex = '';
  fpAlgoVersion = 1;

  get configured(): boolean {
    return (
      this.masterSecret.length > 0 &&
      this.signSecret.length > 0 &&
      this.mbase64Table.length > 0 &&
      this.fpSecretHex.length > 0
    );
  }

  apply(secrets: BootstrapSecrets): void {
    this.masterSecret = secrets.masterSecret;
    this.signSecret = secrets.signSecret;
    this.mbase64Table = secrets.mbase64Table;
    this.fpSecretHex = secrets.fpSecretHex;
    this.fpAlgoVersion = secrets.fpAlgoVersion;
  }

  static parseSecrets(text: string): BootstrapSecrets {
    const root: unknown = JSON.parse(text);
    if (typeof root !== 'object' || root === null) {
      throw new Error('bootstrap 配置不是 JSON 对象');
    }
    const map = root as Record<string, unknown>;
    const table = asRecord(map.mbase64Table);
    const fpAlgo = asRecord(map.fpAlgo);

    const required = (name: string, value: unknown): string => {
      const s = typeof value === 'string' ? value.trim() : '';
      if (!s) throw new Error(`协议配置缺少 ${name}`);
      return s;
    };

    const secrets: BootstrapSecrets = {
      masterSecret: required('masterSecret', map.masterSecret),
      signSecret: required('signSecret', map.signSecret),
      mbase64TableVersion: asInt(table?.version) ?? 1,
      mbase64Table: required('mbase64Table.tableStr', table?.tableStr),
      fpAlgoVersion: asInt(fpAlgo?.version) ?? 1,
      fpSecretHex: required('fpAlgo.hmacSecret', fpAlgo?.hmacSecret),
      serverTime: asInt(map.serverTime) ?? 0,
      keyVersion: asInt(map.keyVersion) ?? 0,
      configVersion: asInt(map.configVersion) ?? 0,
      appName: typeof map.appName === 'string' ? map.appName : '',
    };

    if (secrets.masterSecret.length !== 32) {
      throw new Error(`协议配置 masterSecret 长度异常（${secrets.masterSecret.length}）`);
    }
    if (secrets.signSecret.length !== 32) {
      throw new Error(`协议配置 signSecret 长度异常（${secrets.signSecret.length}）`);
    }
    if (secrets.mbase64Table.length !== 64) {
      throw new Error(`协议配置 mbase64 表长度异常（${secrets.mbase64Table.length}）`);
    }
    if (secrets.fpSecretHex.length !== 64) {
      throw new Error(`协议配置指纹密钥长度异常（${secrets.fpSecretHex.length}）`);
    }
    return secrets;
  }
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null
    ? (value as Record<string, unknown>)
    : null;
}

function asInt(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return Math.trunc(value);
  if (typeof value === 'string') {
    const n = Number.parseInt(value, 10);
    return Number.isNaN(n) ? null : n;
  }
  return null;
}
