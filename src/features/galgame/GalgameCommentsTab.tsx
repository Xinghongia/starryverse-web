import { useCallback, useEffect, useState } from 'react';
import { EmptyState } from '../../components/feedback/EmptyState';
import { ErrorState } from '../../components/feedback/ErrorState';
import { Button } from '../../components/ui/Button';
import { Skeleton } from '../../components/ui/Skeleton';
import { formatCommentTime } from '../../lib/format/date';
import { getWorkComments, getWorkRatings } from '../../lib/galgame/api';
import type {
  GalgameRating,
  GalgameWallComment,
} from '../../lib/galgame/types';
import styles from './galgame.module.css';

function timeText(value: string): string {
  const timestamp = new Date(value).getTime();
  return Number.isFinite(timestamp) ? formatCommentTime(timestamp) : '';
}

function nodeText(node: unknown): string {
  if (!node || typeof node !== 'object') return '';
  const record = node as Record<string, unknown>;
  if (typeof record.value === 'string') return record.value;
  if (typeof record.text === 'string') return record.text;
  if (Array.isArray(record.children)) {
    const inner = record.children.map(nodeText).join('');
    return record.object === 'paragraph' || record.object === 'heading'
      ? `${inner}\n`
      : inner;
  }
  return '';
}

function commentText(comment: GalgameWallComment): string {
  const text = nodeText(comment.content)
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return text || '（这条评论没有文字内容）';
}

function recommendLabel(value: string | undefined): string {
  if (value === 'yes') return '推荐';
  if (value === 'no') return '不推荐';
  return '中立';
}

function CommentSkeleton({ count }: { count: number }) {
  return (
    <div className={styles.commentList} aria-hidden="true">
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className={styles.commentItem}>
          <Skeleton style={{ width: 120, height: 12 }} />
          <Skeleton style={{ width: '92%', height: 12, marginTop: 10 }} />
          <Skeleton style={{ width: '64%', height: 12, marginTop: 6 }} />
        </div>
      ))}
    </div>
  );
}

