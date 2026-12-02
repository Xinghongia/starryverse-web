import { describe, expect, it } from 'vitest';
import { buildHlsPlaylist } from '../src/lib/myuko/api/playlist';

const proxy = (url: string) => `/stream?url=${encodeURIComponent(url)}`;

describe('buildHlsPlaylist', () => {
  it('按 seq 排序并拼出可播放的 m3u8', () => {
    const text = buildHlsPlaylist(
      [
        { url: 'https://cdn.example.com/2.png', duration: 4, seq: 1 },
        { url: 'https://cdn.example.com/1.png', duration: 2.5, seq: 0 },
      ],
      null,
      proxy,
    );
    const lines = text.split('\n');
    expect(lines[0]).toBe('#EXTM3U');
    expect(lines).toContain('#EXT-X-TARGETDURATION:4');
    expect(lines).toContain('#EXT-X-PLAYLIST-TYPE:VOD');
    expect(lines).toContain(`#EXTINF:2.5,`);
    expect(lines).toContain(proxy('https://cdn.example.com/1.png'));
    expect(lines).toContain(proxy('https://cdn.example.com/2.png'));
    expect(lines.indexOf(proxy('https://cdn.example.com/1.png'))).toBeLessThan(
      lines.indexOf(proxy('https://cdn.example.com/2.png')),
    );
    expect(lines[lines.length - 1]).toBe('#EXT-X-ENDLIST');
  });

  it('带 AES-128 密钥时写入 EXT-X-KEY', () => {
    const text = buildHlsPlaylist(
      [{ url: 'https://cdn.example.com/0.png', duration: 3, seq: 0 }],
      {
        method: 'AES-128',
        uri: 'http://key.example.com/key.bin',
        iv: '0x00000000000000000000000000000000',
      },
      proxy,
    );
    expect(text).toContain(
      `#EXT-X-KEY:METHOD=AES-128,URI="${proxy('http://key.example.com/key.bin')}",IV=0x00000000000000000000000000000000`,
    );
  });

  it('没有有效分段时返回空字符串', () => {
    expect(buildHlsPlaylist([], null, proxy)).toBe('');
    expect(
      buildHlsPlaylist([{ url: '', duration: 4 }], null, proxy),
    ).toBe('');
  });

  it('URL 中的换行不会拼出额外指令', () => {
    const text = buildHlsPlaylist(
      [{ url: 'https://cdn.example.com/a.png\n#EXT-X-ENDLIST', duration: 1 }],
      null,
      proxy,
    );
    expect(text.split('\n').filter((line) => line === '#EXT-X-ENDLIST')).toHaveLength(1);
  });
});
