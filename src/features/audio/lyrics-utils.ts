import type { FanqieAudioCue } from '../../lib/fanqie/types';

/** 二分查找当前播放到第几句；positionMs 小于第一句时返回 -1。 */
export function findActiveCue(
  cues: FanqieAudioCue[],
  positionMs: number,
): number {
  if (!cues.length) return -1;
  if (positionMs < cues[0]!.startMs) return -1;
  let low = 0;
  let high = cues.length - 1;
  let found = -1;
  while (low <= high) {
    const mid = (low + high) >> 1;
    if (cues[mid]!.startMs <= positionMs) {
      found = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }
  return found;
}
