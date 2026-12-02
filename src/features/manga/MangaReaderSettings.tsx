import {
  ArrowLeftRight,
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  Maximize2,
  Minimize2,
  Palette,
  RotateCcw,
  ScrollText,
  Sparkles,
  Sun,
  Wrench,
  X,
} from 'lucide-react';
import { useState, type ComponentType } from 'react';
import {
  MANGA_AUTO_HIDE_OPTIONS,
  MANGA_PREFETCH_OPTIONS,
  MANGA_READER_THEMES,
  MANGA_SCROLL_WIDTHS,
  type MangaReaderMode,
  type MangaReaderSettings as Settings,
  type MangaReaderThemeId,
  type MangaScrollWidth,
} from './reader-settings';
import styles from './MangaReaderSettings.module.css';

const MODES: {
  id: MangaReaderMode;
  label: string;
  note: string;
  icon: ComponentType<{ size?: number | string }>;
}[] = [
  { id: 'scroll', label: '长条滚动', note: '上下滑动，一口气看完', icon: ScrollText },
  { id: 'page', label: '单页右翻', note: '点右侧或向左滑看下一页', icon: BookOpen },
  { id: 'pageReverse', label: '日漫左翻', note: '从右往左，适合日漫', icon: ArrowLeftRight },
];

type TabId = 'read' | 'look' | 'more';

const TABS: { id: TabId; label: string; icon: ComponentType<{ size?: number | string }> }[] = [
  { id: 'read', label: '阅读', icon: BookOpen },
  { id: 'look', label: '外观', icon: Palette },
  { id: 'more', label: '更多', icon: Wrench },
];

