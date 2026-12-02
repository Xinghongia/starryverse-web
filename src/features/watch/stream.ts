/**
 * 播放 CDN 不带 CORS 头，HLS 和部分 MP4 直链会被浏览器拦。
 * 统一经同源 /stream 代理；开发期由 scripts/stream-proxy.ts 提供，
 * 生产环境需要同样的反向代理（支持 Range 和 m3u8 地址改写）。
 */
export function toStreamUrl(url: string): string {
  if (!url || url.startsWith('/')) return url;
  // v2 分段播放会在浏览器里生成 blob URL，不能再包一层 /stream。
  if (url.startsWith('blob:') || url.startsWith('data:')) return url;
  return `/stream?url=${encodeURIComponent(url)}`;
}

export function isHlsSource(url: string, type: string): boolean {
  if (!url) return false;
  if (type === 'hls') return true;
  if (/\.m3u8(\?|#|$)/i.test(url)) return true;
  return /\/m3u8\//i.test(url);
}
