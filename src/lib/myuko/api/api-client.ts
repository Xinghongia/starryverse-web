/**
 * 动漫共和国 API 客户端：动态寻址、bootstrap、指纹头、签名与 ESDK 加解密。
 *
 * 初始化顺序与旧 Kotlin / Dart 版一致：
 * 读取本地设备 ID / 缓存地址 → 动态寻址（失败不阻塞）→ 拉取 bootstrap
 * → 派生 deviceKey → negotiate。
 *
 * 浏览器注意：官方接口不返回 CORS 头。纯前端直连会被浏览器拦截，
 * 需要通过同源反向代理或 Vite dev proxy 使用，并把 `baseUrl` 指到代理地址。
 */
import { md5 } from '@noble/hashes/legacy.js';
import { ApiConfig } from './api-config';
import { isLoggedIn, sessionFromJson, type Session } from './session';
import { decryptBootstrapConfig, bootstrapVersion } from '../protocol/bootstrap';
import { desktopProfile, randomDeviceId, type DeviceProfile } from '../protocol/device-profile';
import { deriveDeviceKey, decrypt as esdkDecrypt, encrypt as esdkEncrypt } from '../protocol/esdk-v3';
import { buildFingerprintHeaders } from '../protocol/fingerprint-headers';
import { asciiBytes, randomBytes, unhex, utf8Bytes, utf8String } from '../protocol/int-utils';
import { emitSessionChange } from './session-events';

export interface KeyValueStore {
  read(key: string): Promise<string | null>;
  write(key: string, value: string): Promise<void>;
  remove(key: string): Promise<void>;
}

export class MemoryStore implements KeyValueStore {
  private readonly map = new Map<string, string>();
  async read(key: string): Promise<string | null> {
    return this.map.get(key) ?? null;
  }
  async write(key: string, value: string): Promise<void> {
    this.map.set(key, value);
  }
  async remove(key: string): Promise<void> {
    this.map.delete(key);
  }
}

export class LocalStorageStore implements KeyValueStore {
  private readonly prefix: string;
  constructor(prefix = 'myuko:') {
    this.prefix = prefix;
  }
  async read(key: string): Promise<string | null> {
    return localStorage.getItem(this.prefix + key);
  }
  async write(key: string, value: string): Promise<void> {
    localStorage.setItem(this.prefix + key, value);
  }
  async remove(key: string): Promise<void> {
    localStorage.removeItem(this.prefix + key);
  }
}

export const StorageKeys = {
  deviceId: 'device_id',
  baseUrl: 'base_url',
  negotiatedDeviceId: 'negotiated_device_id',
  bootstrapJson: 'bootstrap_json',
  bootstrapFetchedAt: 'bootstrap_fetched_at',
  sessionJson: 'session_json',
} as const;

export class ApiResult {
  readonly status: number;
  readonly json: Record<string, unknown> | null;
  readonly raw: Uint8Array;

  constructor(status: number, json: Record<string, unknown> | null, raw: Uint8Array) {
    this.status = status;
    this.json = json;
    this.raw = raw;
  }

  get code(): number | null {
    const value = this.json?.code;
    return typeof value === 'number' && Number.isFinite(value) ? Math.trunc(value) : null;
  }

  get message(): string | null {
    const value = this.json?.msg ?? this.json?.message;
    return typeof value === 'string' ? value : null;
  }

  get data(): Record<string, unknown> | null {
    const value = this.json?.data;
    return typeof value === 'object' && value !== null
      ? (value as Record<string, unknown>)
      : null;
  }

  get ok(): boolean {
    return this.json?.success === true && this.code === 200;
  }

  get unauthorized(): boolean {
    return this.status === 401 || this.code === 401;
  }
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: number | null;

