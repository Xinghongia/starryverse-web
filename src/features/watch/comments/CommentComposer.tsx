import { Send, X } from 'lucide-react';
import { useEffect, useState, type RefObject } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../../../components/ui/Button';
import type { CommentItem } from '../../../lib/myuko';
import styles from './comments.module.css';

export function CommentComposer({
  loggedIn,
  loginHref,
  replyTarget,
  onCancelReply,
  onSubmit,
  textareaRef,
  compact = false,
}: {
  loggedIn: boolean;
  loginHref: string;
  replyTarget: CommentItem | null;
  onCancelReply: () => void;
  onSubmit: (content: string) => Promise<void>;
  textareaRef?: RefObject<HTMLTextAreaElement | null>;
  compact?: boolean;
}) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!replyTarget || !textareaRef?.current) return;
    textareaRef.current.focus();
  }, [replyTarget, textareaRef]);

  if (!loggedIn) {
    return (
      <div className={styles.loginGate}>
        <p>登录后就能发表评论、回复和点赞。</p>
        <Link to={loginHref} className={styles.loginButton}>
          去登录
        </Link>
      </div>
    );
  }

  const submit = async () => {
    if (sending) return;
    const content = text.trim();
    if (!content) {
      setError('请输入评论内容');
      return;
    }
    setSending(true);
    setError(null);
    try {
      await onSubmit(content);
      setText('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setSending(false);
    }
  };

  const nickname = replyTarget?.userNickname || '匿名用户';

  return (
    <div className={`${styles.composer} ${compact ? styles.composerCompact : ''}`}>
      {replyTarget && (
        <div className={styles.replyChip}>
          <span>回复 @{nickname}</span>
          <button
            type="button"
            aria-label="取消回复"
            onClick={onCancelReply}
          >
            <X size={13} />
          </button>
        </div>
      )}
      <textarea
        ref={textareaRef}
        className={styles.composerInput}
        rows={compact ? 2 : 3}
        maxLength={240}
        value={text}
        placeholder={
          replyTarget ? `回复 @${nickname}…` : '说点什么…'
        }
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
            event.preventDefault();
            void submit();
          }
        }}
      />
      <div className={styles.composerFooter}>
        <span className={styles.composerHint}>
          {error ? (
            <span className={styles.errorText}>{error}</span>
          ) : (
            '友善发言，理性追番。'
          )}
        </span>
        <span className={styles.composerCount}>{text.length} / 240</span>
        <Button
          variant="primary"
          size="sm"
          icon={<Send size={13} />}
          disabled={sending || text.trim().length === 0}
          onClick={() => void submit()}
        >
          {sending ? '发布中…' : replyTarget ? '回复' : '发布'}
        </Button>
      </div>
    </div>
  );
}
