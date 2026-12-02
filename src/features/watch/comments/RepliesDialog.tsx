import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../../app/providers/auth-context';
import { EmptyState } from '../../../components/feedback/EmptyState';
import { ErrorState } from '../../../components/feedback/ErrorState';
import { Button } from '../../../components/ui/Button';
import { Chip } from '../../../components/ui/Chip';
import { Modal } from '../../../components/ui/Modal';
import { Skeleton } from '../../../components/ui/Skeleton';
import type { CommentItem } from '../../../lib/myuko';
import { CommentCard } from './CommentCard';
import { CommentComposer } from './CommentComposer';
import { ConfirmDialog } from './ConfirmDialog';
import { ReportDialog } from './ReportDialog';
import { useReplies } from './useReplies';
import styles from './comments.module.css';

export function RepliesDialog({
  root,
  videoId,
  episodeNum,
  loginHref,
  onClose,
  onReplyCountChange,
}: {
  root: CommentItem | null;
  videoId: string;
  episodeNum: number;
  loginHref: string;
  onClose: () => void;
  onReplyCountChange: (rootId: string, delta: number) => void;
}) {
  if (!root) return null;
  return (
    <RepliesDialogInner
      key={root.id}
      root={root}
      videoId={videoId}
      episodeNum={episodeNum}
      loginHref={loginHref}
      onClose={onClose}
      onReplyCountChange={onReplyCountChange}
    />
  );
}

function RepliesDialogInner({
  root,
  videoId,
  episodeNum,
  loginHref,
  onClose,
  onReplyCountChange,
}: {
  root: CommentItem;
  videoId: string;
  episodeNum: number;
  loginHref: string;
  onClose: () => void;
  onReplyCountChange: (rootId: string, delta: number) => void;
}) {
  const { loggedIn } = useAuth();
  const navigate = useNavigate();
  const replies = useReplies({
    videoId,
    root,
    episodeNum,
    onReplyCountChange: (delta) => onReplyCountChange(root.id, delta),
  });
  const [replyTarget, setReplyTarget] = useState<CommentItem | null>(null);
  const [notice, setNotice] = useState('');
  const [reportTarget, setReportTarget] = useState<CommentItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CommentItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const noticeTimer = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (noticeTimer.current) window.clearTimeout(noticeTimer.current);
    };
  }, []);

  const showNotice = (message: string) => {
    setNotice(message);
    if (noticeTimer.current) window.clearTimeout(noticeTimer.current);
    noticeTimer.current = window.setTimeout(() => setNotice(''), 3200);
  };

  const requireLogin = () => {
    if (loggedIn) return true;
    navigate(loginHref);
    return false;
  };

  const like = async (item: CommentItem) => {
    if (!requireLogin()) return;
    try {
      await replies.toggleLike(item);
    } catch (error) {
      showNotice(error instanceof Error ? error.message : String(error));
    }
  };

  const reply = (item: CommentItem) => {
    if (!requireLogin()) return;
    setReplyTarget(item);
    requestAnimationFrame(() => composerRef.current?.focus());
  };

  const report = (item: CommentItem) => {
    if (!requireLogin()) return;
    setReportTarget(item);
  };

  const submit = async (content: string) => {
    await replies.post(content, replyTarget ?? root);
    setReplyTarget(null);
    showNotice('回复已发布');
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await replies.remove(deleteTarget);
      setDeleteTarget(null);
      showNotice('回复已删除');
    } catch (error) {
      setDeleteError(error instanceof Error ? error.message : String(error));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <>
      <Modal
        open
        onClose={onClose}
        title="全部回复"
        eyebrow="REPLIES"
        size="lg"
      >
        <div className={styles.dialog}>
          <div className={styles.dialogRoot}>
            <strong>{root.userNickname || '匿名用户'}</strong>
            <p>{root.content}</p>
          </div>

          <div className={styles.dialogToolbar}>
            <span>共 {replies.total} 条回复</span>
            <div className={styles.headerActions}>
              <Chip
                active={replies.sort === 'hot'}
                onClick={() => replies.setSort('hot')}
              >
                最热
              </Chip>
              <Chip
                active={replies.sort === 'new'}
                onClick={() => replies.setSort('new')}
              >
                最新
              </Chip>
            </div>
          </div>

          {notice && <p className={styles.notice}>{notice}</p>}

          {replies.status === 'loading' && (
            <div className={styles.skeletonList}>
              {Array.from({ length: 4 }, (_, index) => (
                <Skeleton key={index} className={styles.skeletonRow} />
              ))}
            </div>
          )}

          {replies.status === 'error' && (
            <ErrorState
              title="回复没加载出来"
              message={replies.error?.message ?? '请稍后重试'}
              onRetry={replies.refresh}
            />
          )}

          {replies.status === 'success' && replies.items.length === 0 && (
            <EmptyState
              title="还没有回复"
              description="来抢第一个回复吧。"
            />
          )}

          {replies.status === 'success' && replies.items.length > 0 && (
            <div className={styles.list}>
              {replies.items.map((item) => (
                <CommentCard
                  key={item.id}
                  item={item}
                  compact
                  onLike={like}
                  onReply={reply}
                  onDelete={setDeleteTarget}
                  onReport={report}
                />
              ))}
              {replies.moreError && (
                <p className={styles.errorText}>{replies.moreError}</p>
              )}
              {replies.hasMore && (
                <div className={styles.loadMore}>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={replies.loadingMore}
                    onClick={() => void replies.loadMore()}
                  >
                    {replies.loadingMore ? '加载中…' : '加载更多回复'}
                  </Button>
                </div>
              )}
            </div>
          )}

          <div className={styles.dialogComposer}>
            <CommentComposer
              loggedIn={loggedIn}
              loginHref={loginHref}
              replyTarget={replyTarget}
              onCancelReply={() => setReplyTarget(null)}
              onSubmit={submit}
              textareaRef={composerRef}
              compact
            />
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="删除回复"
        message="删除后无法恢复，确定删除这条回复吗？"
        loading={deleting}
        error={deleteError}
        onCancel={() => {
          if (deleting) return;
          setDeleteTarget(null);
          setDeleteError(null);
        }}
        onConfirm={() => void confirmDelete()}
      />

      <ReportDialog
        comment={reportTarget}
        onClose={() => setReportTarget(null)}
        onSubmitted={() => showNotice('举报已提交，感谢反馈。')}
      />
    </>
  );
}
