import { memo, useEffect, useRef } from 'react';
import type { FanqieAudioCue } from '../../lib/fanqie/types';
import styles from './AudioLyrics.module.css';

export const AudioLyrics = memo(function AudioLyrics({
  cues,
  activeIndex,
  loading,
  onSeek,
}: {
  cues: FanqieAudioCue[];
  activeIndex: number;
  loading: boolean;
  onSeek: (seconds: number) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const activeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    const active = activeRef.current;
    if (!container || !active) return;
    const top =
      active.offsetTop -
      container.clientHeight / 2 +
      active.clientHeight / 2;
    container.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
  }, [activeIndex]);

  if (loading) {
    return (
      <div className={styles.skeleton} aria-busy="true" aria-label="正在加载同步字幕">
        <span style={{ width: '52%' }} />
        <span style={{ width: '74%' }} />
        <span style={{ width: '64%' }} />
        <span style={{ width: '42%' }} />
      </div>
    );
  }

  if (!cues.length) {
    return (
      <p className={styles.empty}>
        本章暂无同步字幕；不影响播放，换一章试试。
      </p>
    );
  }

  return (
    <div className={styles.lyrics} ref={containerRef}>
      {cues.map((cue, index) => (
        <button
          key={`${cue.startMs}-${index}`}
          ref={index === activeIndex ? activeRef : undefined}
          type="button"
          className={styles.line}
          data-active={index === activeIndex}
          data-past={index < activeIndex}
          onClick={() => onSeek(cue.startMs / 1000)}
          title="跳到这一句"
        >
          {cue.text}
        </button>
      ))}
    </div>
  );
});
