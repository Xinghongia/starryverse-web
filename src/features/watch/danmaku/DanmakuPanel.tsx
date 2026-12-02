import { RotateCcw, Send, Trash2 } from 'lucide-react';
import { Button } from '../../../components/ui/Button';
import { Modal } from '../../../components/ui/Modal';
import { formatPlayCount } from '../../../lib/format/number';
import {
  DANMAKU_AREA_OPTIONS,
  DANMAKU_FONT_SIZE_OPTIONS,
  DANMAKU_OPACITY_OPTIONS,
  DANMAKU_SPEED_OPTIONS,
  closestOptionIndex,
  type DanmakuSettings,
} from './settings';
import styles from './danmaku.module.css';

export function DanmakuPanel({
  open,
  onClose,
  settings,
  total,
  loading,
  error,
  loggedIn,
  onChange,
  onReset,
  onSend,
  onClear,
  onReload,
}: {
  open: boolean;
  onClose: () => void;
  settings: DanmakuSettings;
  total: number;
  loading: boolean;
  error: string | null;
  loggedIn: boolean;
  onChange: (patch: Partial<DanmakuSettings>) => void;
  onReset: () => void;
  onSend: () => void;
  onClear: () => void;
  onReload: () => void;
}) {
  const count = total > 0 ? formatPlayCount(total) : '0';
  return (
    <Modal open={open} onClose={onClose} title="弹幕" eyebrow="DANMAKU" size="sm">
      <div className={styles.panel}>
        <div className={styles.statusLine}>
          {loading && <span>弹幕加载中…</span>}
          {!loading && error && (
            <span className={styles.statusError}>
              {error}
              <button type="button" className={styles.inlineButton} onClick={onReload}>
                重试
              </button>
            </span>
          )}
          {!loading && !error && (
            <span>
              本集共 <strong>{count}</strong> 条弹幕
            </span>
          )}
        </div>

        <button
          type="button"
          className={styles.switchRow}
          role="switch"
          aria-checked={settings.enabled}
          onClick={() => {
            onChange({ enabled: !settings.enabled });
            if (!settings.enabled && error) onReload();
          }}
        >
          <span>
            <strong>显示弹幕</strong>
            <small>关闭后画面不再滚动弹幕</small>
          </span>
          <span
            className={`${styles.switchTrack} ${
              settings.enabled ? styles.switchOn : ''
            }`}
            aria-hidden="true"
          >
            <span className={styles.switchThumb} />
          </span>
        </button>

        <div className={styles.actions}>
          <Button
            variant="primary"
            size="sm"
            icon={<Send size={14} />}
            onClick={onSend}
          >
            发送弹幕
          </Button>
          <Button
            variant="secondary"
            size="sm"
            icon={<Trash2 size={14} />}
            onClick={onClear}
          >
            清屏
          </Button>
        </div>
        {!loggedIn && <p className={styles.hint}>登录后才能发送弹幕。</p>}

        <div className={styles.divider} />

        <SliderRow
          label="不透明度"
          value={settings.opacity}
          options={DANMAKU_OPACITY_OPTIONS}
          format={(value) => `${Math.round(value * 100)}%`}
          onChange={(value) => onChange({ opacity: value })}
        />
        <SliderRow
          label="字号"
          value={settings.fontSize}
          options={DANMAKU_FONT_SIZE_OPTIONS}
          format={(value) => `${value}px`}
          onChange={(value) => onChange({ fontSize: value })}
        />
        <SliderRow
          label="显示范围"
          value={settings.area}
          options={DANMAKU_AREA_OPTIONS}
          format={(value) => `${Math.round(value * 100)}%`}
          onChange={(value) => onChange({ area: value })}
        />
        <SliderRow
          label="速度"
          value={settings.speed}
          options={DANMAKU_SPEED_OPTIONS}
          format={(value) => `${value}px/s`}
          onChange={(value) => onChange({ speed: value })}
        />

        <div className={styles.footerRow}>
          <Button
            variant="ghost"
            size="sm"
            icon={<RotateCcw size={13} />}
            onClick={onReset}
          >
            恢复默认
          </Button>
        </div>
      </div>
    </Modal>
  );
}

function SliderRow({
  label,
  value,
  options,
  format,
  onChange,
}: {
  label: string;
  value: number;
  options: readonly number[];
  format: (value: number) => string;
  onChange: (value: number) => void;
}) {
  const index = closestOptionIndex(value, options);
  return (
    <label className={styles.sliderRow}>
      <span className={styles.sliderLabel}>{label}</span>
      <input
        type="range"
        className={styles.slider}
        min={0}
        max={options.length - 1}
        step={1}
        value={index}
        onChange={(event) => onChange(options[Number(event.target.value)])}
      />
      <span className={styles.sliderValue}>{format(options[index])}</span>
    </label>
  );
}
