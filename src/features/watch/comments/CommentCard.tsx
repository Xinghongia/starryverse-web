import clsx from 'clsx';
import { ChevronDown, Flag, MessageCircle, ThumbsUp, Trash2 } from 'lucide-react';
import { Avatar } from '../../../components/ui/Avatar';
import { formatCommentTime } from '../../../lib/format/date';
import { formatPlayCount } from '../../../lib/format/number';
import type { CommentItem } from '../../../lib/myuko';
import styles from './comments.module.css';

export function CommentCard({
  item,
  compact = false,
  onLike,
  onReply,
  onDelete,
  onReport,
  onOpenReplies,
}: {
  item: CommentItem;
  compact?: boolean;
  onLike?: (item: CommentItem) => void;
  onReply?: (item: CommentItem) => void;
  onDelete?: (item: CommentItem) => void;
  onReport?: (item: CommentItem) => void;
  onOpenReplies?: (item: CommentItem) => void;
}) {
  const nickname = item.userNickname || '匿名用户';
  const likeLabel = item.likeCount > 0 ? formatPlayCount(item.likeCount) : '赞';
  return (
    <article className={clsx(styles.comment, compact && styles.commentCompact)}>
      <Avatar
        src={item.userAvatar}
        name={nickname}
        size={compact ? 30 : 40}
        className={styles.avatar}
      />
      <div className={styles.commentBody}>
        <header className={styles.commentHead}>
          <span className={styles.nickname}>{nickname}</span>
          {item.isTop && <span className={styles.tagTop}>置顶</span>}
          {item.isVip && <span className={styles.tagVip}>VIP</span>}
          {item.floorNumber > 0 && (
            <span className={styles.floor}>#{item.floorNumber}</span>
          )}
          <time className={styles.commentTime}>
            {formatCommentTime(item.createdAt)}
          </time>
        </header>

        <p className={styles.content}>
          {item.replyToUserNickname && (
            <span className={styles.replyTo}>
              回复 @{item.replyToUserNickname}：
            </span>
          )}
          {item.content}
        </p>

        <div className={styles.commentActions}>
          <button
            type="button"
            className={clsx(styles.action, item.liked && styles.actionActive)}
            aria-label={item.liked ? '取消点赞' : '点赞'}
            aria-pressed={item.liked}
            onClick={() => onLike?.(item)}
          >
            <ThumbsUp size={14} fill={item.liked ? 'currentColor' : 'none'} />
            <span>{likeLabel}</span>
          </button>
          {onReply && (
            <button
              type="button"
              className={styles.action}
              onClick={() => onReply(item)}
            >
              <MessageCircle size={14} />
              <span>回复</span>
            </button>
          )}
          {onReport && item.canReport && (
            <button
              type="button"
              className={styles.action}
              onClick={() => onReport(item)}
            >
              <Flag size={13} />
              <span>举报</span>
            </button>
          )}
          {onDelete && item.isSelf && (
            <button
              type="button"
              className={clsx(styles.action, styles.actionDanger)}
              onClick={() => onDelete(item)}
            >
              <Trash2 size={13} />
              <span>删除</span>
            </button>
          )}
        </div>

        {!compact && item.children.length > 0 && (
          <div className={styles.children}>
            {item.children.slice(0, 2).map((child) => (
              <div key={child.id} className={styles.child}>
                <Avatar
                  src={child.userAvatar}
                  name={child.userNickname}
                  size={22}
                />
                <p>
                  <strong>{child.userNickname || '匿名用户'}</strong>
                  {child.replyToUserNickname && (
                    <span> 回复 @{child.replyToUserNickname}</span>
                  )}
                  <span>：{child.content}</span>
                </p>
              </div>
            ))}
          </div>
        )}

        {!compact && item.replyCount > 0 && onOpenReplies && (
          <button
            type="button"
            className={styles.openReplies}
            onClick={() => onOpenReplies(item)}
          >
            查看全部 {item.replyCount} 条回复
            <ChevronDown size={14} />
          </button>
        )}
      </div>
    </article>
  );
}