export function GalgameCommentsTab({ workId }: { workId: string }) {
  const [ratings, setRatings] = useState<GalgameRating[]>([]);
  const [ratingTotal, setRatingTotal] = useState(0);
  const [ratingPage, setRatingPage] = useState(1);
  const [ratingStatus, setRatingStatus] = useState<
    'loading' | 'success' | 'error'
  >('loading');
  const [ratingError, setRatingError] = useState('');
  const [ratingMore, setRatingMore] = useState(false);

  const [comments, setComments] = useState<GalgameWallComment[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [commentsStatus, setCommentsStatus] = useState<
    'loading' | 'success' | 'error'
  >('loading');
  const [commentsError, setCommentsError] = useState('');
  const [commentsMore, setCommentsMore] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    // oxlint-disable-next-line react/set-state-in-effect
    setRatingStatus('loading');
    setCommentsStatus('loading');
    setRatingError('');
    setCommentsError('');
    setRatingPage(1);
    setCursor(null);
    void getWorkRatings(workId, 1)
      .then((data) => {
        if (controller.signal.aborted) return;
        setRatings(data.items ?? []);
        setRatingTotal(data.total ?? 0);
        setRatingStatus('success');
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setRatingError(
          reason instanceof Error ? reason.message : '评分加载失败',
        );
        setRatingStatus('error');
      });
    void getWorkComments(workId)
      .then((data) => {
        if (controller.signal.aborted) return;
        setComments(data.items ?? []);
        setCursor(data.next_cursor ?? null);
        setCommentsStatus('success');
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setCommentsError(
          reason instanceof Error ? reason.message : '评论加载失败',
        );
        setCommentsStatus('error');
      });
    return () => controller.abort();
  }, [workId, reloadKey]);

  const reload = useCallback(() => {
    setReloadKey((value) => value + 1);
  }, []);

  const loadMoreRatings = async () => {
    if (ratingMore) return;
    setRatingMore(true);
    try {
      const next = ratingPage + 1;
      const data = await getWorkRatings(workId, next);
      setRatings((current) => [...current, ...(data.items ?? [])]);
      setRatingTotal(data.total ?? ratingTotal);
      setRatingPage(next);
    } catch {
      // 保留已加载的评分，下次再点。
    } finally {
      setRatingMore(false);
    }
  };

  const loadMoreComments = async () => {
    if (commentsMore || !cursor) return;
    setCommentsMore(true);
    try {
      const data = await getWorkComments(workId, cursor);
      setComments((current) => [...current, ...(data.items ?? [])]);
      setCursor(data.next_cursor ?? null);
    } catch {
      // 保留已加载的评论，下次再点。
    } finally {
      setCommentsMore(false);
    }
  };

  return (
    <div className={styles.commentColumns}>
      <section className={styles.commentSection}>
        <div className={styles.resultHead}>
          <span>
            作品评分
            {ratingStatus === 'success'
              ? ` · 共 ${ratingTotal.toLocaleString('zh-CN')} 条`
              : ''}
          </span>
          <span>只读</span>
        </div>

        {ratingStatus === 'loading' && <CommentSkeleton count={3} />}

        {ratingStatus === 'error' && (
          <ErrorState
            title="评分没加载出来"
            message={ratingError}
            onRetry={reload}
          />
        )}

        {ratingStatus === 'success' && ratings.length === 0 && (
          <EmptyState
            title="还没有人评分"
            description="评分需要登录 kungal 才能发布，这里只做展示。"
          />
        )}

        {ratingStatus === 'success' && ratings.length > 0 && (
          <div className={styles.commentList}>
            {ratings.map((rating) => (
              <article key={rating.id} className={styles.commentItem}>
                <div className={styles.commentHead}>
                  <strong className={styles.commentAuthor}>
                    {rating.author?.name || '匿名'}
                  </strong>
                  <span className={styles.commentScore}>
                    {rating.overall} 分
                  </span>
                  <span className={styles.commentBadge}>
                    {recommendLabel(rating.recommend)}
                  </span>
                  {rating.spoiler_level && rating.spoiler_level !== 'none' && (
                    <span className={styles.commentSpoiler}>含剧透</span>
                  )}
                  <span className={styles.commentMeta}>
                    {timeText(rating.created_at)}
                  </span>
                </div>
                {(rating.short_summary_text || rating.short_summary) && (
                  <p className={styles.commentBody}>
                    {rating.short_summary_text || rating.short_summary}
                  </p>
                )}
                <div className={styles.commentFoot}>
                  <span>{rating.like_count ?? 0} 赞</span>
                  <span>{rating.comment_count ?? 0} 条评论</span>
                </div>
              </article>
            ))}
            {ratings.length < ratingTotal && (
              <div className={styles.loadMoreRow}>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={ratingMore}
                  onClick={() => void loadMoreRatings()}
                >
                  {ratingMore ? '加载中…' : '加载更多评分'}
                </Button>
              </div>
            )}
          </div>
        )}
      </section>

      <section className={styles.commentSection}>
        <div className={styles.resultHead}>
          <span>
            留言墙
            {commentsStatus === 'success'
              ? ` · 已加载 ${comments.length} 条`
              : ''}
          </span>
          <span>只读</span>
        </div>

        {commentsStatus === 'loading' && <CommentSkeleton count={4} />}

        {commentsStatus === 'error' && (
          <ErrorState
            title="评论没加载出来"
            message={commentsError}
            onRetry={reload}
          />
        )}

        {commentsStatus === 'success' && comments.length === 0 && (
          <EmptyState
            title="还没有评论"
            description="评论需要登录 kungal 才能发布，这里只做展示。"
          />
        )}

        {commentsStatus === 'success' && comments.length > 0 && (
          <div className={styles.commentList}>
            {comments.map((comment) => (
              <article key={comment.id} className={styles.commentItem}>
                <div className={styles.commentHead}>
                  <strong className={styles.commentAuthor}>
                    {comment.author?.name || '匿名'}
                  </strong>
                  {comment.addressee && (
                    <span className={styles.commentReplyTo}>
                      回复 @{comment.addressee.name || '匿名'}
                    </span>
                  )}
                  <span className={styles.commentMeta}>
                    {timeText(comment.created_at)}
                  </span>
                </div>
                <p className={styles.commentBody}>{commentText(comment)}</p>
                <div className={styles.commentFoot}>
                  <span>{comment.like_count ?? 0} 赞</span>
                </div>
              </article>
            ))}
            {cursor && (
              <div className={styles.loadMoreRow}>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={commentsMore}
                  onClick={() => void loadMoreComments()}
                >
                  {commentsMore ? '加载中…' : '加载更多评论'}
                </Button>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