  constructor(message: string, status = 0, code: number | null = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

export interface ApiClientOptions {
  store?: KeyValueStore;
  profile?: DeviceProfile;
  config?: ApiConfig;
  fetchImpl?: typeof fetch;
  /** 直接指定接口地址，例如 Vite 代理的 `/api` 或自建反代。 */
  baseUrl?: string;
  /** 关闭动态寻址（浏览器混合内容场景建议关闭）。 */
  disableAddressing?: boolean;
  /** 单次请求超时毫秒数。 */
  timeoutMs?: number;
  /**
   * 浏览器端把第三方普通 GET 改写成同源代理地址（例如 `/stream?url=`）。
   * 解析站需要自定义 `X-Goepp-*` 头且不返回 CORS，必须经同源代理转发。
   */
  plainGetProxy?: (url: string) => string;
}

export class ApiClient {
  readonly store: KeyValueStore;
  profile: DeviceProfile;
  readonly config: ApiConfig;
  private readonly fetchImpl: typeof fetch;
  private readonly disableAddressing: boolean;
  private readonly timeoutMs: number;
  private readonly plainGetProxy: ((url: string) => string) | undefined;

  private baseUrl: string;
  private sdkDeviceId = '';
  private sdkKey: Uint8Array | null = null;
  private session: Session | null = null;
  private initializing: Promise<void> | null = null;
  private refreshing: Promise<boolean> | null = null;
  private readonly sessionListeners = new Set<() => void>();

  constructor(options: ApiClientOptions = {}) {
    this.store = options.store ?? new MemoryStore();
    this.profile = options.profile ?? desktopProfile(randomDeviceId());
    this.config = options.config ?? new ApiConfig();
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
    this.baseUrl = options.baseUrl ?? ApiConfig.defaultBaseUrl;
    // 显式指定 baseUrl（例如 Vite 代理）时不做动态寻址，避免把地址改回官方直连。
    this.disableAddressing = options.disableAddressing ?? !!options.baseUrl;
    this.timeoutMs = options.timeoutMs ?? 20_000;
    this.plainGetProxy = options.plainGetProxy;
  }

  get address(): string {
    return this.baseUrl;
  }

  get currentSession(): Session | null {
    return this.session;
  }

  get loggedIn(): boolean {
    return isLoggedIn(this.session);
  }

  addSessionListener(listener: () => void): () => void {
    this.sessionListeners.add(listener);
    return () => this.sessionListeners.delete(listener);
  }

  async adoptSession(session: Session | null): Promise<void> {
    this.session = session;
    if (session) {
      await this.store.write(StorageKeys.sessionJson, JSON.stringify(session));
    } else {
      await this.store.remove(StorageKeys.sessionJson);
    }
    for (const listener of [...this.sessionListeners]) listener();
    emitSessionChange(session);
  }

  logout(): Promise<void> {
    return this.adoptSession(null);
  }

  initialize(): Promise<void> {
    if (this.sdkKey) return Promise.resolve();
    this.initializing ??= this.doInitialize().finally(() => {
      this.initializing = null;
    });
    return this.initializing;
  }

  private async doInitialize(): Promise<void> {
    this.session ??= sessionFromJson(await this.readJson(StorageKeys.sessionJson));
    // 设备 ID 首次生成后必须固定，否则每次启动都相当于一台新设备。
    const storedDeviceId = await this.store.read(StorageKeys.deviceId);
    if (storedDeviceId) {
      this.profile = { ...this.profile, deviceId: storedDeviceId };
    } else {
      await this.store.write(StorageKeys.deviceId, this.profile.deviceId);
    }
    const cachedBaseUrl = await this.store.read(StorageKeys.baseUrl);
    if (cachedBaseUrl && !this.disableAddressing) this.baseUrl = cachedBaseUrl;
    if (!this.disableAddressing) await this.resolveAddressing();
    await this.ensureBootstrap();
    this.sdkDeviceId =
      (await this.store.read(StorageKeys.negotiatedDeviceId)) ?? this.profile.deviceId;
    this.sdkKey = deriveDeviceKey(this.config.masterSecret, this.sdkDeviceId);
    await this.negotiate();
  }

  private async readJson(key: string): Promise<unknown> {
    const text = await this.store.read(key);
    if (!text) return null;
    try {
      return JSON.parse(text);
    } catch {
      return null;
    }
  }

  /** 动态寻址失败时保留本地缓存/默认节点，不阻塞启动。 */
  private async resolveAddressing(): Promise<void> {
    const data = await this.fetchResolveData();
    const endpoints = data?.endpoints;
    if (typeof endpoints !== 'object' || endpoints === null) return;
    const list = (endpoints as Record<string, unknown>).polyvision;
    if (!Array.isArray(list)) return;

    let httpsNode: Record<string, unknown> | null = null;
    let httpNode: Record<string, unknown> | null = null;
    for (const item of list) {
      if (typeof item !== 'object' || item === null) continue;
      const node = item as Record<string, unknown>;
      if (node.protocol === 'https' && !httpsNode) httpsNode = node;
      if (node.protocol === 'http' && !httpNode) httpNode = node;
    }
    const node = httpsNode ?? httpNode;
    if (!node || typeof node.host !== 'string' || !node.host) return;
    const isHttps = node.protocol === 'https';
    const port =
      typeof node.port === 'number' ? Math.trunc(node.port) : isHttps ? 443 : 80;
    const scheme = isHttps ? 'https' : 'http';
    const suffix = (isHttps && port === 443) || (!isHttps && port === 80) ? '' : `:${port}`;
    this.baseUrl = `${scheme}://${node.host}${suffix}`;
    await this.store.write(StorageKeys.baseUrl, this.baseUrl);
  }

  private async fetchResolveData(): Promise<Record<string, unknown> | null> {
    const attempts = ApiConfig.resolveUrls.map(async (url) => {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 4000);
        const response = await this.fetchImpl(url, { signal: controller.signal });
        clearTimeout(timer);
        if (response.status !== 200) return null;
        const root = (await response.json()) as Record<string, unknown>;
        const data = root?.data;
        return typeof data === 'object' && data !== null
          ? (data as Record<string, unknown>)
          : null;
      } catch {
        return null;
      }
    });
    try {
      return await Promise.any(
        attempts.map(async (attempt) => {
          const data = await attempt;
          if (!data) throw new Error('empty');
          return data;
        }),
      );
    } catch {
      return null;
    }
  }

