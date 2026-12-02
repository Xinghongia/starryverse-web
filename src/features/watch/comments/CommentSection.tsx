import { RefreshCw } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../../app/providers/auth-context';
import { useSiteAuth } from '../../../app/providers/site-auth-context';
import { EmptyState } from '../../../components/feedback/EmptyState';
import { ErrorState } from '../../../components/feedback/ErrorState';
import { SectionHeader } from '../../../components/layout/SectionHeader';
import { Button } from '../../../components/ui/Button';
import { Chip } from '../../../components/ui/Chip';
import { IconButton } from '../../../components/ui/IconButton';
import { Skeleton } from '../../../components/ui/Skeleton';
import { formatPlayCount } from '../../../lib/format/number';
import type { CommentItem } from '../../../lib/myuko';
import { CommentCard } from './CommentCard';
import { CommentComposer } from './CommentComposer';
import { ConfirmDialog } from './ConfirmDialog';
import { RepliesDialog } from './RepliesDialog';
import { ReportDialog } from './ReportDialog';
import { useComments } from './useComments';
import { myukoGateHref } from '../../auth/myuko-gate';
import styles from './comments.module.css';

export function CommentSection({
  videoId,
  episodeNum,
}: {
  videoId: string;
  episodeNum: number;
}) {
  const { loggedIn } = useAuth();
  const { user: siteUser } = useSiteAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const loginHref = myukoGateHref(
    Boolean(siteUser),
    `${location.pathname}${location.search}`,
  );
  const comments = useComments(videoId, episodeNum);
  const [notice, setNotice] = useState('');
  const [replyTarget, setReplyTarget] = useState<CommentItem | null>(null);
  const [repliesRoot, setRepliesRoot] = useState<CommentItem | null>(null);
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
      await comments.toggleLike(item);
    } catch (error) {
      showNotice(error instanceof Error ? error.message : String(error));
    }
  };

  const reply = (item: CommentItem) => {
    if (!requireLogin()) return;
    setReplyTarget(item);
    requestAnimationFrame(() => {
      composerRef.current?.focus();
      composerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  };

  const report = (item: CommentItem) => {
    if (!requireLogin()) return;
    setReportTarget(item);
  };

  const submit = async (content: string) => {
    const target = replyTarget;
    await comments.post(content, target);
    setReplyTarget(null);
    showNotice(target ? '回复已发布' : '评论已发布');
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await comments.removeItem(deleteTarget);
      setDeleteTarget(null);
      showNotice('评论已删除');
    } catch (error) {
      setDeleteError(error instanceof Error ? error.message : String(error));
    } finally {
      setDeleting(false);
    }
  };

  const changeReplyCount = (rootId: string, delta: number) => {
    if (delta > 0) comments.noteReplyAdded(rootId);
    else comments.noteReplyDeleted(rootId);
    setRepliesRoot((current) =>
      current && current.id === rootId
        ? {
            ...current,
            replyCount: Math.max(0, current.replyCount + delta),
          }
        : current,
    );
  };

  const totalLabel = comments.total > 0 ? formatPlayCount(comments.total) : '0';

  return (
    <section className={styles.section}>
      <SectionHeader
        index="02"
        title="观众评论"
        eyebrow="COMMENTS"
        action={
          <div className={styles.headerActions}>
            <Chip
              active={comments.sort === 'hot'}
              onClick={() => comments.setSort('hot')}
            >
              最热
            </Chip>
            <Chip
              active={comments.sort === 'new'}
              onClick={() => comments.setSort('new')}
            >
              最新
            </Chip>
            <IconButton label="刷新评论" onClick={comments.refresh}>
              <RefreshCw size={14} />
            </IconButton>
          </div>
        }
      />

      <div className={styles.body}>
        <div className={styles.meta}>
          <span>
            共 {totalLabel} 条 · 评论按整部作品汇总
            {comments.refreshing && ' · 刷新中…'}
          </span>
        </div>

      {notice && <p className={styles.notice}>{notice}</p>}

      <div className={styles.composerWrap}>
        <CommentComposer
          loggedIn={loggedIn}
          loginHref={loginHref}
          replyTarget={replyTarget}
          onCancelReply={() => setReplyTarget(null)}
          onSubmit={submit}
          textareaRef={composerRef}
        />
      </div>

      {comments.status === 'loading' && (
        <div className={styles.skeletonList}>
          {Array.from({ length: 4 }, (_, index) => (
            <Skeleton key={index} className={styles.skeletonRow} />
          ))}
        </div>
      )}

      {comments.status === 'error' && (
        <ErrorState
          title="评论没加载出来"
          message={comments.error?.message ?? '请稍后重试'}
          onRetry={comments.refresh}
        />
      )}

      {comments.status === 'success' && comments.items.length === 0 && (
        <EmptyState
          title="还没有评论"
          description="来说两句吧。"
        />
      )}

      {comments.status === 'success' && comments.items.length > 0 && (
        <>
          {comments.error && (
            <div className={styles.errorBanner}>
              <span>{comments.error.message}</span>
              <button type="button" onClick={comments.refresh}>
                重试
              </button>
            </div>
          )}

          <div className={styles.list}>
            {comments.items.map((item) => (
              <CommentCard
                key={item.id}
                item={item}
                onLike={like}
                onReply={reply}
                onDelete={setDeleteTarget}
                onReport={report}
                onOpenReplies={setRepliesRoot}
              />
            ))}
          </div>

          {comments.moreError && (
            <p className={styles.errorText}>{comments.moreError}</p>
          )}

          {comments.hasMore ? (
            <div className={styles.loadMore}>
              <Button
                variant="secondary"
                size="md"
                disabled={comments.loadingMore}
                onClick={() => void comments.loadMore()}
              >
                {comments.loadingMore ? '加载中…' : '加载更多评论'}
              </Button>
            </div>
          ) : (
            <p className={styles.endHint}>已经到底了</p>
          )}
        </>
      )}
      </div>

      <RepliesDialog
        root={repliesRoot}
        videoId={videoId}
        episodeNum={episodeNum}
        loginHref={loginHref}
        onClose={() => setRepliesRoot(null)}
        onReplyCountChange={changeReplyCount}
      />

      <ReportDialog
        comment={reportTarget}
        onClose={() => setReportTarget(null)}
        onSubmitted={() => showNotice('举报已提交，感谢反馈。')}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="删除评论"
        message="删除后无法恢复，确定删除这条评论吗？"
        loading={deleting}
        error={deleteError}
        onCancel={() => {
          if (deleting) return;
          setDeleteTarget(null);
          setDeleteError(null);
        }}
        onConfirm={() => void confirmDelete()}
      />
    </section>
  );
}
