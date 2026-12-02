import { describe, expect, it } from 'vitest';
import { pickQuality } from '../src/features/watch/quality';
import { isHlsSource, toStreamUrl } from '../src/features/watch/stream';
import { ApiClient, MemoryStore } from '../src/lib/myuko';
import type { QualityOption } from '../src/lib/myuko';

function makeQuality(
  code: string,
  label: string,
  extra: Partial<QualityOption> = {},
): QualityOption {
  return { code, label, vipOnly: false, isDefault: false, ...extra };
}

describe('pickQuality', () => {
  it('优先使用上次选中的清晰度', () => {
    const list = [
      makeQuality('1080', '1080P 高清'),
      makeQuality('4k', '4K 超清', { vipOnly: true }),
    ];
    expect(pickQuality(list, '4k')?.code).toBe('4k');
  });

  it('没有偏好时跳过 VIP 默认档', () => {
    const list = [
      makeQuality('4k', '4K 超清', { isDefault: true, vipOnly: true }),
      makeQuality('1080', '1080P 高清', { isDefault: true }),
      makeQuality('720', '720P 高清'),
    ];
    expect(pickQuality(list, '')?.code).toBe('1080');
  });

  it('没有默认档时取最高画质的非会员档', () => {
    const list = [
      makeQuality('480', '480P 标清'),
      makeQuality('720', '720P 高清'),
      makeQuality('4k', '4K 超清', { vipOnly: true }),
    ];
    expect(pickQuality(list, '')?.code).toBe('720');
  });

  it('全部是会员档时仍然给出最高档', () => {
    const list = [
      makeQuality('720', '720P', { vipOnly: true }),
      makeQuality('4k', '4K', { vipOnly: true }),
    ];
    expect(pickQuality(list, '')?.code).toBe('4k');
  });

  it('空列表返回 null', () => {
    expect(pickQuality([], '')).toBeNull();
  });
});

describe('播放流地址', () => {
  it('远程地址改写为同源代理', () => {
    const target = 'http://cdn.example.com/path/x.m3u8?token=1';
    expect(toStreamUrl(target)).toBe(`/stream?url=${encodeURIComponent(target)}`);
  });

  it('相对地址保持原样', () => {
    expect(toStreamUrl('/stream?url=x')).toBe('/stream?url=x');
    expect(toStreamUrl('')).toBe('');
  });

  it('识别 HLS 来源', () => {
    expect(isHlsSource('http://cdn.example.com/x.m3u8', '')).toBe(true);
    expect(isHlsSource('http://cdn.example.com/temp/m3u8/1/abc', '')).toBe(true);
    expect(isHlsSource('https://cdn.example.com/x.mp4', 'hls')).toBe(true);
    expect(isHlsSource('https://cdn.example.com/x.mp4', 'mp4')).toBe(false);
  });
});

describe('plainGet 同源代理', () => {
  it('把第三方地址改写成 /stream 后再请求', async () => {
    const calls: string[] = [];
    const client = new ApiClient({
      store: new MemoryStore(),
      fetchImpl: (async (input: RequestInfo | URL) => {
        calls.push(String(input));
        return new Response('ok', { status: 200 });
      }) as typeof fetch,
      plainGetProxy: (url) => `/stream?url=${encodeURIComponent(url)}`,
    });
    const target = 'http://parse.example.com/?sign=abc';
    const text = await client.plainGet(target, { Accept: '*/*' });
    expect(text).toBe('ok');
    expect(calls[0]).toBe(`/stream?url=${encodeURIComponent(target)}`);
  });
});