export function MangaReaderSettings({
  open,
  settings,
  onChange,
  onClose,
  onReset,
  pageIndex,
  total,
  onSeek,
  hasPrevChapter,
  hasNextChapter,
  onPrevChapter,
  onNextChapter,
  imageShunt,
  shuntBusy,
  onShuntChange,
  fullscreen,
  fullscreenSupported,
  onToggleFullscreen,
}: {
  open: boolean;
  settings: Settings;
  onChange: (patch: Partial<Settings>) => void;
  onClose: () => void;
  onReset: () => void;
  pageIndex: number;
  total: number;
  onSeek: (index: number) => void;
  hasPrevChapter: boolean;
  hasNextChapter: boolean;
  onPrevChapter: () => void;
  onNextChapter: () => void;
  imageShunt: number;
  shuntBusy: boolean;
  onShuntChange: (shunt: number) => void;
  fullscreen: boolean;
  fullscreenSupported: boolean;
  onToggleFullscreen: () => void;
}) {
  const [tab, setTab] = useState<TabId>('read');
  const isScroll = settings.mode === 'scroll';
  const activeTheme =
    MANGA_READER_THEMES.find((theme) => theme.id === settings.theme) ??
    MANGA_READER_THEMES[0]!;

  return (
    <div
      className={`${styles.wrap} ${open ? styles.open : ''}`}
      data-reader-ui
      aria-hidden={!open}
    >
      <div className={styles.mask} onClick={onClose} />
      <section className={styles.panel} role="dialog" aria-label="阅读偏好">
        <span className={styles.doodle} aria-hidden="true">
          ✦
        </span>
        <header className={styles.head}>
          <span className={styles.headIcon} aria-hidden="true">
            <Sparkles size={16} />
          </span>
          <div className={styles.headText}>
            <span className={styles.eyebrow}>MY READING NOOK</span>
            <h2>阅读偏好</h2>
          </div>
          <button
            type="button"
            className={styles.close}
            onClick={onClose}
            aria-label="关闭阅读偏好"
          >
            <X size={17} />
          </button>
        </header>

        <div className={styles.tabs} role="tablist" aria-label="阅读偏好分类">
          {TABS.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={tab === item.id}
                className={`${styles.tab} ${tab === item.id ? styles.tabActive : ''}`}
                onClick={() => setTab(item.id)}
              >
                <Icon size={14} />
                {item.label}
              </button>
            );
          })}
        </div>

        <div className={styles.body}>
          {tab === 'read' && (
            <>
              <section className={styles.card}>
                <h3>
                  <BookOpen size={14} />
                  怎么翻
                </h3>
                <div className={styles.modeGrid} role="radiogroup" aria-label="阅读方式">
                  {MODES.map((mode) => {
                    const Icon = mode.icon;
                    const active = settings.mode === mode.id;
                    return (
                      <button
                        key={mode.id}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        className={`${styles.modeCard} ${active ? styles.modeActive : ''}`}
                        onClick={() => onChange({ mode: mode.id })}
                      >
                        <span className={styles.modeIcon}>
                          <Icon size={18} />
                        </span>
                        <strong>{mode.label}</strong>
                        <em>{mode.note}</em>
                        {active && (
                          <span className={styles.modeCheck} aria-hidden="true">
                            <Check size={11} />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                {!isScroll ? (
                  <div className={styles.row}>
                    <span className={styles.label}>翻页适配</span>
                    <div className={styles.segment}>
                      <button
                        type="button"
                        className={settings.pageFit === 'width' ? styles.segmentActive : ''}
                        onClick={() => onChange({ pageFit: 'width' })}
                      >
                        适配宽度
                      </button>
                      <button
                        type="button"
                        className={settings.pageFit === 'contain' ? styles.segmentActive : ''}
                        onClick={() => onChange({ pageFit: 'contain' })}
                      >
                        完整显示
                      </button>
                    </div>
                  </div>
                ) : (
                  <label className={styles.row}>
                    <span className={styles.label}>滚动栏宽</span>
                    <select
                      className={styles.select}
                      value={settings.scrollWidth}
                      onChange={(event) =>
                        onChange({ scrollWidth: event.target.value as MangaScrollWidth })
                      }
                    >
                      {(
                        Object.entries(MANGA_SCROLL_WIDTHS) as [MangaScrollWidth, string][]
                      ).map(([value, width]) => (
                        <option key={value} value={value}>
                          {width === '100%' ? '铺满窗口' : width}
                        </option>
                      ))}
                    </select>
                  </label>
                )}

                <div className={styles.row}>
                  <span className={styles.label}>图片大小</span>
                  <span className={styles.rangeWrap}>
                    <input
                      type="range"
                      min="40"
                      max="100"
                      step="5"
                      value={Math.round(settings.imageScale * 100)}
                      onChange={(event) =>
                        onChange({ imageScale: Number(event.target.value) / 100 })
                      }
                      aria-label="图片大小"
                    />
                    <output>{Math.round(settings.imageScale * 100)}%</output>
                  </span>
                </div>
                <p className={styles.hintLine}>
                  缩小图片后，一屏能看到更多页；100% 是阅读栏满宽。
                </p>
              </section>

              <section className={styles.card}>
                <h3>
                  <ChevronRight size={14} />
                  阅读进度
                </h3>
                <div className={styles.progressRow}>
                  <span>{pageIndex + 1}</span>
                  <input
                    type="range"
                    min="1"
                    max={Math.max(1, total)}
                    step="1"
                    value={Math.min(Math.max(1, pageIndex + 1), Math.max(1, total))}
                    disabled={total <= 1}
                    onChange={(event) => onSeek(Number(event.target.value) - 1)}
                    aria-label="跳转页码"
                  />
                  <span>{total}</span>
                </div>
                <div className={styles.chapterActions}>
                  <button type="button" disabled={!hasPrevChapter} onClick={onPrevChapter}>
                    <ChevronLeft size={15} />
                    上一话
                  </button>
                  <button type="button" disabled={!hasNextChapter} onClick={onNextChapter}>
                    下一话
                    <ChevronRight size={15} />
                  </button>
                </div>
              </section>
            </>
          )}

          {tab === 'look' && (
            <>
              <section className={styles.card}>
                <h3>
                  <Palette size={14} />
                  主题配色
                </h3>
                <div className={styles.themeRow} role="radiogroup" aria-label="阅读主题">
                  {MANGA_READER_THEMES.map((theme) => (
                    <button
                      key={theme.id}
                      type="button"
                      role="radio"
                      aria-checked={settings.theme === theme.id}
                      className={`${styles.themeSwatch} ${
                        settings.theme === theme.id ? styles.themeActive : ''
                      }`}
                      onClick={() =>
                        onChange({ theme: theme.id as MangaReaderThemeId })
                      }
                    >
                      <span
                        className={styles.swatchCircle}
                        style={{ background: theme.bg, borderColor: theme.line }}
                      >
                        <i style={{ background: theme.accent }} />
                      </span>
                      <strong>{theme.label}</strong>
                    </button>
                  ))}
                </div>
                <p className={styles.themeNote}>{activeTheme.note}</p>
              </section>

              <section className={styles.card}>
                <h3>
                  <Sun size={14} />
                  显示
                </h3>
                <label className={styles.row}>
                  <span className={styles.label}>阅读亮度</span>
                  <span className={styles.rangeWrap}>
                    <input
                      type="range"
                      min="40"
                      max="100"
                      step="5"
                      value={Math.round(settings.brightness * 100)}
                      onChange={(event) =>
                        onChange({ brightness: Number(event.target.value) / 100 })
                      }
                      aria-label="阅读亮度"
                    />
                    <output>{Math.round(settings.brightness * 100)}%</output>
                  </span>
                </label>
                <label className={styles.switchRow}>
                  <span>
                    <strong>显示页码</strong>
                    <em>在图片角落显示当前页</em>
                  </span>
                  <input
                    type="checkbox"
                    checked={settings.showPageNumber}
                    onChange={(event) => onChange({ showPageNumber: event.target.checked })}
                  />
                </label>
                <label className={styles.switchRow}>
                  <span>
                    <strong>保持屏幕常亮</strong>
                    <em>浏览器支持时使用 Wake Lock</em>
                  </span>
                  <input
                    type="checkbox"
                    checked={settings.keepAwake}
                    onChange={(event) => onChange({ keepAwake: event.target.checked })}
                  />
                </label>
                <label className={styles.row}>
                  <span className={styles.label}>自动隐藏</span>
                  <select
                    className={styles.select}
                    value={settings.autoHideSeconds}
                    onChange={(event) =>
                      onChange({ autoHideSeconds: Number(event.target.value) })
                    }
                  >
                    {MANGA_AUTO_HIDE_OPTIONS.map((value) => (
                      <option key={value} value={value}>
                        {value === 0 ? '不自动隐藏' : `${value} 秒`}
                      </option>
                    ))}
                  </select>
                </label>
              </section>
            </>
          )}

          {tab === 'more' && (
            <>
              <section className={styles.card}>
                <h3>
                  <Wrench size={14} />
                  性能与线路
                </h3>
                <label className={styles.row}>
                  <span className={styles.label}>预加载</span>
                  <select
                    className={styles.select}
                    value={settings.prefetch}
                    onChange={(event) => onChange({ prefetch: Number(event.target.value) })}
                  >
                    {MANGA_PREFETCH_OPTIONS.map((value) => (
                      <option key={value} value={value}>
                        {value} 页
                      </option>
                    ))}
                  </select>
                </label>
                <label className={styles.row}>
                  <span className={styles.label}>
                    图片分流
                    <em className={styles.labelNote}>换线路会重新取章节图片</em>
                  </span>
                  <select
                    className={styles.select}
                    value={imageShunt}
                    disabled={shuntBusy}
                    onChange={(event) => onShuntChange(Number(event.target.value))}
                  >
                    {[1, 2, 3, 4].map((value) => (
                      <option key={value} value={value}>
                        线路 {value}
                      </option>
                    ))}
                  </select>
                </label>
              </section>

              <div className={styles.foot}>
                <button type="button" className={styles.footButton} onClick={onReset}>
                  <RotateCcw size={14} />
                  恢复默认
                </button>
                {fullscreenSupported && (
                  <button
                    type="button"
                    className={styles.footButton}
                    onClick={onToggleFullscreen}
                  >
                    {fullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
                    {fullscreen ? '退出全屏' : '全屏阅读'}
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </section>
    </div>
  );
}
