import { ApiClient, LocalStorageStore, MyukoApi } from './index';

/**
 * 浏览器端单例：显式 baseUrl 指向同源代理，库会自动跳过动态寻址。
 * 生产环境把 `/myuko` 换成自己的反向代理地址即可。
 */
export const myukoClient = new ApiClient({
  store: new LocalStorageStore('myuko:'),
  baseUrl: '/myuko',
  timeoutMs: 30_000,
  // 解析站要求 X-Goepp-* 头且没有 CORS，普通 GET 也走同源 /stream 代理。
  plainGetProxy: (url) =>
    url.startsWith('http') ? `/stream?url=${encodeURIComponent(url)}` : url,
});

export const myukoApi = new MyukoApi(myukoClient);
