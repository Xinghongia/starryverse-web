import { MessageCircle, Star, ThumbsUp } from 'lucide-react';
import { useEffect, useState } from 'react';
import { getBookReviews, getDramaReviews } from '../../../lib/fanqie/api';
import type {
  FanqieReview,
  FanqieReviewPage,
} from '../../../lib/fanqie/types';
import { formatCommentTime } from '../../../lib/format/date';
import { formatPlayCount } from '../../../lib/format/number';
import { CommentRepliesSheet } from './CommentRepliesSheet';
import { useCommentAvatars } from './useCommentAvatars';
import styles from './BookReviews.module.css';

const PAGE_SIZE = 4;

type ReviewVariant = 'book' | 'drama';

const COPY: Record<
  ReviewVariant,
  {
    title: string;
    note: string;
    empty: string;
    more: string;
    member: string;
  }
> = {
  book: {
    title: '书评',
    note: '只读书评 · 来自番茄小说',
    empty: '这本书还没有书评。',
    more: '加载更多书评',
    member: '书友',
  },
  drama: {
    title: '剧评',
    note: '只读剧评 · 来自番茄短剧',
    empty: '这部剧还没有剧评。',
    more: '加载更多剧评',
    member: '剧友',
  },
};

function readLabel(seconds: number): string {
  if (seconds <= 0) return '';
  const hours = Math.floor(seconds / 3600);
  if (hours >= 1) return `阅读 ${hours} 小时后点评`;
  const minutes = Math.floor(seconds / 60);
  if (minutes >= 1) return `阅读 ${minutes} 分钟后点评`;
  return `阅读 ${seconds} 秒后点评`;
}

function ScoreStars({ score }: { score: number }) {
  if (score <= 0) return null;
  const filled = Math.round(score / 2);
  return (
    <span className={styles.stars} aria-label={`${score} 分`}>
      {Array.from({ length: 5 }, (_, index) => (
        <Star
          key={index}
          size={10}
          fill={index < filled ? 'currentColor' : 'none'}
        />
      ))}
    </span>
  );
}

function ReviewCard({
  review,
  avatarUrl,
  variant,
  onOpen,
}: {
  review: FanqieReview;
  avatarUrl: string;
  variant: ReviewVariant;
  onOpen: () => void;
}) {
  const [failed, setFailed] = useState(false);
  const copy = COPY[variant];
  // 上游 HEIC 头像会先加载失败；批量换成 JPEG/PNG 后要重置失败态，
  // 否则卡片会一直停在首字兜底。
  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect
    setFailed(false);
  }, [avatarUrl]);
  return (
    <article
      className={styles.review}
      role="button"
      tabIndex={0}
      aria-label={`查看 ${review.userName || copy.member} 的${copy.title}和回复`}
      onClick={onOpen}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onOpen();
        }
      }}
    >
      <div className={styles.avatar}>
        {avatarUrl && !failed ? (
          <img
            src={avatarUrl}
            alt=""
            loading="lazy"
            onError={() => setFailed(true)}
          />
        ) : (
          <span>{(review.userName || copy.member).slice(0, 1)}</span>
        )}
      </div>
      <div className={styles.reviewBody}>
        <header className={styles.reviewHead}>
          <strong>{review.userName || copy.member}</strong>
          {review.isAuthor && <span className={styles.authorTag}>作者</span>}
          {variant === 'book' && <ScoreStars score={review.score} />}
          <time>{formatCommentTime(review.createdAt)}</time>
        </header>
        <p className={styles.text}>{review.text}</p>
        <footer className={styles.reviewFoot}>
          {variant === 'book' && readLabel(review.readSeconds) && (
            <span>{readLabel(review.readSeconds)}</span>
          )}
          <span>
            <ThumbsUp size={11} />
            {review.diggCount > 0 ? formatPlayCount(review.diggCount) : '赞'}
          </span>
          {review.replyCount > 0 && (
            <span>
              <MessageCircle size={11} />
              {formatPlayCount(review.replyCount)}
            </span>
          )}
          <span className={styles.openHint}>
            {review.replyCount > 0
              ? `查看 ${formatPlayCount(review.replyCount)} 条回复`
              : '查看'}
          </span>
        </footer>
      </div>
    </article>
  );
}