  /** 运行时拉取 bootstrap.jpg 并解出协议配置；有缓存时优先使用缓存。 */
  private async ensureBootstrap(): Promise<void> {
    if (this.config.configured) return;
    const cachedJson = await this.store.read(StorageKeys.bootstrapJson);
    const fetchedAt = Number.parseInt(
      (await this.store.read(StorageKeys.bootstrapFetchedAt)) ?? '',
      10,
    );
    if (cachedJson) {
      try {
        this.config.apply(ApiConfig.parseSecrets(cachedJson));
      } catch {
        // 缓存损坏则忽略，后面重新拉取。
      }
      if (this.config.configured && Number.isFinite(fetchedAt) && isFresh(fetchedAt)) {
        return;
      }
    }
    try {
      await this.fetchBootstrap();
    } catch (error) {
      if (!this.config.configured) {
        throw new ApiError(`协议配置获取失败，请检查网络后重试（${String(error)}）`);
      }
    }
  }

  private async fetchBootstrap(): Promise<void> {
    const now = Date.now();
    const path = `/api/v1/app/client/auth/bootstrap.jpg?app_id=${ApiConfig.appId}&sv=${bootstrapVersion()}&_t=${now}`;
    const hosts = [...new Set([this.baseUrl, ApiConfig.defaultBaseUrl])];
    let lastError: unknown = null;
    for (const host of hosts) {
      try {
        const response = await this.fetchWithTimeout(`${host}${path}`, {
          headers: {
            'X-App-Id': ApiConfig.appId,
            'X-Platform': 'android',
            'User-Agent': 'Myuko Ktor Client',
          },
        }, 15_000);
        if (response.status !== 200) throw new ApiError(`bootstrap HTTP ${response.status}`);
        const bytes = new Uint8Array(await response.arrayBuffer());
        const json = decryptBootstrapConfig(bytes, Math.floor(now / 1000), ApiConfig.appId);
        const secrets = ApiConfig.parseSecrets(json);
        await this.store.write(StorageKeys.bootstrapJson, json);
        await this.store.write(StorageKeys.bootstrapFetchedAt, String(now));
        this.config.apply(secrets);
        return;
      } catch (error) {
        lastError = error;
      }
    }
    throw new ApiError(`bootstrap 失败（${String(lastError)}）`);
  }

