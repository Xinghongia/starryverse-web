import { ChevronDown, ChevronUp, MessageCircle, ThumbsUp, X } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import {
  getCommentReplies,
  getDramaReviewReplies,
} from '../../../lib/fanqie/api';
import type {
  FanqieCommentReply,
  FanqieCommentReplyPage,
} from '../../../lib/fanqie/types';
import { formatCommentTime } from '../../../lib/format/date';
import { formatPlayCount } from '../../../lib/format/number';
import { useCommentAvatars } from './useCommentAvatars';
import styles from './CommentRepliesSheet.module.css';

function useBodyLock() {
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);
}

interface CommentRepliesSheetProps {
  bookId: string;
  groupId: string;
  commentId: string;
  commentSource: number;
  commentType: number;
  /** 短剧剧评的回复走 series 接口，其余参数不用。 */
  variant?: 'book' | 'drama';
  parentAuthor?: string;
  parentText?: string;
  onClose: () => void;
}

export function CommentRepliesSheet({
  bookId,
  groupId,
  commentId,
  commentSource,
  commentType,
  variant = 'book',
  parentAuthor,
  parentText,
  onClose,
}: CommentRepliesSheetProps) {
  useBodyLock();
  const member = variant === 'drama' ? '剧友' : '书友';
  const loadReplies = useCallback(
    (targetId: string, cursor?: string, signal?: AbortSignal) =>
      variant === 'drama'
        ? getDramaReviewReplies(
            bookId,
            targetId,
            { cursor, count: 20 },
            signal,
          )
        : getCommentReplies(
            bookId,
            targetId,
            {
              groupId,
              source: commentSource,
              type: commentType,
              cursor,
              count: 20,
            },
            signal,
          ),
    [bookId, commentSource, commentType, groupId, variant],
  );
  const [page, setPage] = useState<FanqieCommentReplyPage | null>(null);
  const [items, setItems] = useState<FanqieCommentReply[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [reloadToken, setReloadToken] = useState(0);
  // 先补当前列表的头像；展开子评论时由每条回复自己再补，避免一打开就
  // 同时请求几十个用户，首屏头像迟迟不出现。
  const avatars = useCommentAvatars(items);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    // oxlint-disable-next-line react/set-state-in-effect
    setLoading(true);
    setError('');
    setItems([]);
    setPage(null);
    loadReplies(commentId, undefined, controller.signal)
      .then((value) => {
        if (controller.signal.aborted) return;
        setPage(value);
        setItems(value.items);
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setError(reason instanceof Error ? reason.message : '回复加载失败');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [commentId, loadReplies, reloadToken]);

  const loadMore = useCallback(() => {
    if (!page?.hasMore || !page.cursor || loadingMore) return;
    setLoadingMore(true);
    loadReplies(commentId, page.cursor)
      .then((value) => {
        setPage((current) => ({
          ...value,
          total: value.total > 0 ? value.total : (current?.total ?? 0),
        }));
        setItems((current) => {
          const seen = new Set(current.map((item) => item.id));
          return [
            ...current,
            ...value.items.filter((item) => !seen.has(item.id)),
          ];
        });
      })
      .catch((reason: unknown) => {
        setError(reason instanceof Error ? reason.message : '回复加载失败');
      })
      .finally(() => setLoadingMore(false));
  }, [commentId, loadReplies, page, loadingMore]);

  const maybeLoadMore = useCallback(() => {
    const node = listRef.current;
    if (!node || !page?.hasMore || !page.cursor || loadingMore) return;
    if (node.scrollTop + node.clientHeight >= node.scrollHeight - 140) {
      loadMore();
    }
  }, [page, loadingMore, loadMore]);

  useEffect(() => {
    maybeLoadMore();
  }, [items.length, maybeLoadMore]);

  return createPortal(
    <div className={styles.backdrop} onClick={onClose} data-reader-ui>
      <div
        className={styles.sheet}
        role="dialog"
        aria-modal="true"
        aria-label="评论回复"
        onClick={(event) => event.stopPropagation()}
      >
        <header className={styles.head}>
          <div className={styles.headText}>
            <span className={styles.kicker}>REPLIES</span>
            <h2>评论回复</h2>
          </div>
          <span className={styles.subtitle}>
            共 {page?.total ?? 0} 条 · 只读
          </span>
          <button
            type="button"
            className={styles.closeButton}
            onClick={onClose}
            aria-label="关闭回复"
          >
            <X size={17} />
          </button>
        </header>

        {parentText && (
          <div className={styles.parent}>
            <strong>{parentAuthor || member}</strong>
            <p>{parentText}</p>
          </div>
        )}

        <div className={styles.list} ref={listRef} onScroll={maybeLoadMore}>
          {loading && <p className={styles.empty}>回复正在加载，稍等一下。</p>}
          {!loading && error && items.length === 0 && (
            <div className={styles.errorBox}>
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
            <p className={styles.empty}>这条评论还没有回复。</p>
          )}
          {items.map((reply, index) => (
            <ReplyThread
              key={reply.id || `${reply.createdAt}-${index}`}
              reply={reply}
              depth={0}
              loadReplies={loadReplies}
              member={member}
              avatars={avatars}
            />
          ))}
          {!loading && items.length > 0 && page?.hasMore && (
            <p className={styles.loadHint}>
              {loadingMore ? '正在加载…' : '继续下滑加载更多回复'}
            </p>
          )}
          {!loading && items.length > 0 && !page?.hasMore && (
            <p className={styles.endHint}>已经到底了</p>
          )}
          {!loading && items.length > 0 && (
            <p className={styles.readOnlyNote}>
              回复来自
              {variant === 'drama' ? '番茄短剧' : '番茄小说'}
              ，这里只读，不能点赞或回复。
            </p>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}

function ReplyThread({
  reply,
  depth,
  loadReplies,
  member,
  avatars,
}: {
  reply: FanqieCommentReply;
  depth: number;
  loadReplies: (
    commentId: string,
    cursor?: string,
  ) => Promise<FanqieCommentReplyPage>;
  member: string;
  avatars: Record<string, string>;
}) {
  const [failed, setFailed] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [children, setChildren] = useState<FanqieCommentReply[]>(
    reply.subReplies,
  );
  const [loaded, setLoaded] = useState(reply.subReplies.length > 0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const childAvatars = useCommentAvatars(children);
  const avatarUrl = avatars[reply.userId] || reply.userAvatar;
  const count = reply.replyCount || reply.subReplies.length;
  const canExpand = depth < 3 && count > 0;

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect
    setFailed(false);
  }, [avatarUrl]);

  const toggle = () => {
    if (!canExpand) return;
    if (expanded) {
      setExpanded(false);
      return;
    }
    setExpanded(true);
    if (loaded || loading) return;
    setLoading(true);
    setError('');
    loadReplies(reply.id)
      .then((page) => {
        setChildren(page.items.length > 0 ? page.items : reply.subReplies);
        setLoaded(true);
      })
      .catch((reason: unknown) => {
        setError(reason instanceof Error ? reason.message : '子评论加载失败');
      })
      .finally(() => setLoading(false));
  };

  return (
    <article className={styles.reply} data-depth={depth}>
      <div className={styles.avatar}>
        {avatarUrl && !failed ? (
          <img
            src={avatarUrl}
            alt=""
            loading="lazy"
            onError={() => setFailed(true)}
          />
        ) : (
          <span>{(reply.userName || '书').slice(0, 1)}</span>
        )}
      </div>
      <div className={styles.replyBody}>
        <header className={styles.replyHead}>
          <strong>{reply.userName || member}</strong>
          {reply.isAuthor && <span className={styles.authorTag}>作者</span>}
          <time>{formatCommentTime(reply.createdAt)}</time>
        </header>
        <p className={styles.replyText}>{reply.text}</p>
        <footer className={styles.replyMeta}>
          <span>
            <ThumbsUp size={11} />
            {reply.diggCount > 0 ? formatPlayCount(reply.diggCount) : '赞'}
          </span>
          {count > 0 && (
            <span>
              <MessageCircle size={11} />
              {formatPlayCount(count)}
            </span>
          )}
          {canExpand && (
            <button type="button" className={styles.expandButton} onClick={toggle}>
              {expanded ? (
                <ChevronUp size={12} />
              ) : (
                <ChevronDown size={12} />
              )}
              {expanded ? '收起子评论' : `查看 ${count} 条子评论`}
            </button>
          )}
        </footer>
        {expanded && (
          <div className={styles.children}>
            {loading && <p className={styles.childHint}>子评论加载中…</p>}
            {!loading && error && (
              <p className={styles.childHint}>{error}</p>
            )}
            {!loading &&
              !error &&
              children.map((child, index) => (
                <ReplyThread
                  key={child.id || `${child.createdAt}-${index}`}
                  reply={child}
                  depth={depth + 1}
                  loadReplies={loadReplies}
                  member={member}
                  avatars={childAvatars}
                />
              ))}
            {!loading && !error && children.length === 0 && (
              <p className={styles.childHint}>没有更多子评论。</p>
            )}
          </div>
        )}
      </div>
    </article>
  );
}
