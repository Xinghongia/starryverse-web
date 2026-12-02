import type { FanqieAudioTimepointEntry } from '../../lib/fanqie/types';

export interface ListenRange {
  /** 开始段落。 */
  paraIndex: number;
  /** 开始段里的起始字符。 */
  start: number;
  /** 开始段里的结束字符；跨段时为 MAX_SAFE_INTEGER。 */
  end: number;
  /** 真人讲书的映射可能跨段；没有时表示只高亮 paraIndex 一段。 */
  endPara?: number;
  /** 结束段里的结束字符。 */
  endOff?: number;
}

/** 二分查找当前音频时间对应的段落映射。 */
export function findTimepointEntry(
  entries: FanqieAudioTimepointEntry[],
  positionMs: number,
): FanqieAudioTimepointEntry | null {
  if (!entries.length) return null;
  let low = 0;
  let high = entries.length - 1;
  let found = -1;
  while (low <= high) {
    const mid = (low + high) >> 1;
    if (entries[mid]!.startTime <= positionMs) {
      found = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }
  return found < 0 ? entries[0]! : entries[found]!;
}

const NOISE =
  /[\s\u3000，。！？、；：""''“”‘’（）《》【】…—·,.!?;:'"()[\]{}<>]/u;

interface Normalized {
  text: string;
  map: number[];
}

function normalizeWithMap(input: string): Normalized {
  const chars: string[] = [];
  const map: number[] = [];
  for (let index = 0; index < input.length; index += 1) {
    const char = input[index]!;
    if (NOISE.test(char)) continue;
    chars.push(char);
    map.push(index);
  }
  return { text: chars.join(''), map };
}

/**
 * 在正文段落里找字幕句子的位置。
 *
 * 先精确匹配；失败后去掉标点/空白再匹配，并把归一化下标换算回原串。
 * 找不到返回 null，宁可这一拍不高亮，也不把高亮放到错误段落。
 */
export function findCueRange(
  paragraphs: Array<{ index: number; text: string }>,
  rawCue: string,
): ListenRange | null {
  const cue = rawCue.trim();
  if (!cue) return null;
  for (const paragraph of paragraphs) {
    const at = paragraph.text.indexOf(cue);
    if (at >= 0) {
      return {
        paraIndex: paragraph.index,
        start: at,
        end: at + cue.length,
      };
    }
  }
  const needle = normalizeWithMap(cue);
  if (needle.text.length < 2) return null;
  for (const paragraph of paragraphs) {
    const haystack = normalizeWithMap(paragraph.text);
    const at = haystack.text.indexOf(needle.text);
    if (at < 0) continue;
    const start = haystack.map[at]!;
    const last = haystack.map[at + needle.text.length - 1]!;
    return {
      paraIndex: paragraph.index,
      start,
      end: last + 1,
    };
  }
  return null;
}
