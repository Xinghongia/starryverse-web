import { useCallback, useRef, useState } from 'react';
import { getAudioRank } from '../../lib/fanqie/api';
import type { FanqieAudioRankEntry } from '../../lib/fanqie/types';

/**
 * 听书网格补位：用听书榜当独立书池，缺几张就取几张。
 *
 * 和小说分类的「猜你喜欢」补位一样，补位书不参与分页计数；
 * 去重集合包含当前页已有书，避免同一张卡出现两次。
 */
export function useAudioFiller(
  startOffset = 0,
  initialSeen: Iterable<string> = [],
) {
  const [fillers, setFillers] = useState<FanqieAudioRankEntry[]>([]);
  const stateRef = useRef({
    offset: Math.max(0, startOffset),
    seen: new Set(initialSeen),
    loading: false,
    done: false,
  });

  const reset = useCallback(
    (seen: Iterable<string>) => {
      stateRef.current = {
        offset: Math.max(0, startOffset),
        seen: new Set(seen),
        loading: false,
        done: false,
      };
      setFillers([]);
    },
    [startOffset],
  );

  const fill = useCallback(
    async (missing: number, exclude: Iterable<string> = []): Promise<void> => {
      let state = stateRef.current;
      if (state.loading || state.done || missing <= 0) return;
      for (const id of exclude) state.seen.add(id);
      state.loading = true;
      try {
        const collected: FanqieAudioRankEntry[] = [];
        // 一页 30 条通常够补一行；榜单和当前页可能大量重叠，最多翻 8 页。
        for (
          let attempt = 0;
          attempt < 8 && collected.length < missing;
          attempt += 1
        ) {
          const board = await getAudioRank(1, state.offset);
          // 等待期间可能被 reset 换掉了状态，重新取当前状态写回。
          state = stateRef.current;
          state.offset = board.nextOffset;
          for (const entry of board.entries) {
            if (collected.length >= missing) break;
            if (state.seen.has(entry.id)) continue;
            state.seen.add(entry.id);
            collected.push(entry);
          }
          if (!board.entries.length) {
            state.done = true;
            break;
          }
        }
        if (collected.length < missing) state.done = true;
        if (collected.length) {
          setFillers((previous) => [...previous, ...collected]);
        }
      } catch {
        // 补位失败就留白，不影响本页正文。
        stateRef.current.done = true;
      } finally {
        stateRef.current.loading = false;
      }
    },
    [],
  );

  return { fillers, fill, reset };
}
