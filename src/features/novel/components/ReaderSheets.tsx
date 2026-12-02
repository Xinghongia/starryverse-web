import clsx from 'clsx';
import {
  BookmarkPlus,
  MessageCircle,
  Search,
  ThumbsUp,
  Trash2,
  X,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { getParagraphComments } from '../../../lib/fanqie/api';
import type {
  FanqieChapter,
  FanqieParagraphComment,
} from '../../../lib/fanqie/types';
import { formatCommentTime } from '../../../lib/format/date';
import { formatPlayCount } from '../../../lib/format/number';
import type { ReaderBookmark } from '../reader-bookmarks';
import { CommentRepliesSheet } from './CommentRepliesSheet';
import { useCommentAvatars } from './useCommentAvatars';
import styles from './ReaderSheets.module.css';

function useBodyLock() {
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);
}

function formatTime(value: number): string {
  if (!value) return '';
  const date = new Date(value);
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  const hour = String(date.getHours()).padStart(2, '0');
  const minute = String(date.getMinutes()).padStart(2, '0');
  return `${month}-${day} ${hour}:${minute}`;
}

interface DirectorySheetProps {
  chapters: FanqieChapter[];
  currentChapterId: string;
  loading: boolean;
  error?: string;
  onSelect: (chapter: FanqieChapter) => void;
  onClose: () => void;
}

