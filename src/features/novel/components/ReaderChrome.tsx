import {
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  BookmarkPlus,
  Check,
  ChevronLeft,
  ChevronRight,
  Headphones,
  List as ListIcon,
  Maximize,
  Minimize,
  Moon,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sun,
  X,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import {
  READER_DECOR_THEMES,
  READER_FONT_FAMILIES,
  READER_LIMITS,
  READER_THEMES,
  type ReaderSettings,
  type ReaderThemePalette,
} from '../reader-settings';
import styles from './ReaderChrome.module.css';

interface ReaderTopBarProps {
  topOffset: number;
  bookTitle: string;
  chapterTitle: string;
  onBack: () => void;
  onOpenDirectory: () => void;
  onOpenSettings: () => void;
  onClose: () => void;
}

export function ReaderTopBar({
  topOffset,
  bookTitle,
  chapterTitle,
  onBack,
  onOpenDirectory,
  onOpenSettings,
  onClose,
}: ReaderTopBarProps) {
  return (
    <header
      className={styles.topBar}
      data-reader-ui
      style={{ top: topOffset }}
    >
      <button
        type="button"
        className={styles.backButton}
        onClick={onBack}
        aria-label="返回目录"
        title="返回目录"
      >
        <ArrowLeft size={18} />
        <span>返回</span>
      </button>
      <div className={styles.titles}>
        <span>{bookTitle || '小说'}</span>
        <strong>{chapterTitle || '正在加载…'}</strong>
      </div>
      <div className={styles.topActions}>
        <button
          type="button"
          className={styles.iconButton}
          onClick={onOpenDirectory}
          aria-label="打开目录"
          title="目录"
        >
          <ListIcon size={18} />
        </button>
        <button
          type="button"
          className={styles.iconButton}
          onClick={onOpenSettings}
          aria-label="阅读设置"
          title="阅读设置"
        >
          <SlidersHorizontal size={18} />
        </button>
        <button
          type="button"
          className={styles.iconButton}
          onClick={onClose}
          aria-label="收起菜单"
          title="收起菜单"
        >
          <X size={18} />
        </button>
      </div>
    </header>
  );
}

interface ReaderPanelProps {
  settings: ReaderSettings;
  theme: ReaderThemePalette;
  view: 'main' | 'settings';
  chapterIndex: number;
  chapterCount: number;
  chapterFraction: number;
  bookmarked: boolean;
  onShelf: boolean;
  shelfDisabled: boolean;
  fullscreen: boolean;
  fullscreenSupported: boolean;
  hasPrev: boolean;
  hasNext: boolean;
  onPrev: () => void;
  onNext: () => void;
  onSeek: (fraction: number) => void;
  onToggleShelf: () => void;
  onOpenBookmarks: () => void;
  onOpenSearch?: () => void;
  onOpenDirectory: () => void;
  onOpenListening?: () => void;
  onOpenSettings: () => void;
  onCloseSettings: () => void;
  onClose: () => void;
  onToggleTheme: () => void;
  onToggleFullscreen: () => void;
  onUpdateSettings: (patch: Partial<ReaderSettings>) => void;
  onResetSettings: () => void;
  onInteract: () => void;
  showCommentsSettings?: boolean;
}

export function ReaderPanel({
  settings,
  theme,
  view,
  chapterIndex,
  chapterCount,
  chapterFraction,
  bookmarked,
  onShelf,
  shelfDisabled,
  fullscreen,
  fullscreenSupported,
  hasPrev,
  hasNext,
  onPrev,
  onNext,
  onSeek,
  onToggleShelf,
  onOpenBookmarks,
  onOpenSearch,
  onOpenDirectory,
  onOpenListening,
  onOpenSettings,
  onCloseSettings,
  onClose,
  onToggleTheme,
  onToggleFullscreen,
  onUpdateSettings,
  onResetSettings,
  onInteract,
  showCommentsSettings = true,
}: ReaderPanelProps) {
  const percent = Math.round(chapterFraction * 100);
  const overall =
    chapterCount > 0 && chapterIndex >= 0
      ? Math.round(((chapterIndex + chapterFraction) / chapterCount) * 100)
      : 0;

  return (
    <section
      className={styles.panel}
      data-reader-ui
      aria-label="阅读菜单"
      onPointerDown={onInteract}
      onPointerUp={onInteract}
    >
      {view === 'settings' ? (
        <ReaderSettingsView
          settings={settings}
          theme={theme}
          onBack={onCloseSettings}
          onClose={onClose}
          onUpdate={onUpdateSettings}
          onReset={onResetSettings}
          showCommentsSettings={showCommentsSettings}
        />
      ) : (
        <div className={styles.panelMain}>
          <div className={styles.progressRow}>
            <button
              type="button"
              className={styles.stepButton}
              onClick={onPrev}
              disabled={!hasPrev}
              aria-label="上一章"
              title="上一章"
            >
              <ChevronLeft size={18} />
            </button>
            <input
              className={styles.progressRange}
              type="range"
              min={0}
              max={1000}
              step={1}
              value={Math.round(chapterFraction * 1000)}
              onChange={(event) => {
                onSeek(Number(event.target.value) / 1000);
                onInteract();
              }}
              aria-label="本章进度"
            />
            <button
              type="button"
              className={styles.stepButton}
              onClick={onNext}
              disabled={!hasNext}
              aria-label="下一章"
              title="下一章"
            >
              <ChevronRight size={18} />
            </button>
          </div>
          <p className={styles.progressText}>
            {chapterCount > 0 && chapterIndex >= 0
              ? `第 ${chapterIndex + 1} / ${chapterCount} 章`
              : '章节加载中'}
            {' · '}本章 {percent}% · 全书 {overall}%
          </p>

          <div className={styles.toolRow}>
            <ToolButton
              icon={
                <Bookmark
                  size={20}
                  fill={bookmarked ? 'currentColor' : 'none'}
                />
              }
              label="书签"
              active={bookmarked}
              onClick={onOpenBookmarks}
            />
            <ToolButton
              icon={
                onShelf ? <BookmarkCheck size={20} /> : <BookmarkPlus size={20} />
              }
              label={onShelf ? '在书架' : '书架'}
              active={onShelf}
              disabled={shelfDisabled}
              onClick={onToggleShelf}
            />
            {onOpenSearch && (
              <ToolButton
                icon={<Search size={20} />}
                label="搜索"
                onClick={onOpenSearch}
              />
            )}
            <ToolButton
              icon={<ListIcon size={20} />}
              label="目录"
              onClick={onOpenDirectory}
            />
            {onOpenListening && (
              <ToolButton
                icon={<Headphones size={20} />}
                label="听书"
                onClick={onOpenListening}
              />
            )}
            <ToolButton
              icon={<SlidersHorizontal size={20} />}
              label="设置"
              onClick={onOpenSettings}
            />
            <ToolButton
              icon={theme.dark ? <Sun size={20} /> : <Moon size={20} />}
              label="日夜"
              active={theme.dark}
              onClick={onToggleTheme}
            />
            {fullscreenSupported && (
              <ToolButton
                icon={
                  fullscreen ? <Minimize size={20} /> : <Maximize size={20} />
                }
                label="全屏"
                active={fullscreen}
                onClick={onToggleFullscreen}
              />
            )}
          </div>
        </div>
      )}
    </section>
  );
}

function ToolButton({
  icon,
  label,
  active = false,
  disabled = false,
  onClick,
}: {
  icon: ReactNode;
  label: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className={styles.toolButton}
      data-active={active}
      disabled={disabled}
      onClick={onClick}
    >
      <span className={styles.toolIcon}>{icon}</span>
      <span>{label}</span>
    </button>
  );
}

type SettingsTab = 'decor' | 'palette' | 'type' | 'more';

const DECOR_PREVIEW: Record<string, string> = {
  plain: 'Aa',
  starry: '✦ ✧',
  sakura: '❀',
  ticket: '票',
};

function ReaderSettingsView({
  settings,
  theme,
  onBack,
  onClose,
  onUpdate,
  onReset,
  showCommentsSettings = true,
}: {
  settings: ReaderSettings;
  theme: ReaderThemePalette;
  onBack: () => void;
  onClose: () => void;
  onUpdate: (patch: Partial<ReaderSettings>) => void;
  onReset: () => void;
  showCommentsSettings?: boolean;
}) {
  const [tab, setTab] = useState<SettingsTab>('decor');

  return (
    <div className={styles.settings}>
      <div className={styles.settingsHead}>
        <button
          type="button"
          className={styles.iconButton}
          onClick={onBack}
          aria-label="返回阅读菜单"
          title="返回"
        >
          <ArrowLeft size={18} />
        </button>
        <strong>阅读设置</strong>
        <button
          type="button"
          className={styles.iconButton}
          onClick={onClose}
          aria-label="关闭阅读设置"
          title="关闭"
        >
          <X size={18} />
        </button>
      </div>

      <div className={styles.tabs} role="tablist" aria-label="阅读设置分类">
        {(
          [
            ['decor', '主题'],
            ['palette', '配色'],
            ['type', '排版'],
            ['more', '更多'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            className={styles.tab}
            data-active={tab === id}
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </div>

      <div className={styles.settingsBody}>
        {tab === 'decor' && (
          <>
            <p className={styles.hint}>
              主题只改纸张装饰；配色在「配色」里单独选，一个主题可以搭配任意配色。
            </p>
            <div className={styles.decorGrid}>
              {READER_DECOR_THEMES.map((item) => {
                const active = settings.decor === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={styles.decorCard}
                    data-active={active}
                    data-decor={item.id}
                    onClick={() => onUpdate({ decor: item.id })}
                    aria-pressed={active}
                  >
                    <span className={styles.decorPreview}>
                      {DECOR_PREVIEW[item.id] ?? 'Aa'}
                    </span>
                    <span className={styles.decorLabel}>{item.label}</span>
                    <span className={styles.decorNote}>{item.note}</span>
                    {active && (
                      <Check size={14} className={styles.decorCheck} />
                    )}
                  </button>
                );
              })}
            </div>
          </>
        )}

        {tab === 'palette' && (
          <>
            <p className={styles.hint}>
              配色只影响阅读页，不改网站深浅色；网站切换深浅色时会覆盖阅读配色。
            </p>
            <div className={styles.themeGrid}>
              {READER_THEMES.map((item) => {
                const active = settings.palette === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={styles.themeCard}
                    data-active={active}
                    style={{
                      background: item.bg,
                      color: item.ink,
                      borderColor: active ? item.accent : item.line,
                    }}
                    onClick={() => onUpdate({ palette: item.id })}
                    aria-pressed={active}
                  >
                    <span className={styles.themePreview}>Aa</span>
                    <span className={styles.themeLabel}>{item.label}</span>
                    {active && (
                      <Check
                        size={14}
                        className={styles.themeCheck}
                        style={{ color: item.accent }}
                      />
                    )}
                  </button>
                );
              })}
            </div>
            <div className={styles.quickThemeRow}>
              <span>当前配色：{theme.label}</span>
              <button
                type="button"
                className={styles.textButton}
                onClick={() =>
                  onUpdate({ palette: theme.dark ? 'paper' : 'dark' })
                }
              >
                {theme.dark ? '切到纸白' : '切到夜间'}
              </button>
            </div>
          </>
        )}

        {tab === 'type' && (
          <>
            <SliderRow
              label="字号"
              value={settings.fontSize}
              display={`${settings.fontSize}px`}
              min={READER_LIMITS.fontSize.min}
              max={READER_LIMITS.fontSize.max}
              step={READER_LIMITS.fontSize.step}
              onChange={(value) => onUpdate({ fontSize: value })}
            />
            <SliderRow
              label="行高"
              value={settings.lineHeight}
              display={settings.lineHeight.toFixed(2)}
              min={READER_LIMITS.lineHeight.min}
              max={READER_LIMITS.lineHeight.max}
              step={READER_LIMITS.lineHeight.step}
              onChange={(value) => onUpdate({ lineHeight: value })}
            />
            <SliderRow
              label="段距"
              value={settings.paragraphSpacing}
              display={`${settings.paragraphSpacing}px`}
              min={READER_LIMITS.paragraphSpacing.min}
              max={READER_LIMITS.paragraphSpacing.max}
              step={READER_LIMITS.paragraphSpacing.step}
              onChange={(value) => onUpdate({ paragraphSpacing: value })}
            />
            <SliderRow
              label="字距"
              value={settings.letterSpacing}
              display={`${settings.letterSpacing.toFixed(1)}px`}
              min={READER_LIMITS.letterSpacing.min}
              max={READER_LIMITS.letterSpacing.max}
              step={READER_LIMITS.letterSpacing.step}
              onChange={(value) => onUpdate({ letterSpacing: value })}
            />
            <SliderRow
              label="页宽"
              value={settings.pageWidth}
              display={`${settings.pageWidth}px`}
              min={READER_LIMITS.pageWidth.min}
              max={READER_LIMITS.pageWidth.max}
              step={READER_LIMITS.pageWidth.step}
              onChange={(value) => onUpdate({ pageWidth: value })}
            />
            <SegmentedRow
              label="首行缩进"
              value={String(settings.textIndent)}
              options={[
                ['0', '无'],
                ['1', '1 字'],
                ['2', '2 字'],
              ]}
              onChange={(value) =>
                onUpdate({ textIndent: Number(value) as 0 | 1 | 2 })
              }
            />
            <SegmentedRow
              label="对齐"
              value={settings.textAlign}
              options={[
                ['justify', '两端'],
                ['left', '左对齐'],
              ]}
              onChange={(value) =>
                onUpdate({ textAlign: value as ReaderSettings['textAlign'] })
              }
            />
            <SegmentedRow
              label="字体"
              value={settings.fontFamily}
              options={READER_FONT_FAMILIES.map(
                (family) => [family.id, family.label] as const,
              )}
              onChange={(value) =>
                onUpdate({
                  fontFamily: value as ReaderSettings['fontFamily'],
                })
              }
            />
            <p className={styles.hint}>
              「跟随站点」使用外观设置里的站点字体（可爱圆体会加载站酷快乐体）；其他字体使用设备自带字体，不额外下载。
            </p>
          </>
        )}

        {tab === 'more' && (
          <>
            <SegmentedRow
              label="菜单自动隐藏"
              value={String(settings.autoHideSeconds)}
              options={READER_LIMITS.autoHideOptions.map((seconds) => [
                String(seconds),
                seconds === 0 ? '不隐藏' : `${seconds} 秒`,
              ])}
              onChange={(value) =>
                onUpdate({ autoHideSeconds: Number(value) })
              }
            />
            <SegmentedRow
              label="章名"
              value={settings.showChapterTitle ? 'show' : 'hide'}
              options={[
                ['show', '显示'],
                ['hide', '隐藏'],
              ]}
              onChange={(value) =>
                onUpdate({ showChapterTitle: value === 'show' })
              }
            />
            <SegmentedRow
              label="左右翻章"
              value={settings.sideButtons}
              options={[
                ['auto', '自动'],
                ['show', '显示'],
                ['hide', '隐藏'],
              ]}
              onChange={(value) =>
                onUpdate({ sideButtons: value as ReaderSettings['sideButtons'] })
              }
            />
            {showCommentsSettings && (
              <>
                <SegmentedRow
                  label="段评气泡"
                  value={settings.paragraphComments ? 'show' : 'hide'}
                  options={[
                    ['show', '显示'],
                    ['hide', '隐藏'],
                  ]}
                  onChange={(value) =>
                    onUpdate({ paragraphComments: value === 'show' })
                  }
                />
                <SliderRow
                  label="段评字号"
                  value={settings.commentFontSize}
                  display={`${settings.commentFontSize}px`}
                  min={READER_LIMITS.commentFontSize.min}
                  max={READER_LIMITS.commentFontSize.max}
                  step={READER_LIMITS.commentFontSize.step}
                  onChange={(value) => onUpdate({ commentFontSize: value })}
                />
              </>
            )}
            <p className={styles.hint}>
              {showCommentsSettings
                ? '段评来自番茄小说，只读；开启时每段末尾会出现评论气泡。'
                : '轻小说正文按段落和插图排版；插图点击可以放大。'}
              左右翻章选「自动」时，电脑显示、手机隐藏。点击页面任意位置可以收起或唤出菜单；键盘 ← → 翻章，Esc
              收起菜单。
            </p>
            <button
              type="button"
              className={styles.resetButton}
              onClick={onReset}
            >
              <RotateCcw size={14} />
              恢复默认阅读设置
            </button>
          </>
        )}
      </div>
    </div>
  );
}

function SliderRow({
  label,
  value,
  display,
  min,
  max,
  step,
  onChange,
}: {
  label: string;
  value: number;
  display: string;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className={styles.sliderRow}>
      <span className={styles.fieldHead}>
        <span>{label}</span>
        <span>{display}</span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </label>
  );
}

function SegmentedRow({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: readonly (readonly [string, string])[];
  onChange: (value: string) => void;
}) {
  return (
    <div className={styles.fieldRow}>
      <span className={styles.fieldLabel}>{label}</span>
      <div className={styles.chips}>
        {options.map(([id, text]) => (
          <button
            key={id}
            type="button"
            className={styles.chip}
            data-active={value === id}
            aria-pressed={value === id}
            onClick={() => onChange(id)}
          >
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}
