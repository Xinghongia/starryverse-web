import { useEffect, useState } from 'react';
import { Button } from '../../../components/ui/Button';
import { Modal } from '../../../components/ui/Modal';
import type { CommentItem, CommentReportReason } from '../../../lib/myuko';
import styles from './comments.module.css';

const REASONS: Array<{ value: CommentReportReason; label: string }> = [
  { value: 'spam', label: '垃圾广告' },
  { value: 'porn', label: '色情低俗' },
  { value: 'abuse', label: '辱骂攻击' },
  { value: 'spoiler', label: '剧透' },
  { value: 'mislead', label: '误导信息' },
  { value: 'other', label: '其他' },
];

export function ReportDialog({
  comment,
  onClose,
  onSubmitted,
}: {
  comment: CommentItem | null;
  onClose: () => void;
  onSubmitted: () => void;
}) {
  const [reason, setReason] = useState<CommentReportReason>('spam');
  const [detail, setDetail] = useState('');
  const [blockAuthor, setBlockAuthor] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!comment) return;
    /* oxlint-disable react/set-state-in-effect */
    setReason('spam');
    setDetail('');
    setBlockAuthor(false);
    setError(null);
    setSending(false);
    /* oxlint-enable react/set-state-in-effect */
  }, [comment]);

  const submit = async () => {
    if (!comment || sending) return;
    setSending(true);
    setError(null);
    try {
      const { myukoApi } = await import('../../../lib/myuko/browser');
      await myukoApi.commentReport({
        commentId: comment.id,
        reason,
        detail: detail.trim(),
        blockAuthor: comment.canBlock && blockAuthor,
      });
      onSubmitted();
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setSending(false);
    }
  };

  return (
    <Modal
      open={Boolean(comment)}
      onClose={onClose}
      title="举报评论"
      eyebrow="REPORT"
      size="sm"
      closeOnBackdrop={!sending}
    >
      <p className={styles.reportQuote}>
        {comment?.userNickname || '匿名用户'}：{comment?.content}
      </p>

      <div className={styles.reasonList} role="radiogroup" aria-label="举报原因">
        {REASONS.map((item) => (
          <button
            key={item.value}
            type="button"
            role="radio"
            aria-checked={reason === item.value}
            className={`${styles.reasonItem} ${
              reason === item.value ? styles.reasonActive : ''
            }`}
            onClick={() => setReason(item.value)}
          >
            <span className={styles.reasonDot} aria-hidden="true" />
            {item.label}
          </button>
        ))}
      </div>

      <label className={styles.reportDetail}>
        <span>补充说明（选填）</span>
        <textarea
          className={styles.reportInput}
          rows={3}
          maxLength={120}
          value={detail}
          onChange={(event) => setDetail(event.target.value)}
          placeholder="可以补充具体情况，方便审核。"
        />
      </label>

      {comment?.canBlock && (
        <label className={styles.checkboxRow}>
          <input
            type="checkbox"
            checked={blockAuthor}
            onChange={(event) => setBlockAuthor(event.target.checked)}
          />
          <span>同时屏蔽该用户</span>
        </label>
      )}

      {error && <p className={styles.errorText}>{error}</p>}

      <div className={styles.dialogActions}>
        <Button variant="secondary" size="md" onClick={onClose} disabled={sending}>
          取消
        </Button>
        <Button
          variant="primary"
          size="md"
          onClick={() => void submit()}
          disabled={sending}
        >
          {sending ? '提交中…' : '提交举报'}
        </Button>
      </div>
    </Modal>
  );
}
