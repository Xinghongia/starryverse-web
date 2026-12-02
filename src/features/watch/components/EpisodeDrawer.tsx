import { X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { ErrorState } from '../../../components/feedback/ErrorState';
import { EpisodeGrid } from '../../../components/media/EpisodeGrid';
import { Skeleton } from '../../../components/ui/Skeleton';
import type { VideoEpisode } from '../../../lib/myuko';
import styles from './EpisodeDrawer.module.css';

export function EpisodeDrawer({
  open,
  onClose,
  episodes,
  activeNum,
  watchedNum,
  loading,
  error,
  onRetry,
  onSelect,
  title,
}: {
  open: boolean;
  onClose: () => void;
  episodes: VideoEpisode[];
  activeNum: number | null;
  watchedNum?: number | null;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onSelect: (episode: VideoEpisode) => void;
  title: string;
}) {
  const bodyRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  // 打开抽屉时把当前集滚到可视区域中间；剧集还在加载时等加载完再定位。
  useEffect(() => {
    if (!open || loading || episodes.length === 0) return;
    const body = bodyRef.current;
    if (!body) return;
    const target = body.querySelector<HTMLElement>('[aria-current="true"]');
    if (!target) return;
    const bodyRect = body.getBoundingClientRect();
    const targetRect = target.getBoundingClientRect();
    const centered =
      body.scrollTop +
      targetRect.top -
      bodyRect.top -
      (bodyRect.height - targetRect.height) / 2;
    const maxTop = Math.max(0, body.scrollHeight - body.clientHeight);
    body.scrollTo({
      top: Math.min(maxTop, Math.max(0, centered)),
      behavior: 'auto',
    });
  }, [open, loading, episodes, activeNum]);

  // 全屏时 portal 到全屏元素内部，否则面板会被挡在全屏层外。
  const container = document.fullscreenElement ?? document.body;

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          className={styles.backdrop}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          onClick={onClose}
        >
          <motion.aside
            className={styles.panel}
            role="dialog"
            aria-modal="true"
            aria-label="选集"
            initial={{ opacity: 0, y: 28 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 28 }}
            transition={{ duration: 0.22, ease: [0.22, 0.8, 0.24, 1] }}
            onClick={(event) => event.stopPropagation()}
          >
            <header className={styles.header}>
              <div>
                <span className={styles.kicker}>EPISODES</span>
                <h2 className={styles.title}>选集</h2>
              </div>
              <button
                type="button"
                className={styles.close}
                onClick={onClose}
                aria-label="关闭选集"
              >
                <X size={18} />
              </button>
            </header>

            <div ref={bodyRef} className={styles.body}>
              {loading && (
                <div className={styles.skeletonGrid}>
                  {Array.from({ length: 18 }, (_, index) => (
                    <Skeleton key={index} className={styles.skeletonCell} />
                  ))}
                </div>
              )}
              {!loading && error && (
                <ErrorState
                  title="剧集没加载出来"
                  message={error}
                  onRetry={onRetry}
                />
              )}
              {!loading && !error && episodes.length === 0 && (
                <p className={styles.empty}>这条线路还没有剧集。</p>
              )}
              {!loading && !error && episodes.length > 0 && (
                <EpisodeGrid
                  episodes={episodes}
                  activeNum={activeNum}
                  watchedNum={watchedNum}
                  onSelect={onSelect}
                />
              )}
            </div>

            <footer className={styles.footer}>
              <span>{title}</span>
              <span>共 {episodes.length} 集</span>
            </footer>
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>,
    container,
  );
}