  private async negotiate(): Promise<void> {
    const result = await this.rawCall(
      'POST',
      '/api/v1/app/client/auth/negotiate',
      JSON.stringify({ deviceId: this.profile.deviceId, platform: 'android' }),
      { encrypt: true, auth: false },
    );
    if (!result.ok) {
      throw new ApiError(result.message ?? `negotiate 失败（HTTP ${result.status}）`, result.status, result.code);
    }
    const serverId = result.data?.deviceId;
    if (typeof serverId === 'string' && serverId && serverId !== this.sdkDeviceId) {
      this.sdkDeviceId = serverId;
      this.sdkKey = deriveDeviceKey(this.config.masterSecret, serverId);
      await this.store.write(StorageKeys.negotiatedDeviceId, serverId);
    }
  }

  /** 业务请求入口：确保初始化完成，并在 token 临近过期/收到 401 时刷新一次。 */
  async call(
    method: string,
    path: string,
    body?: string,
    options: { encrypt?: boolean; auth?: boolean } = {},
  ): Promise<ApiResult> {
    const encrypt = options.encrypt ?? true;
    const auth = options.auth ?? true;
    await this.initialize();
    if (auth) await this.refreshIfNeeded();
    let result = await this.rawCall(method, path, body, { encrypt, auth });
    if (auth && result.unauthorized && this.loggedIn) {
      const refreshed = await this.refreshSession();
      if (!refreshed) {
        throw new ApiError('登录已过期，请重新登录', result.status, result.code);
      }
      result = await this.rawCall(method, path, body, { encrypt, auth });
    }
    return result;
  }

  private async refreshIfNeeded(): Promise<void> {
    const current = this.session;
    if (!current || !isLoggedIn(current) || current.expireTime <= 0) return;
    if (current.expireTime - Date.now() < 60_000) await this.refreshSession();
  }

  refreshSession(): Promise<boolean> {
    this.refreshing ??= this.doRefresh().finally(() => {
      this.refreshing = null;
    });
    return this.refreshing;
  }

  private async doRefresh(): Promise<boolean> {
    const current = this.session;
    if (!current || !current.refreshToken) return false;
    try {
      const result = await this.rawCall(
        'POST',
        '/api/v1/app/client/auth/refreshToken',
        JSON.stringify({ refreshToken: current.refreshToken }),
        { encrypt: true, auth: false },
      );
      const data = result.data;
      const token = data?.token;
      if (result.ok && typeof token === 'string' && token) {
        await this.adoptSession({
          ...current,
          token,
          refreshToken:
            typeof data?.refreshToken === 'string' ? data.refreshToken : current.refreshToken,
          expireTime: asInt(data?.expireTime) ?? 0,
          refreshExpireTime: asInt(data?.refreshExpireTime) ?? 0,
        });
        return true;
      }
      if (result.unauthorized) await this.adoptSession(null);
    } catch {
      // 网络失败保留会话，下一次请求还会重试；只有明确 401 才清会话。
    }
    return false;
  }

  /** 把第三方 URL 改写成同源代理地址；没有配置代理时原样返回。 */
  proxiedUrl(url: string): string {
    if (!url) return url;
    return this.plainGetProxy ? this.plainGetProxy(url) : url;
  }

  /** 解析站/第三方站点的普通 GET：不走官方签名和 ESDK，只带服务端给的请求头。 */
  async plainGet(url: string, headers: Record<string, string>): Promise<string> {
    const merged: Record<string, string> = {};
    for (const [key, value] of Object.entries(headers)) {
      if (key.toLowerCase() === 'user-agent') continue;
      merged[key] = value;
    }
    merged['User-Agent'] = 'okhttp/3.12.1';
    const target = this.plainGetProxy ? this.plainGetProxy(url) : url;
    const response = await this.fetchWithTimeout(target, { headers: merged }, 20_000);
    if (response.status < 200 || response.status >= 300) {
      throw new ApiError(`解析站 HTTP ${response.status}`);
    }
    return utf8String(new Uint8Array(await response.arrayBuffer()));
  }

