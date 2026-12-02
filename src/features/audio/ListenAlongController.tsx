import { useEffect, useRef, useState } from 'react';
import {
  getAudioTimeline,
  getAudioTimepoint,
} from '../../lib/fanqie/api';
import type {
  FanqieAudioCue,
  FanqieAudioTimepoint,
} from '../../lib/fanqie/types';
import { useAudioPlayer } from './AudioPlayerProvider';
import { findActiveCue } from './lyrics-utils';
import {
  findCueRange,
  findTimepointEntry,
  type ListenRange,
} from './listen-along';

/**
 * 边听边读控制器：跟随全局音频会话，把当前句/段落范围交给阅读器。
 *
 * 这个组件自己会随播放进度重渲染，但只在「高亮范围变了」时回调父级，
 * 避免整篇正文每 250ms 重画。
 */
export function ListenAlongController({
  bookId,
  chapterId,
  audioBookId,
  audioItemId,
  atone,
  chapterTitle,
  paragraphs,
  onRange,
}: {
  bookId: string;
  chapterId: string;
  audioBookId: string;
  audioItemId: string;
  atone: string;
  chapterTitle: string;
  paragraphs: Array<{ index: number; text: string }>;
  onRange: (range: ListenRange | null) => void;
}) {
  const { session } = useAudioPlayer();
  const [timepoint, setTimepoint] = useState<FanqieAudioTimepoint | null>(null);
  const [cues, setCues] = useState<FanqieAudioCue[]>([]);
  const lastKeyRef = useRef('');
  const lastCueRef = useRef(-1);
  const tone = atone || (audioBookId ? '0' : '96');

  useEffect(() => {
    const controller = new AbortController();
    lastCueRef.current = -1;
    lastKeyRef.current = '';
    if (audioBookId && audioItemId) {
      // 真人讲书优先用音频→正文映射；映射缺失时退回字幕文本匹配，
      // 这样上游没给 timepoint 的书也能高亮。
      // oxlint-disable-next-line react/set-state-in-effect
      setCues([]);
      getAudioTimepoint(audioBookId, audioItemId, tone, controller.signal)
        .then((value) => {
          if (!controller.signal.aborted) setTimepoint(value);
        })
        .catch(() => {
          if (!controller.signal.aborted) setTimepoint(null);
        });
      getAudioTimeline(audioItemId, tone, 1, controller.signal)
        .then((value) => {
          if (!controller.signal.aborted) setCues(value.cues);
        })
        .catch(() => {
          if (!controller.signal.aborted) setCues([]);
        });
    } else {
      // oxlint-disable-next-line react/set-state-in-effect
      setTimepoint(null);
      getAudioTimeline(chapterId, tone, 1, controller.signal)
        .then((value) => {
          if (!controller.signal.aborted) setCues(value.cues);
        })
        .catch(() => {
          if (!controller.signal.aborted) setCues([]);
        });
    }
    return () => controller.abort();
  }, [audioBookId, audioItemId, chapterId, tone]);

  useEffect(() => {
    const emit = (range: ListenRange | null): void => {
      const key = range
        ? `${range.paraIndex}:${range.start}:${range.end}`
        : '';
      if (key === lastKeyRef.current) return;
      lastKeyRef.current = key;
      onRange(range);
    };

    if (!session) {
      emit(null);
      return;
    }
    const activeChapterId = session.chapters[session.index]?.id;
    const matches = audioBookId
      ? session.bookId === audioBookId && activeChapterId === audioItemId
      : session.bookId === bookId && activeChapterId === chapterId;
    if (!matches) {
      emit(null);
      return;
    }
    const positionMs = session.position * 1000;

    if (audioBookId) {
      // 音频章节映射的是原著某一章；阅读器翻到别的章时不要套用旧偏移。
      const wanted = timepoint?.novelItemTitle.replace(/\s+/g, '') ?? '';
      const current = chapterTitle.replace(/\s+/g, '');
      if (wanted && current && wanted !== current) {
        emit(null);
        return;
      }

      const entry = timepoint?.entries.length
        ? findTimepointEntry(timepoint.entries, positionMs)
        : null;
      if (entry) {
        emit({
          paraIndex: entry.startPara,
          start: entry.startOff,
          end:
            entry.endPara === entry.startPara
              ? entry.endOff
              : Number.MAX_SAFE_INTEGER,
          endPara: entry.endPara,
          endOff: entry.endOff,
        });
        return;
      }

      // 映射缺失或当前时间没有条目时，用同一章的字幕兜底。
      if (!cues.length) return;
      const fallbackIndex = findActiveCue(cues, positionMs);
      if (fallbackIndex < 0 || fallbackIndex === lastCueRef.current) return;
      lastCueRef.current = fallbackIndex;
      const fallbackRange = findCueRange(
        paragraphs,
        cues[fallbackIndex]!.text,
      );
      if (fallbackRange) emit(fallbackRange);
      return;
    }

    if (!cues.length) return;
    const cueIndex = findActiveCue(cues, positionMs);
    if (cueIndex < 0 || cueIndex === lastCueRef.current) return;
    lastCueRef.current = cueIndex;
    const range = findCueRange(paragraphs, cues[cueIndex]!.text);
    if (range) emit(range);
  }, [
    session,
    timepoint,
    cues,
    paragraphs,
    bookId,
    chapterId,
    audioBookId,
    audioItemId,
    chapterTitle,
    onRange,
  ]);

  return null;
}
