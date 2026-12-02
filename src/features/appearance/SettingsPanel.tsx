import clsx from 'clsx';
import {
  Check,
  ListOrdered,
  MousePointer2,
  RefreshCw,
  RotateCcw,
  Settings2,
  Shuffle,
  X,
} from 'lucide-react';
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import { createPortal } from 'react-dom';
import { Button } from '../../components/ui/Button';
import { Chip } from '../../components/ui/Chip';
import { IconButton } from '../../components/ui/IconButton';
import { Tabs } from '../../components/ui/Tabs';
import { useAppearance } from '../../hooks/useAppearance';
import {
  INTERVAL_PRESETS,
  MAX_INTERVAL_MINUTES,
  MIN_INTERVAL_MINUTES,
  type CursorStyle,
  type EffectKind,
  type SiteFont,
} from './settings';
import styles from './SettingsPanel.module.css';

const CURSOR_OPTIONS: {
  value: CursorStyle;
  label: string;
  image?: string;
}[] = [
  { value: 'system', label: '系统' },
  { value: 'sakura', label: '樱花', image: '/cursors/sakura-arrow.png' },
  { value: 'star', label: '星星', image: '/cursors/star-arrow.png' },
  { value: 'tv', label: '小电视', image: '/cursors/tv-arrow.png' },
];

const EFFECT_OPTIONS: { value: EffectKind; label: string }[] = [
  { value: 'none', label: '关闭' },
  { value: 'sparkle', label: '星光' },
  { value: 'sakura', label: '樱花' },
];

type SettingsTab = 'background' | 'auto' | 'cursor' | 'layout' | 'font';

const SETTINGS_TABS = [
  { id: 'background', label: '背景' },
  { id: 'auto', label: '切换' },
  { id: 'cursor', label: '鼠标' },
  { id: 'layout', label: '界面' },
  { id: 'font', label: '字体' },
];

const FONT_OPTIONS: {
  value: SiteFont;
  label: string;
  note: string;
  stack?: string;
}[] = [
  {
    value: 'cute',
    label: '可爱圆体',
    note: '站酷快乐体，圆润轻松',
    stack: 'var(--font-cute)',
  },
  { value: 'kai', label: '楷体', note: '手写、书卷气', stack: 'var(--font-kai)' },
  {
    value: 'hand',
    label: '手写体',
    note: '更随意一点',
    stack: 'var(--font-hand)',
  },
  {
    value: 'serif',
    label: '宋体',
    note: '偏阅读感',
    stack: 'var(--font-serif)',
  },
  {
    value: 'fangsong',
    label: '仿宋',
    note: '公文、印刷感',
    stack: 'var(--font-fangsong)',
  },
  {
    value: 'system',
    label: '系统字体',
    note: '跟随设备',
    stack: 'var(--font-system)',
  },
];

function Switch({
  checked,
  onChange,
  disabled = false,
  label,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      className={clsx(styles.switch, checked && styles.switchOn)}
      disabled={disabled}
      onClick={() => onChange(!checked)}
    >
      <span className={styles.switchKnob} />
    </button>
  );
}