  private async rawCall(
    method: string,
    path: string,
    body: string | undefined,
    options: { encrypt: boolean; auth: boolean },
  ): Promise<ApiResult> {
    const key = this.sdkKey;
    if (!key) throw new ApiError('协议层尚未初始化');

    const headers: Record<string, string> = {
      ...this.signHeaders(),
      ...buildFingerprintHeaders({
        device: this.profile,
        fpSecret: unhex(this.config.fpSecretHex),
        mbase64Table: asciiBytes(this.config.mbase64Table),
        fpAlgoVersion: this.config.fpAlgoVersion,
      }),
    };
    const token = this.session?.token ?? '';
    if (options.auth && token) headers.Authorization = `Bearer ${token}`;

    let payload: Uint8Array | undefined;
    if (body !== undefined) {
      payload = utf8Bytes(body);
      if (options.encrypt) {
        payload = esdkEncrypt(key, payload, Math.floor(Date.now() / 1000));
        headers['Content-Type'] = 'application/octet-stream';
      } else {
        headers['Content-Type'] = 'application/json';
      }
    }

    const response = await this.fetchWithTimeout(
      `${this.baseUrl}${path}`,
      { method, headers, body: payload ? toArrayBuffer(payload) : undefined },
      this.timeoutMs,
    );
    const bytes = new Uint8Array(await response.arrayBuffer());
    const contentType = response.headers.get('content-type') ?? '';
    const encrypted =
      response.headers.has('x-encrypted') || contentType.includes('octet-stream');
    const plain = encrypted ? this.decryptResponse(bytes) : bytes;

    let json: Record<string, unknown> | null = null;
    try {
      const text = utf8String(plain).trimStart();
      if (text.startsWith('{')) {
        const decoded: unknown = JSON.parse(text);
        if (typeof decoded === 'object' && decoded !== null) {
          json = decoded as Record<string, unknown>;
        }
      }
    } catch {
      json = null;
    }
    return new ApiResult(response.status, json, plain);
  }

  private decryptResponse(bytes: Uint8Array): Uint8Array {
    const candidates = [this.sdkKey, utf8Bytes(this.config.masterSecret)].filter(
      (k): k is Uint8Array => !!k,
    );
    let lastError: unknown = null;
    for (const key of candidates) {
      try {
        return esdkDecrypt(key, bytes);
      } catch (error) {
        lastError = error;
      }
    }
    throw new ApiError(`响应解密失败：${String(lastError)}`);
  }

  private signHeaders(): Record<string, string> {
    const ts = String(Date.now());
    const nonce = [...randomBytes(16)].map((b) => b.toString(16).padStart(2, '0')).join('');
    const signature = [...md5(utf8Bytes(`${ts}${nonce}${ApiConfig.appId}${this.config.signSecret}`))]
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    return {
      'X-App-Id': ApiConfig.appId,
      'X-Platform': 'android',
      'X-Timestamp': ts,
      'X-Nonce': nonce,
      'X-Signature': signature,
      'User-Agent': 'Myuko Ktor Client',
      Accept: 'application/json',
    };
  }

  private async fetchWithTimeout(
    url: string,
    init: RequestInit = {},
    timeoutMs = this.timeoutMs,
  ): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await this.fetchImpl(url, { ...init, signal: controller.signal });
    } catch (error) {
      if (controller.signal.aborted) throw new ApiError('请求超时，请检查网络后重试');
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }
}

function isFresh(fetchedAt: number): boolean {
  if (fetchedAt <= 0) return false;
  const now = Date.now();
  if (now - fetchedAt > 12 * 60 * 60 * 1000) return false;
  const slot = 2_592_000; // 30 天
  return Math.floor(now / 1000 / slot) === Math.floor(fetchedAt / 1000 / slot);
}

function asInt(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return Math.trunc(value);
  if (typeof value === 'string') {
    const n = Number.parseInt(value, 10);
    return Number.isNaN(n) ? null : n;
  }
  return null;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}
