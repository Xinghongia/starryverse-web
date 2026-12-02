import clsx from 'clsx';
import {
  ArrowLeft,
  Check,
  Heart,
  ListVideo,
  Maximize,
  Minimize,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  Settings2,
  SkipBack,
  SkipForward,
  Star,
  Tv,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { CSSProperties, ReactNode } from 'react';
import {
  DRAMA_QUALITIES,
  DRAMA_SPEEDS,
  type DramaPlayerController,
} from './useDramaPlayer';
import styles from './DramaPlayerChrome.module.css';

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
  const total = Math.floor(seconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const pad = (value: number): string => String(value).padStart(2, '0');
  return hours > 0
    ? `${hours}:${pad(minutes)}:${pad(secs)}`
    : `${pad(minutes)}:${pad(secs)}`;
}

const SPARKS = [
  { x: -58, y: -28, rotate: -40, icon: 'star' },
  { x: 54, y: -36, rotate: 36, icon: 'heart' },
  { x: -42, y: -54, rotate: -18, icon: 'heart' },
  { x: 62, y: -8, rotate: 50, icon: 'star' },
  { x: -66, y: -4, rotate: -52, icon: 'star' },
  { x: 34, y: -58, rotate: 22, icon: 'star' },
] as const;

function PlayBurst() {
  return (
    <div className={styles.burst} aria-hidden="true">
      {SPARKS.map((spark, index) => (
        <span
          key={index}
          className={styles.spark}
          style={
            {
              '--spark-x': `${spark.x}px`,
              '--spark-y': `${spark.y}px`,
              '--spark-rotate': `${spark.rotate}deg`,
              '--spark-delay': `${index * 28}ms`,
            } as CSSProperties
          }
        >
          {spark.icon === 'star' ? (
            <Star size={11} fill="currentColor" />
          ) : (
            <Heart size={10} fill="currentColor" />
          )}
        </span>
      ))}
      <div className={styles.burstBadge}>
        <img src="/favicon.svg" alt="" />
        <span>开演！</span>
      </div>
    </div>
  );
}

function PlayerSettings({
  player,
  onClose,
}: {
  player: DramaPlayerController;
  onClose: () => void;
}) {
  return (
    <div className={styles.settings} data-player-menu>
      <header className={styles.settingsHead}>
        <div>
          <span className={styles.settingsKicker}>PLAYER</span>
          <strong>播放设置</strong>
        </div>
        <button
          type="button"
          className={styles.settingsClose}
          onClick={onClose}
          aria-label="关闭设置"
        >
          <X size={16} />
        </button>
      </header>

      <div className={styles.settingGroup}>
        <span className={styles.settingLabel}>清晰度</span>
        <div className={styles.settingOptions}>
          {DRAMA_QUALITIES.map((item) => (
            <button
              key={item}
              type="button"
              className={styles.settingChip}
              data-active={player.quality === item}
              onClick={() => player.chooseQuality(item)}
            >
              {item}
              {player.quality === item && <Check size={11} />}
            </button>
          ))}
        </div>
      </div>

      <div className={styles.settingGroup}>
        <span className={styles.settingLabel}>倍速</span>
        <div className={styles.settingOptions}>
          {DRAMA_SPEEDS.map((item) => (
            <button
              key={item}
              type="button"
              className={styles.settingChip}
              data-active={player.speed === item}
              onClick={() => player.chooseSpeed(item)}
            >
              {item}x
              {player.speed === item && <Check size={11} />}
            </button>
          ))}
        </div>
      </div>

      <button
        type="button"
        className={styles.switchRow}
        data-active={player.autoNext}
        onClick={player.toggleAutoNext}
      >
        <Repeat size={15} />
        <span>自动连播</span>
        <em>{player.autoNext ? '已开启' : '已关闭'}</em>
      </button>

      <p className={styles.settingsNote}>切清晰度会记住当前播放位置。</p>
    </div>
  );
}

export interface DramaPlayerChromeProps {
  player: DramaPlayerController;
  title: string;
  poster: string;
  backdrop?: string;
  vertical?: boolean;
  variant?: 'player' | 'feed';
  onBack: () => void;
  onTitleClick?: () => void;
  topExtra?: ReactNode;
  hint?: ReactNode;
  onNextSeries?: () => void;
  episodesLoading?: boolean;
  className?: string;
}

export function DramaPlayerChrome({
  player,
  title,
  poster,
  backdrop,
  vertical = false,
  variant = 'player',
  onBack,
  onTitleClick,
  topExtra,
  hint,
  onNextSeries,
  episodesLoading = false,
  className,
}: DramaPlayerChromeProps) {
  const progressPercent =
    player.duration > 0 ? (player.currentTime / player.duration) * 100 : 0;
  const bufferedPercent =
    player.duration > 0 ? (player.buffered / player.duration) * 100 : 0;
  const hasNext =
    player.canSwitchEpisodes &&
    player.episodeIndex + 1 < player.totalEpisodes;
  const canPrev = player.canSwitchEpisodes && player.episodeIndex > 0;
  const hasEpisode = Boolean(player.episode);

  return (
    <div
      ref={player.pageRef}
      className={clsx(styles.shell, className)}
      data-variant={variant}
      data-landscape={player.landscape}
      data-panel={player.showEpisodes}
      data-feed={variant === 'feed'}
      onPointerMove={player.handlePointerMove}
    >
      <div
        className={styles.backdrop}
        style={{
          backgroundImage: backdrop ? `url(${backdrop})` : undefined,
        }}
        aria-hidden="true"
      />
      <div className={styles.backdropShade} aria-hidden="true" />

      <header className={styles.topBar} data-visible={player.controlsVisible}>
        <div className={styles.topLeft}>
          {player.landscape ? (
            <button
              type="button"
              className={styles.roundButton}
              onClick={() => void player.toggleLandscape()}
              aria-label="退出横屏"
            >
              <X size={18} />
            </button>
          ) : (
            <button
              type="button"
              className={styles.roundButton}
              onClick={onBack}
              aria-label="返回"
            >
              <ArrowLeft size={18} />
            </button>
          )}
          <div className={styles.topTitle}>
            {onTitleClick ? (
              <button
                type="button"
                className={styles.titleButton}
                onClick={onTitleClick}
                title={`查看《${title}》详情`}
              >
                {title}
              </button>
            ) : (
              <strong>{title}</strong>
            )}
            <span>
              {player.episodeLabel}
              {player.totalEpisodes > 0
                ? ` · 共 ${player.totalEpisodes} 集`
                : ''}
            </span>
          </div>
        </div>
        <div className={styles.topRight}>
          {topExtra}
          <button
            type="button"
            className={styles.roundButton}
            data-active={player.favorite}
            onClick={player.toggleFavorite}
            aria-label={player.favorite ? '取消收藏' : '收藏'}
          >
            <Heart
              size={17}
              fill={player.favorite ? 'currentColor' : 'none'}
            />
          </button>
          <button
            type="button"
            className={styles.roundButton}
            data-active={player.showEpisodes}
            onClick={player.toggleEpisodes}
            aria-label="选集"
          >
            <ListVideo size={17} />
          </button>
        </div>
      </header>

      {hint && (
        <div className={styles.hint} data-visible={player.controlsVisible}>
          {hint}
        </div>
      )}

      {!vertical && player.canLandscape && !player.landscape && (
        <button
          type="button"
          className={styles.rotatePrompt}
          onClick={() => void player.toggleLandscape()}
        >
          <Tv size={14} />
          横屏观看
        </button>
      )}

      <main className={styles.stage}>
        <div
          className={styles.videoFrame}
          data-vertical={vertical}
          style={{ '--aspect': player.aspect } as CSSProperties}
        >
          {!player.ready && !player.failed && hasEpisode && player.src && (
            <div className={styles.videoLoading}>
              <span className={styles.loader} />
              <span>正在加载这一集…</span>
            </div>
          )}
          {player.failed ? (
            <div className={styles.videoFailed}>
              <p>这一集暂时播不了</p>
              <span>可能是编码不支持或网络中断。</span>
              <div className={styles.failedActions}>
                <button
                  type="button"
                  className={styles.primaryButton}
                  onClick={player.retry}
                >
                  <RotateCcw size={14} />
                  重试
                </button>
                {hasNext && (
                  <button
                    type="button"
                    className={styles.secondaryButton}
                    onClick={player.nextEpisode}
                  >
                    下一集
                  </button>
                )}
              </div>
            </div>
          ) : (
            <video
              key={`${player.episode?.vid ?? 'none'}:${player.quality}:${player.reloadKey}`}
              ref={player.videoRef}
              src={player.src || undefined}
              poster={player.episode?.cover || poster}
              playsInline
              muted={player.muted}
              preload="auto"
              className={styles.video}
              onClick={player.handleVideoClick}
              onContextMenu={(event) => event.preventDefault()}
              onCanPlay={player.videoEvents.onCanPlay}
              onPlaying={player.videoEvents.onPlaying}
              onPause={player.videoEvents.onPause}
              onWaiting={player.videoEvents.onWaiting}
              onTimeUpdate={player.videoEvents.onTimeUpdate}
              onEnded={player.videoEvents.onEnded}
              onError={player.videoEvents.onError}
            />
          )}

          {!player.playing &&
            player.ready &&
            !player.failed &&
            !player.ended && (
              <button
                type="button"
                className={styles.bigPlay}
                onClick={player.togglePlay}
                aria-label="播放"
              >
                <span className={styles.bigPlayPulse} aria-hidden="true" />
                <Play size={30} fill="currentColor" />
                <span className={styles.zzz} aria-hidden="true">
                  Zzz
                </span>
              </button>
            )}

          {player.burst > 0 && <PlayBurst key={player.burst} />}

          {player.ended && !player.failed && (
            <div className={styles.endOverlay}>
              <span className={styles.endKicker}>THE END</span>
              <p>本集完</p>
              <div className={styles.endActions}>
                <button
                  type="button"
                  className={styles.secondaryButton}
                  onClick={player.replay}
                >
                  <RotateCcw size={14} />
                  重播
                </button>
                {hasNext ? (
                  <button
                    type="button"
                    className={styles.primaryButton}
                    onClick={player.nextEpisode}
                  >
                    <Play size={14} fill="currentColor" />
                    下一集
                  </button>
                ) : onNextSeries ? (
                  <button
                    type="button"
                    className={styles.primaryButton}
                    onClick={onNextSeries}
                  >
                    <Play size={14} fill="currentColor" />
                    下一部
                  </button>
                ) : null}
              </div>
            </div>
          )}

          <div className={styles.controls} data-visible={player.controlsVisible}>
            <div className={styles.progressRow}>
              <span className={styles.time}>
                {formatTime(player.currentTime)}
              </span>
              <div
                className={styles.progressTrack}
                role="slider"
                aria-label="播放进度"
                aria-valuemin={0}
                aria-valuemax={Math.round(player.duration)}
                aria-valuenow={Math.round(player.currentTime)}
                tabIndex={0}
                onPointerDown={player.onProgressPointerDown}
                onPointerMove={player.onProgressPointerMove}
                onPointerUp={player.onProgressPointerUp}
                onPointerCancel={player.onProgressPointerUp}
                onKeyDown={player.onSeekKeyDown}
              >
                <span
                  className={styles.progressBuffered}
                  style={{ width: `${bufferedPercent}%` }}
                />
                <span
                  className={styles.progressPlayed}
                  style={{ width: `${progressPercent}%` }}
                />
                <span
                  className={styles.progressThumb}
                  style={{ left: `${progressPercent}%` }}
                />
              </div>
              <span className={styles.time}>{formatTime(player.duration)}</span>
            </div>

            <div className={styles.controlRow}>
              <div className={styles.controlLeft}>
                <button
                  type="button"
                  className={styles.iconButton}
                  onClick={player.prevEpisode}
                  disabled={!canPrev}
                  aria-label="上一集"
                >
                  <SkipBack size={17} />
                </button>
                <button
                  type="button"
                  className={styles.playButton}
                  onClick={player.togglePlay}
                  aria-label={player.playing ? '暂停' : '播放'}
                >
                  {player.playing ? (
                    <Pause size={19} fill="currentColor" />
                  ) : (
                    <Play size={19} fill="currentColor" />
                  )}
                </button>
                <button
                  type="button"
                  className={styles.iconButton}
                  onClick={player.nextEpisode}
                  disabled={!hasNext}
                  aria-label="下一集"
                >
                  <SkipForward size={17} />
                </button>
                <button
                  type="button"
                  className={styles.iconButton}
                  onClick={player.toggleMute}
                  aria-label={player.muted ? '打开声音' : '静音'}
                >
                  {player.muted ? (
                    <VolumeX size={17} />
                  ) : (
                    <Volume2 size={17} />
                  )}
                </button>
                <span className={styles.episodeLabel}>
                  {player.episodeLabel} / {player.totalEpisodes} 集
                </span>
              </div>

              <div className={styles.controlRight}>
                <button
                  type="button"
                  className={styles.textButton}
                  data-active={player.showSettings}
                  onClick={player.toggleSettings}
                  aria-label="播放设置"
                >
                  <Settings2 size={16} />
                  <span>设置</span>
                </button>
                {player.canLandscape && (
                  <button
                    type="button"
                    className={styles.textButton}
                    data-active={player.landscape}
                    onClick={() => void player.toggleLandscape()}
                    aria-label={player.landscape ? '退出横屏' : '横屏'}
                  >
                    <Tv size={16} />
                    <span>横屏</span>
                  </button>
                )}
                <button
                  type="button"
                  className={styles.textButton}
                  onClick={() => void player.toggleFullscreen()}
                  aria-label={player.fullscreen ? '退出全屏' : '全屏'}
                >
                  {player.fullscreen ? (
                    <Minimize size={16} />
                  ) : (
                    <Maximize size={16} />
                  )}
                  <span>全屏</span>
                </button>
              </div>
            </div>
          </div>

          {player.showSettings && (
            <PlayerSettings player={player} onClose={player.closeSettings} />
          )}
        </div>
      </main>

      {player.showEpisodes && (
        <aside className={styles.episodePanel}>
          <header>
            <div>
              <strong>选集</strong>
              <span>
                {player.totalEpisodes > 0
                  ? `共 ${player.totalEpisodes} 集`
                  : '剧集加载中'}
              </span>
            </div>
            <button
              type="button"
              className={styles.panelClose}
              onClick={player.closeEpisodes}
              aria-label="关闭选集"
            >
              <X size={16} />
            </button>
          </header>
          {player.episodes.length === 0 ? (
            <p className={styles.episodeEmpty}>
              {episodesLoading ? '选集加载中…' : '暂时没有选集'}
            </p>
          ) : (
            <div className={styles.episodeGrid}>
              {player.episodes.map((item, index) => (
                <button
                  key={item.vid}
                  type="button"
                  className={styles.episodeItem}
                  data-current={index === player.episodeIndex}
                  disabled={item.disabled}
                  title={item.title}
                  onClick={() => player.selectEpisode(index)}
                >
                  <span>{index + 1}</span>
                  {item.newlyUpdate && <em>新</em>}
                </button>
              ))}
            </div>
          )}
        </aside>
      )}

      {player.notice && <p className={styles.notice}>{player.notice}</p>}
    </div>
  );
}
