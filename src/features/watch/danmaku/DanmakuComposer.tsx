import { Check, Send } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '../../../components/ui/Button';
import { Modal } from '../../../components/ui/Modal';
import { formatDurationMs } from '../../../lib/format/date';
import type { DanmakuMode } from '../../../lib/myuko';
import { DANMAKU_SEND_COLORS } from './settings';
import styles from './danmaku.module.css';

const MODES: Array<{ value: DanmakuMode; label: string }> = [
  { value: 1, label: '滚动' },
  { value: 2, label: '顶部' },
  { value: 3, label: '底部' },
];

export function DanmakuComposer({
  open,
  timeMs,
  defaultColor,
  onClose,
  onSend,
}: {
  open: boolean;
  timeMs: number;
  defaultColor: string;
  onClose: () => void;
  onSend: (input: {
    content: string;
    mode: DanmakuMode;
    color: string;
  }) => Promise<void>;
}) {
  const [text, setText] = useState('');
  const [mode, setMode] = useState<DanmakuMode>(1);
  const [color, setColor] = useState(defaultColor);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!open) return;
    /* oxlint-disable react/set-state-in-effect */
    setText('');
    setMode(1);
    setColor(defaultColor);
    setError(null);
    setSending(false);
    /* oxlint-enable react/set-state-in-effect */
    const timer = window.setTimeout(() => inputRef.current?.focus(), 80);
    return () => window.clearTimeout(timer);
  }, [open, defaultColor]);

  const submit = async () => {
    if (sending) return;
    const content = text.trim();
    if (!content) {
      setError('请输入弹幕内容');
      return;
    }
    setSending(true);
    setError(null);
    try {
      await onSend({ content, mode, color });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setSending(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="发送弹幕"
      eyebrow="DANMAKU"
      size="md"
      closeOnBackdrop={false}
    >
      <div className={styles.composer}>
        <div className={styles.composerMeta}>
          <span>出现在当前播放位置</span>
          <span className={styles.timeChip}>{formatDurationMs(timeMs)}</span>
        </div>

        <textarea
          ref={inputRef}
          className={styles.textarea}
          rows={3}
          maxLength={50}
          value={text}
          placeholder="发一条友善的弹幕吧"
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
              event.preventDefault();
              void submit();
            }
          }}
        />
        <div className={styles.counter}>{text.length} / 50</div>

        <div className={styles.fieldLabel}>位置</div>
        <div className={styles.modes}>
          {MODES.map((item) => (
            <button
              key={item.value}
              type="button"
              className={`${styles.modeChip} ${
                mode === item.value ? styles.modeActive : ''
              }`}
              aria-pressed={mode === item.value}
              onClick={() => setMode(item.value)}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className={styles.fieldLabel}>颜色</div>
        <div className={styles.colors}>
          {DANMAKU_SEND_COLORS.map((value) => {
            const active = color.toUpperCase() === value;
            return (
              <button
                key={value}
                type="button"
                className={`${styles.colorDot} ${
                  active ? styles.colorActive : ''
                }`}
                style={{ background: value }}
                aria-label={`颜色 ${value}`}
                aria-pressed={active}
                onClick={() => setColor(value)}
              >
                {active && (
                  <Check
                    size={14}
                    strokeWidth={3}
                    color={isLightColor(value) ? '#1c1914' : '#fffdf7'}
                  />
                )}
              </button>
            );
          })}
        </div>

        {error && <p className={styles.composerError}>{error}</p>}

        <div className={styles.composerActions}>
          <Button variant="secondary" size="md" onClick={onClose} disabled={sending}>
            取消
          </Button>
          <Button
            variant="primary"
            size="md"
            icon={<Send size={14} />}
            onClick={() => void submit()}
            disabled={sending || text.trim().length === 0}
          >
            {sending ? '发送中…' : '发送'}
          </Button>
        </div>
        <p className={styles.composerHint}>Ctrl / ⌘ + Enter 快速发送</p>
      </div>
    </Modal>
  );
}

function isLightColor(hex: string): boolean {
  const value = hex.replace('#', '');
  if (value.length !== 6) return false;
  const red = Number.parseInt(value.slice(0, 2), 16);
  const green = Number.parseInt(value.slice(2, 4), 16);
  const blue = Number.parseInt(value.slice(4, 6), 16);
  return red * 0.299 + green * 0.587 + blue * 0.114 > 160;
}