export function SettingsPanel() {
  const {
    settings,
    updateBackground,
    updateCursor,
    updateLayout,
    updateFont,
    resetSettings,
    background,
    current,
    orientation,
    nextBackground,
    refreshBackgrounds,
  } = useAppearance();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<SettingsTab>('background');
  const [customValue, setCustomValue] = useState(
    String(settings.background.intervalMinutes),
  );
  const [customOpen, setCustomOpen] = useState(false);
  const anchorRef = useRef<HTMLDivElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const [popoverPosition, setPopoverPosition] = useState({ top: 0, left: 12 });

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (
        target &&
        (anchorRef.current?.contains(target) ||
          popoverRef.current?.contains(target))
      ) {
        return;
      }
      setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  useLayoutEffect(() => {
    if (!open) return;
    const update = () => {
      const anchor = anchorRef.current;
      if (!anchor) return;
      const anchorRect = anchor.getBoundingClientRect();
      const width = Math.min(640, window.innerWidth - 24);
      const margin = 12;
      const left = Math.max(
        margin,
        Math.min(anchorRect.right - width, window.innerWidth - width - margin),
      );
      // oxlint-disable-next-line react/set-state-in-effect
      setPopoverPosition({ top: anchorRect.bottom + 10, left });
    };
    update();
    const onScroll = (event: Event) => {
      const target = event.target;
      if (target instanceof Node && popoverRef.current?.contains(target)) return;
      update();
    };
    window.addEventListener('resize', update);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [open]);

  const backgroundSettings = settings.background;
  const cursorSettings = settings.cursor;
  const pool = background.data;
  const enabled = backgroundSettings.enabled;
  const hasPool = Boolean(pool && pool.total > 0);
  const loading = background.status === 'loading';
  const isPreset = INTERVAL_PRESETS.some(
    (value) => value === backgroundSettings.intervalMinutes,
  );
  const selectValue = !backgroundSettings.autoSwitch
    ? 'off'
    : customOpen || !isPreset
      ? 'custom'
      : String(backgroundSettings.intervalMinutes);
  const showCustom = selectValue === 'custom';

  useEffect(() => {
    // 设置面板外（另一个标签页）改了间隔时，同步到输入框。
    // oxlint-disable-next-line react/set-state-in-effect
    setCustomValue(String(backgroundSettings.intervalMinutes));
  }, [backgroundSettings.intervalMinutes]);

  const applyCustom = () => {
    const parsed = Number.parseInt(customValue, 10);
    const next = Number.isFinite(parsed)
      ? Math.min(
          MAX_INTERVAL_MINUTES,
          Math.max(MIN_INTERVAL_MINUTES, parsed),
        )
      : backgroundSettings.intervalMinutes;
    updateBackground({ autoSwitch: true, intervalMinutes: next });
    setCustomValue(String(next));
  };

  const handleIntervalChange = (value: string) => {
    if (value === 'off') {
      updateBackground({ autoSwitch: false });
      setCustomOpen(false);
      return;
    }
    if (value === 'custom') {
      setCustomOpen(true);
      updateBackground({ autoSwitch: true });
      return;
    }
    setCustomOpen(false);
    updateBackground({
      autoSwitch: true,
      intervalMinutes: Number(value),
    });
  };

  let statusText = '';
  let statusTone = '';
  if (!enabled) {
    statusText = '打开后才会加载图库。';
  } else if (background.status === 'error' && !pool) {
    statusText = background.error || '图库加载失败';
    statusTone = styles.error;
  } else if (loading && !pool) {
    statusText = '正在加载图库…';
  } else if (loading) {
    statusText = '正在刷新图库…';
  } else if (pool && pool.total === 0) {
    statusText = '图库里还没有图片，检查背景图文件夹。';
  } else if (pool) {
    statusText = `横屏 ${pool.landscape.length} 张 · 竖屏 ${pool.portrait.length} 张 · 当前用${orientation === 'portrait' ? '竖图' : '横图'}`;
    if (background.status === 'error') {
      statusText += `（刷新失败：${background.error}）`;
      statusTone = styles.error;
    }
  }

  return (
    <div className={styles.anchor} ref={anchorRef}>
      <IconButton
        label="外观设置"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <Settings2 size={17} />
      </IconButton>
      {open &&
        createPortal(
          <div
            className={styles.popover}
            role="dialog"
            aria-label="外观设置"
            ref={popoverRef}
            style={{
              top: popoverPosition.top,
              left: popoverPosition.left,
            }}
          >
          <header className={styles.popoverHead}>
            <div>
              <span className={styles.eyebrow}>APPEARANCE</span>
              <h2 className={styles.popoverTitle}>外观设置</h2>
            </div>
            <button
              type="button"
              className={styles.close}
              onClick={() => setOpen(false)}
              aria-label="关闭外观设置"
            >
              <X size={16} />
            </button>
          </header>
          <Tabs
            items={SETTINGS_TABS}
            activeId={tab}
            onChange={(id) => setTab(id as SettingsTab)}
            groupId="appearance-settings"
          />
          <div className={styles.tabBody} role="tabpanel">
          <section className={styles.section} data-active={tab === 'background'}>
            <div className={styles.sectionHead}>
              <div>
                <h3>背景图片</h3>
                <p>从图床随机或顺序显示；手机和电脑会自动选横图/竖图。</p>
              </div>
              <Switch
                checked={enabled}
                onChange={(checked) => updateBackground({ enabled: checked })}
                label="显示背景图"
              />
            </div>

            <div className={clsx(styles.control, !enabled && styles.muted)}>
              <div className={styles.controlHead}>
                <span>透明度</span>
                <strong>{backgroundSettings.opacity}%</strong>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={backgroundSettings.opacity}
                disabled={!enabled}
                aria-label="背景透明度"
                className={styles.range}
                style={
                  {
                    '--value': `${backgroundSettings.opacity}%`,
                  } as CSSProperties
                }
                onChange={(event) =>
                  updateBackground({ opacity: Number(event.target.value) })
                }
              />
            </div>

            <div className={styles.actions}>
              <Button
                size="sm"
                variant="secondary"
                icon={<Shuffle size={14} />}
                disabled={!enabled || !hasPool}
                onClick={nextBackground}
              >
                换一张
              </Button>
              <Button
                size="sm"
                variant="ghost"
                icon={<RefreshCw size={14} />}
                disabled={!enabled || loading}
                onClick={refreshBackgrounds}
              >
                刷新图库
              </Button>
            </div>

            {statusText && (
              <p className={clsx(styles.status, statusTone)}>
                {statusText}
                {current &&
                pool &&
                pool.total > 0 &&
                current.width > 0 &&
                current.height > 0
                  ? ` · ${current.width}×${current.height}`
                  : ''}
              </p>
            )}
          </section>

          <section className={styles.section} data-active={tab === 'auto'}>
            <div className={styles.sectionHead}>
              <div>
                <h3>自动切换</h3>
                <p>随机抽一张，或者按文件名顺序往下换。</p>
              </div>
              <Switch
                checked={backgroundSettings.autoSwitch}
                onChange={(checked) =>
                  updateBackground({ autoSwitch: checked })
                }
                disabled={!enabled}
                label="自动切换背景"
              />
            </div>

            <div className={styles.field} data-setting="background-mode">
              <span className={styles.label}>切换方式</span>
              <div className={styles.chips}>
                <Chip
                  active={backgroundSettings.mode === 'random'}
                  disabled={!enabled || !backgroundSettings.autoSwitch}
                  aria-pressed={backgroundSettings.mode === 'random'}
                  onClick={() => updateBackground({ mode: 'random' })}
                >
                  <Shuffle size={12} />
                  随机
                </Chip>
                <Chip
                  active={backgroundSettings.mode === 'sequential'}
                  disabled={!enabled || !backgroundSettings.autoSwitch}
                  aria-pressed={backgroundSettings.mode === 'sequential'}
                  onClick={() => updateBackground({ mode: 'sequential' })}
                >
                  <ListOrdered size={12} />
                  顺序
                </Chip>
              </div>
            </div>

            <div className={styles.field}>
              <span className={styles.label}>切换间隔</span>
              <select
                className={styles.select}
                value={selectValue}
                disabled={!enabled}
                aria-label="背景切换间隔"
                onChange={(event) =>
                  handleIntervalChange(event.target.value)
                }
              >
                <option value="off">不切换</option>
                {INTERVAL_PRESETS.map((minutes) => (
                  <option key={minutes} value={minutes}>
                    {minutes} 分钟
                  </option>
                ))}
                <option value="custom">自定义…</option>
              </select>
            </div>

            {showCustom && (
              <div className={styles.field}>
                <span className={styles.label}>自定义间隔</span>
                <div className={styles.customInput}>
                  <input
                    type="number"
                    min={MIN_INTERVAL_MINUTES}
                    max={MAX_INTERVAL_MINUTES}
                    value={customValue}
                    disabled={!enabled}
                    aria-label="自定义背景切换分钟数"
                    onChange={(event) => setCustomValue(event.target.value)}
                    onBlur={applyCustom}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') applyCustom();
                    }}
                  />
                  <span>分钟</span>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={!enabled}
                    onClick={applyCustom}
                  >
                    应用
                  </Button>
                </div>
              </div>
            )}

            <p className={styles.hint}>
              选「不切换」会保留当前背景，只是不再自动换。
            </p>
          </section>

          <section className={styles.section} data-active={tab === 'cursor'}>
            <div className={styles.sectionHead}>
              <div>
                <h3>鼠标与动效</h3>
                <p>只在有鼠标的电脑上生效，手机和触屏不受影响。</p>
              </div>
            </div>

            <div className={styles.fieldStack}>
              <span className={styles.label}>鼠标样式</span>
              <div className={styles.cursorGrid}>
                {CURSOR_OPTIONS.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    className={clsx(
                      styles.cursorCard,
                      cursorSettings.style === option.value &&
                        styles.cursorActive,
                    )}
                    aria-pressed={cursorSettings.style === option.value}
                    data-cursor-style={option.value}
                    onClick={() => updateCursor({ style: option.value })}
                  >
                    {option.image ? (
                      <img src={option.image} alt="" />
                    ) : (
                      <MousePointer2 size={22} />
                    )}
                    <span>{option.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className={styles.field} data-setting="click-effect">
              <span className={styles.label}>点击特效</span>
              <div className={styles.chips}>
                {EFFECT_OPTIONS.map((option) => (
                  <Chip
                    key={option.value}
                    active={cursorSettings.clickEffect === option.value}
                    aria-pressed={cursorSettings.clickEffect === option.value}
                    data-value={option.value}
                    onClick={() =>
                      updateCursor({ clickEffect: option.value })
                    }
                  >
                    {option.label}
                  </Chip>
                ))}
              </div>
            </div>

            <div className={styles.field} data-setting="trail-effect">
              <span className={styles.label}>拖尾特效</span>
              <div className={styles.chips}>
                {EFFECT_OPTIONS.map((option) => (
                  <Chip
                    key={option.value}
                    active={cursorSettings.trailEffect === option.value}
                    aria-pressed={cursorSettings.trailEffect === option.value}
                    data-value={option.value}
                    onClick={() =>
                      updateCursor({ trailEffect: option.value })
                    }
                  >
                    {option.label}
                  </Chip>
                ))}
              </div>
            </div>
          </section>

          <section className={styles.section} data-active={tab === 'layout'}>
            <div className={styles.sectionHead}>
              <div>
                <h3>顶部横幅</h3>
                <p>红色滚动公告条；默认关闭，关掉页面更清爽。</p>
              </div>
              <Switch
                checked={settings.layout.ticker}
                onChange={(checked) => updateLayout({ ticker: checked })}
                label="显示顶部横幅"
              />
            </div>

            <div className={styles.sectionHead}>
              <div>
                <h3>导航栏</h3>
                <p>
                  固定：一直吸顶；下滑隐藏：向下滚收起、向上滚出现；随页滚动：不吸顶。
                </p>
              </div>
            </div>

            <div className={styles.field}>
              <span className={styles.label}>显示方式</span>
              <div className={styles.chips}>
                <Chip
                  active={settings.layout.header === 'fixed'}
                  onClick={() => updateLayout({ header: 'fixed' })}
                >
                  固定
                </Chip>
                <Chip
                  active={settings.layout.header === 'auto'}
                  onClick={() => updateLayout({ header: 'auto' })}
                >
                  下滑隐藏
                </Chip>
                <Chip
                  active={settings.layout.header === 'static'}
                  onClick={() => updateLayout({ header: 'static' })}
                >
                  随页滚动
                </Chip>
              </div>
            </div>

            <div className={styles.sectionHead}>
              <div>
                <h3>移动端导航</h3>
                <p>
                  手机和平板上可以选底部导航栏，或者收进左上角汉堡菜单；电脑端始终用顶部导航。
                </p>
              </div>
            </div>

            <div className={styles.field}>
              <span className={styles.label}>显示方式</span>
              <div className={styles.chips}>
                <Chip
                  active={settings.layout.mobileNav === 'tabbar'}
                  onClick={() => updateLayout({ mobileNav: 'tabbar' })}
                >
                  底部导航栏
                </Chip>
                <Chip
                  active={settings.layout.mobileNav === 'drawer'}
                  onClick={() => updateLayout({ mobileNav: 'drawer' })}
                >
                  侧边汉堡栏
                </Chip>
              </div>
            </div>

            <p className={styles.hint}>
              顶部横幅默认不显示，导航栏默认固定；移动端导航只在 900px 以下生效，偏好只保存在这台浏览器。
            </p>
          </section>

          <section className={styles.section} data-active={tab === 'font'}>
            <div className={styles.sectionHead}>
              <div>
                <h3>站点字体</h3>
                <p>
                  默认可爱圆体，手机和电脑一致；不喜欢可以换楷体、手写、宋体、仿宋或系统字体。
                </p>
              </div>
            </div>

            <div className={styles.fontGrid}>
              {FONT_OPTIONS.map((option) => {
                const active = settings.font === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    className={clsx(
                      styles.fontCard,
                      active && styles.fontActive,
                    )}
                    aria-pressed={active}
                    onClick={() => updateFont(option.value)}
                  >
                    <span
                      className={styles.fontPreview}
                      style={
                        option.stack
                          ? { fontFamily: option.stack }
                          : undefined
                      }
                    >
                      漫天星 Aa
                    </span>
                    <span className={styles.fontLabel}>{option.label}</span>
                    <span className={styles.fontNote}>{option.note}</span>
                    {active && <Check size={13} className={styles.fontCheck} />}
                  </button>
                );
              })}
            </div>

            <p className={styles.hint}>
              可爱圆体使用站酷快乐体，首次使用加载约 715KB；其他字体使用设备自带字体，不额外下载。
            </p>
          </section>

          <footer className={styles.footer}>
            <span>偏好只保存在这台浏览器</span>
            <Button
              size="sm"
              variant="ghost"
              icon={<RotateCcw size={13} />}
              onClick={resetSettings}
            >
              恢复默认
            </Button>
          </footer>
          </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