export function BookReviews({
  bookId,
  variant = 'book',
}: {
  bookId: string;
  variant?: ReviewVariant;
}) {
  const copy = COPY[variant];
  const [page, setPage] = useState<FanqieReviewPage | null>(null);
  const [items, setItems] = useState<FanqieReview[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [reloadToken, setReloadToken] = useState(0);
  const [replyTarget, setReplyTarget] = useState<FanqieReview | null>(null);
  // 上游书评/剧评头像多为 HEIC，Chrome 解不了；按 userId 批量换 JPEG/PNG。
  const avatars = useCommentAvatars(items);

  useEffect(() => {
    if (!bookId) return;
    const controller = new AbortController();
    // oxlint-disable-next-line react/set-state-in-effect
    setLoading(true);
    setError('');
    setItems([]);
    setPage(null);
    const request =
      variant === 'drama'
        ? getDramaReviews(bookId, { count: PAGE_SIZE }, controller.signal)
        : getBookReviews(
            bookId,
            { offset: 0, count: PAGE_SIZE },
            controller.signal,
          );
    request
      .then((value) => {
        if (controller.signal.aborted) return;
        setPage(value);
        setItems(value.items);
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setError(reason instanceof Error ? reason.message : '书评加载失败');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [bookId, variant, reloadToken]);

  const loadMore = () => {
    if (!page?.hasMore || loadingMore) return;
    // 剧评靠 cursor 翻页；cursor 为空时再请求只会拿回第一页。
    if (variant === 'drama' && !page.nextCursor) return;
    setLoadingMore(true);
    const request =
      variant === 'drama'
        ? getDramaReviews(bookId, {
            cursor: page.nextCursor,
            count: PAGE_SIZE,
          })
        : getBookReviews(bookId, {
            offset: page.nextOffset || items.length,
            count: PAGE_SIZE,
          });
    request
      .then((value) => {
        // 翻页回包可能不带总数；保留第一页的总数/摘要。
        setPage((current) => ({
          ...value,
          total: value.total > 0 ? value.total : (current?.total ?? 0),
          context: value.context || current?.context || '',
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
        setError(reason instanceof Error ? reason.message : '书评加载失败');
      })
      .finally(() => setLoadingMore(false));
  };

  const summary =
    page?.context ||
    (page && page.total > 0 ? `${formatPlayCount(page.total)} 条书评` : '');

  return (
    <section className={styles.reviews}>
      <header className={styles.head}>
        <div>
          <span className={styles.kicker}>REVIEWS</span>
          <h2>
            {copy.title}
            {summary && <small>{summary}</small>}
          </h2>
        </div>
        <span className={styles.note}>{copy.note}</span>
      </header>

      {loading && (
        <div className={styles.skeletons} aria-hidden="true">
          {Array.from({ length: 4 }, (_, index) => (
            <span key={index} />
          ))}
        </div>
      )}

      {!loading && error && items.length === 0 && (
        <div className={styles.errorBox}>
          <span>{error}</span>
          <button type="button" onClick={() => setReloadToken((n) => n + 1)}>
            重试
          </button>
        </div>
      )}

      {!loading && !error && items.length === 0 && (
        <p className={styles.empty}>{copy.empty}</p>
      )}

      {items.length > 0 && (
        <div className={styles.list}>
          {items.map((review) => (
            <ReviewCard
              key={review.id || `${review.userName}-${review.createdAt}`}
              review={review}
              avatarUrl={avatars[review.userId] || review.userAvatar}
              variant={variant}
              onOpen={() => setReplyTarget(review)}
            />
          ))}
        </div>
      )}

      {items.length > 0 && error && (
        <p className={styles.inlineError}>{error}</p>
      )}

      {page?.hasMore && (
        <button
          type="button"
          className={styles.moreButton}
          onClick={loadMore}
          disabled={loadingMore}
        >
          {loadingMore ? '正在加载…' : copy.more}
        </button>
      )}

      {replyTarget && (
        <CommentRepliesSheet
          bookId={bookId}
          groupId={bookId}
          commentId={replyTarget.id}
          commentSource={501}
          commentType={2}
          variant={variant}
          parentAuthor={replyTarget.userName}
          parentText={replyTarget.text}
          onClose={() => setReplyTarget(null)}
        />
      )}
    </section>
  );
}
