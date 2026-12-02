import { Search, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { LightNovelChapterRef, LightNovelVolume } from './types';
import sheetStyles from '../novel/components/ReaderSheets.module.css';
import styles from './LightNovelReader.module.css';

function useBodyLock() {
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);
}

export function LightNovelDirectorySheet({
  volumes,
  chapters,
  currentId,
  loading,
  error,
  onSelect,
  onClose,
}: {
  volumes: LightNovelVolume[];
  chapters: LightNovelChapterRef[];
  currentId: number;
  loading: boolean;
  error?: string;
  onSelect: (chapter: LightNovelChapterRef) => void;
  onClose: () => void;
}) {
  useBodyLock();
  const [query, setQuery] = useState('');
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const current = listRef.current?.querySelector('[data-current="true"]');
      current?.scrollIntoView({ block: 'center' });
    });
    return () => cancelAnimationFrame(frame);
  }, [chapters.length, currentId]);

  const keyword = query.trim().toLowerCase();
  const filtered = useMemo(() => {
    if (!keyword) return [];
    return chapters.filter((chapter) =>
      chapter.title.toLowerCase().includes(keyword),
    );
  }, [chapters, keyword]);

  const indexOf = useMemo(() => {
    const map = new Map<number, number>();
    chapters.forEach((chapter, index) => map.set(chapter.id, index));
    return map;
  }, [chapters]);

  const renderChapter = (chapter: LightNovelChapterRef) => {
    const current = chapter.id === currentId;
    const index = indexOf.get(chapter.id) ?? 0;
    return (
      <button
        key={chapter.id}
        type="button"
        className={sheetStyles.chapterRow}
        data-current={current}
        onClick={() => onSelect(chapter)}
      >
        <span className={sheetStyles.chapterIndex}>
          {String(index + 1).padStart(3, '0')}
        </span>
        <span className={sheetStyles.chapterTitle}>{chapter.title}</span>
        {current && <span className={sheetStyles.currentMark}>在读</span>}
      </button>
    );
  };

  return (
    <div className={sheetStyles.backdrop} onClick={onClose} data-reader-ui>
      <div
        className={sheetStyles.sheet}
        role="dialog"
        aria-modal="true"
        aria-label="目录"
        onClick={(event) => event.stopPropagation()}
      >
        <header className={sheetStyles.head}>
          <div className={sheetStyles.headText}>
            <span className={sheetStyles.kicker}>CONTENTS</span>
            <h2>目录</h2>
          </div>
          <span className={sheetStyles.subtitle}>共 {chapters.length} 章</span>
          <button
            type="button"
            className={sheetStyles.closeButton}
            onClick={onClose}
            aria-label="关闭目录"
          >
            <X size={17} />
          </button>
        </header>

        <div className={sheetStyles.searchRow}>
          <Search size={15} />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="搜章节名"
            aria-label="搜索章节"
          />
          {query && (
            <button
              type="button"
              className={sheetStyles.clearSearch}
              onClick={() => setQuery('')}
              aria-label="清空搜索"
            >
              <X size={14} />
            </button>
          )}
        </div>

        {loading && <p className={sheetStyles.loadHint}>目录加载中…</p>}
        {error && <p className={sheetStyles.commentError}>{error}</p>}
        {!loading && !error && chapters.length === 0 && (
          <p className={sheetStyles.empty}>目录还没出来。</p>
        )}

        <div ref={listRef} className={sheetStyles.list}>
          {keyword &&
            filtered.map((chapter) => renderChapter(chapter))}
          {keyword && filtered.length === 0 && (
            <p className={sheetStyles.empty}>没有匹配的章节。</p>
          )}
          {!keyword &&
            volumes.map((volume) => (
              <div key={volume.id} className={styles.volumeGroup}>
                <p className={styles.volumeTitle}>
                  {volume.title}
                  <small>{volume.chapters.length} 章</small>
                </p>
                {volume.chapters.map((chapter) =>
                  renderChapter({
                    id: chapter.id,
                    title: chapter.title,
                    volume: volume.title,
                  }),
                )}
              </div>
            ))}
        </div>
      </div>
    </div>
  );
}
