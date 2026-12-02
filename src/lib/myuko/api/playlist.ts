/**
 * 上游 v2 播放格式：`playMode: "v2"` 时不再给单条 playUrl，
 * 而是给 `playlist.type = "hls_ts"` 的分段列表（可选 AES-128 密钥）。
 * 这里把它拼成标准 m3u8，交给现有 hls.js 播放链路。
 */

export interface HlsPlaylistSegment {
  url: string;
  duration: number;
  seq?: number;
}

export interface HlsPlaylistKey {
  method: string;
  uri: string;
  iv?: string;
}

/** URL 里不能出现换行，避免拼出额外的 m3u8 指令。 */
function cleanUrl(value: string): string {
  return value.replace(/[\r\n]/g, '').trim();
}

function formatDuration(value: number): string {
  const safe = Number.isFinite(value) && value > 0 ? value : 1;
  return String(Number(safe.toFixed(6)));
}

export function buildHlsPlaylist(
  segments: HlsPlaylistSegment[],
  key: HlsPlaylistKey | null,
  mapUrl: (url: string) => string,
): string {
  const ordered = segments
    .map((segment, index) => ({ ...segment, index }))
    .filter((segment) => !!cleanUrl(segment.url))
    .sort((left, right) => {
      const leftSeq = left.seq ?? left.index;
      const rightSeq = right.seq ?? right.index;
      return leftSeq - rightSeq;
    });
  if (!ordered.length) return '';

  const target = Math.max(
    1,
    Math.ceil(
      Math.max(
        ...ordered.map((segment) =>
          Number.isFinite(segment.duration) && segment.duration > 0
            ? segment.duration
            : 1,
        ),
      ),
    ),
  );

  const lines = [
    '#EXTM3U',
    '#EXT-X-VERSION:3',
    `#EXT-X-TARGETDURATION:${target}`,
    '#EXT-X-MEDIA-SEQUENCE:0',
    '#EXT-X-PLAYLIST-TYPE:VOD',
  ];

  const keyUri = key ? cleanUrl(key.uri) : '';
  const keyMethod = key ? cleanUrl(key.method) : '';
  if (key && keyMethod && keyUri) {
    const iv = key.iv ? `,IV=${cleanUrl(key.iv)}` : '';
    lines.push(
      `#EXT-X-KEY:METHOD=${keyMethod},URI="${mapUrl(keyUri)}"${iv}`,
    );
  }

  for (const segment of ordered) {
    lines.push(`#EXTINF:${formatDuration(segment.duration)},`);
    lines.push(mapUrl(cleanUrl(segment.url)));
  }

  lines.push('#EXT-X-ENDLIST');
  return lines.join('\n');
}
