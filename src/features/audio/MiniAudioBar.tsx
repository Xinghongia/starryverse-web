import { Pause, Play, SkipForward, X } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { useAudioPlayer } from './AudioPlayerProvider';
import styles from './MiniAudioBar.module.css';

export function MiniAudioBar() {
  const { session, toggle, nextChapter, close } = useAudioPlayer();
  const location = useLocation();

  if (!session) return null;
  if (location.pathname === `/novel/${session.bookId}/listen`) return null;
  const chapter = session.chapters[session.index];
  const canNext = session.index + 1 < session.chapters.length;

  return (
    <div className={styles.bar} role="region" aria-label="正在收听">
      <Link
        to={`/novel/${session.bookId}/listen`}
        className={styles.main}
        aria-label={`打开听书页：${session.title}`}
      >
        <span className={styles.cover}>
          {session.cover ? (
            <img src={session.cover} alt="" />
          ) : (
            <span>{session.title.slice(0, 1) || '听'}</span>
          )}
          {session.playing && <span className={styles.wave} aria-hidden="true" />}
        </span>
        <span className={styles.text}>
          <strong>{session.title}</strong>
          <small>
            {session.error
              ? session.error
              : session.loading
                ? '正在加载…'
                : chapter?.title || '准备播放'}
          </small>
        </span>
      </Link>
      <div className={styles.actions}>
        <button
          type="button"
          onClick={toggle}
          aria-label={session.playing ? '暂停' : '播放'}
          data-main="true"
        >
          {session.playing ? <Pause size={18} /> : <Play size={18} />}
        </button>
        <button
          type="button"
          onClick={nextChapter}
          disabled={!canNext}
          aria-label="下一章"
        >
          <SkipForward size={17} />
        </button>
        <button type="button" onClick={close} aria-label="关闭播放器">
          <X size={16} />
        </button>
      </div>
    </div>
  );
}