export function DirectorySheet({
  chapters,
  currentChapterId,
  loading,
  error,
  onSelect,
  onClose,
}: DirectorySheetProps) {
  useBodyLock();
  const [query, setQuery] = useState('');
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const current = listRef.current?.querySelector('[data-current="true"]');
      current?.scrollIntoView({ block: 'center' });
    });
    return () => cancelAnimationFrame(frame);
  }, [chapters.length, currentChapterId]);

  const filtered = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    if (!keyword) return chapters;
    return chapters.filter(
      (chapter) =>
        chapter.title.toLowerCase().includes(keyword) ||
        chapter.id.includes(keyword),
    );
  }, [chapters, query]);

  return (
    <div className={styles.backdrop} onClick={onClose} data-reader-ui>
      <div
        className={styles.sheet}
        role="dialog"
        aria-modal="true"
        aria-label="目录"
        onClick={(event) => event.stopPropagation()}
      >
        <header className={styles.head}>
          <div className={styles.headText}>
            <span className={styles.kicker}>CONTENTS</span>
            <h2>目录</h2>
          </div>
          <span className={styles.subtitle}>
            {loading ? '加载中…' : `共 ${chapters.length} 章`}
          </span>
          <button
            type="button"
            className={styles.closeButton}
            onClick={onClose}
            aria-label="关闭目录"
          >
            <X size={17} />
          </button>
        </header>

        <div className={styles.searchRow}>
          <Search size={14} />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="搜章节名"
            aria-label="搜索章节"
          />
          {query && (
            <button
              type="button"
              className={styles.clearSearch}
              onClick={() => setQuery('')}
            >
              清除
            </button>
          )}
        </div>

        <div className={styles.list} ref={listRef}>
          {loading && <p className={styles.empty}>目录正在加载，稍等一下。</p>}
          {!loading && error && <p className={styles.empty}>{error}</p>}
          {!loading && !error && filtered.length === 0 && (
            <p className={styles.empty}>没有匹配的章节。</p>
          )}
          {filtered.map((chapter) => {
            const current = chapter.id === currentChapterId;
            return (
              <button
                key={chapter.id}
                type="button"
                className={styles.chapterRow}
                data-current={current}
                onClick={() => onSelect(chapter)}
              >
                <span className={styles.chapterIndex}>
                  {String(chapter.index + 1).padStart(3, '0')}
                </span>
                <span className={styles.chapterTitle}>{chapter.title}</span>
                {current && <span className={styles.currentMark}>在读</span>}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

interface BookmarkSheetProps {
  bookmarks: ReaderBookmark[];
  canAdd: boolean;
  onAdd: () => void;
  onSelect: (bookmark: ReaderBookmark) => void;
  onRemove: (id: string) => void;
  onClose: () => void;
}

export function BookmarkSheet({
  bookmarks,
  canAdd,
  onAdd,
  onSelect,
  onRemove,
  onClose,
}: BookmarkSheetProps) {
  useBodyLock();

  return (
    <div className={styles.backdrop} onClick={onClose} data-reader-ui>
      <div
        className={styles.sheet}
        role="dialog"
        aria-modal="true"
        aria-label="书签"
        onClick={(event) => event.stopPropagation()}
      >
        <header className={styles.head}>
          <div className={styles.headText}>
            <span className={styles.kicker}>BOOKMARKS</span>
            <h2>书签</h2>
          </div>
          <span className={styles.subtitle}>共 {bookmarks.length} 条</span>
          <button
            type="button"
            className={styles.closeButton}
            onClick={onClose}
            aria-label="关闭书签"
          >
            <X size={17} />
          </button>
        </header>

        <div className={styles.bookmarkActions}>
          <button
            type="button"
            className={styles.addButton}
            onClick={onAdd}
            disabled={!canAdd}
          >
            <BookmarkPlus size={15} />
            把当前位置加入书签
          </button>
          <span>书签会记住章节和本章进度</span>
        </div>

        <div className={styles.list}>
          {bookmarks.length === 0 && (
            <p className={styles.empty}>
              还没有书签。读到想记住的地方，点上面的按钮存一下。
            </p>
          )}
          {bookmarks.map((bookmark) => (
            <div key={bookmark.id} className={styles.bookmarkRow}>
              <button
                type="button"
                className={styles.bookmarkMain}
                onClick={() => onSelect(bookmark)}
              >
                <span className={styles.bookmarkTitle}>
                  {bookmark.chapterTitle}
                </span>
                <span className={styles.bookmarkExcerpt}>
                  {bookmark.excerpt || '没有摘录'}
                </span>
                <span className={styles.bookmarkMeta}>
                  本章 {Math.round(bookmark.fraction * 100)}%
                  {bookmark.createdAt
                    ? ` · ${formatTime(bookmark.createdAt)}`
                    : ''}
                </span>
              </button>
              <button
                type="button"
                className={styles.deleteButton}
                onClick={() => onRemove(bookmark.id)}
                aria-label={`删除书签：${bookmark.chapterTitle}`}
                title="删除书签"
              >
                <Trash2 size={15} />
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

interface ParagraphCommentsSheetProps {
  bookId: string;
  chapterId: string;
  version: string;
  paraIndex: number;
  count: number;
  excerpt: string;
  onClose: () => void;
}

export function ParagraphCommentsSheet({
  bookId,
  chapterId,
  version,
  paraIndex,
  count,
  excerpt,
  onClose,
}: ParagraphCommentsSheetProps) {
  useBodyLock();
  const [items, setItems] = useState<FanqieParagraphComment[]>([]);
  const [cursor, setCursor] = useState('');
  const [hasMore, setHasMore] = useState(false);
  const [total, setTotal] = useState(count);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [reloadToken, setReloadToken] = useState(0);
  const [replyTarget, setReplyTarget] =
    useState<FanqieParagraphComment | null>(null);
  const avatars = useCommentAvatars(items);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    // oxlint-disable-next-line react/set-state-in-effect
    setLoading(true);
    setError('');
    setItems([]);
    setCursor('');
    setHasMore(false);
    setTotal(count);
    getParagraphComments(
      bookId,
      chapterId,
      { paraIndex, version, count: 20 },
      controller.signal,
    )
      .then((page) => {
        if (controller.signal.aborted) return;
        setItems(page.items);
        setCursor(page.cursor);
        setHasMore(page.hasMore);
        setTotal(page.total || count);
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setError(reason instanceof Error ? reason.message : '段评加载失败');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [bookId, chapterId, version, paraIndex, count, reloadToken]);

  const loadMore = useCallback(() => {
    if (!hasMore || !cursor || loadingMore) return;
    setLoadingMore(true);
    getParagraphComments(bookId, chapterId, {
      paraIndex,
      version,
      cursor,
      count: 20,
    })
      .then((page) => {
        setItems((current) => {
          const seen = new Set(current.map((item) => item.id));
          return [
            ...current,
            ...page.items.filter((item) => !seen.has(item.id)),
          ];
        });
        setCursor(page.cursor);
        setHasMore(page.hasMore);
        setTotal(page.total || total);
      })
      .catch((reason: unknown) => {
        setError(reason instanceof Error ? reason.message : '段评加载失败');
      })
      .finally(() => setLoadingMore(false));
  }, [
    bookId,
    chapterId,
    paraIndex,
    version,
    hasMore,
    cursor,
    loadingMore,
    total,
  ]);

  const maybeLoadMore = useCallback(() => {
    const node = listRef.current;
    if (!node || !hasMore || !cursor || loadingMore) return;
    if (node.scrollTop + node.clientHeight >= node.scrollHeight - 160) {
      loadMore();
    }
  }, [hasMore, cursor, loadingMore, loadMore]);

  useEffect(() => {
    maybeLoadMore();
  }, [items.length, maybeLoadMore]);

  return (
    <>
    <div className={styles.backdrop} onClick={onClose} data-reader-ui>
      <div
        className={clsx(styles.sheet, styles.commentSheet)}
        role="dialog"
        aria-modal="true"
        aria-label="段评"
        onClick={(event) => event.stopPropagation()}
      >
        <header className={styles.head}>
          <div className={styles.headText}>
            <span className={styles.kicker}>PARAGRAPH</span>
            <h2>段评</h2>
          </div>
          <span className={styles.subtitle}>共 {total} 条 · 只读</span>
          <button
            type="button"
            className={styles.closeButton}
            onClick={onClose}
            aria-label="关闭段评"
          >
            <X size={17} />
          </button>
        </header>

        {excerpt && <p className={styles.excerpt}>{excerpt}</p>}

        <div
          className={styles.list}
          ref={listRef}
          onScroll={maybeLoadMore}
        >
          {loading && <p className={styles.empty}>段评正在加载，稍等一下。</p>}
          {!loading && error && items.length === 0 && (
            <div className={styles.commentError}>
              <span>{error}</span>
              <button
                type="button"
                onClick={() => setReloadToken((value) => value + 1)}
              >
                重试
              </button>
            </div>
          )}
          {!loading && !error && items.length === 0 && (
            <p className={styles.empty}>这一段还没有段评。</p>
          )}
          {items.map((comment) => (
            <ParagraphCommentRow
              key={comment.id}
              comment={comment}
              avatarUrl={avatars[comment.userId] || comment.userAvatar}
              onOpen={() => setReplyTarget(comment)}
            />
          ))}
          {!loading && items.length > 0 && error && (
            <p className={styles.commentErrorText}>{error}</p>
          )}
          {!loading && hasMore && cursor && (
            <p className={styles.loadHint}>
              {loadingMore ? '正在加载…' : '继续下滑加载更多段评'}
            </p>
          )}
          {!loading && items.length > 0 && !hasMore && (
            <p className={styles.endHint}>已经到底了</p>
          )}
          {!loading && items.length > 0 && (
            <p className={styles.readOnlyNote}>
              段评来自番茄小说，这里只读，不能点赞或回复。
            </p>
          )}
        </div>
      </div>
    </div>
    {replyTarget && (
      <CommentRepliesSheet
        bookId={bookId}
        groupId={bookId}
        commentId={replyTarget.id}
        commentSource={503}
        commentType={1}
        parentAuthor={replyTarget.userName}
        parentText={replyTarget.text}
        onClose={() => setReplyTarget(null)}
      />
    )}
    </>
  );
}

function ParagraphCommentRow({
  comment,
  avatarUrl,
  onOpen,
}: {
  comment: FanqieParagraphComment;
  avatarUrl: string;
  onOpen: () => void;
}) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect
    setFailed(false);
  }, [avatarUrl]);

  return (
    <article
      className={styles.commentRow}
      role="button"
      tabIndex={0}
      aria-label={`查看 ${comment.userName || '书友'} 的段评和回复`}
      onClick={onOpen}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onOpen();
        }
      }}
    >
      <div className={styles.commentAvatar}>
        {avatarUrl && !failed ? (
          <img
            src={avatarUrl}
            alt=""
            loading="lazy"
            onError={() => setFailed(true)}
          />
        ) : (
          <span>{(comment.userName || '书').slice(0, 1)}</span>
        )}
      </div>
      <div className={styles.commentBody}>
        <header className={styles.commentHead}>
          <strong>{comment.userName || '书友'}</strong>
          {comment.isAuthor && <span className={styles.commentAuthor}>作者</span>}
          <time>{formatCommentTime(comment.createdAt)}</time>
        </header>
        <p className={styles.commentText}>{comment.text}</p>
        <footer className={styles.commentMeta}>
          <span>
            <ThumbsUp size={11} />
            {comment.diggCount > 0
              ? formatPlayCount(comment.diggCount)
              : '赞'}
          </span>
          {comment.replyCount > 0 && (
            <span>
              <MessageCircle size={11} />
              {formatPlayCount(comment.replyCount)}
            </span>
          )}
          <span className={styles.commentOpenHint}>
            {comment.replyCount > 0
              ? `查看 ${formatPlayCount(comment.replyCount)} 条回复`
              : '查看'}
          </span>
        </footer>
      </div>
    </article>
  );
}
