import clsx from 'clsx';
import { Heart } from 'lucide-react';
import type { VideoEpisode } from '../../lib/myuko';
import styles from './EpisodeGrid.module.css';

/**
 * 票根式选集按钮，详情页和播放页抽屉共用。
 * 默认显示接口给的 displayName；没有名字时单集显示「正片」，其余显示 EP。
 * watchedNum 是观看历史里上次看到的那一集，用樱花贴纸单独标出来。
 */
export function EpisodeGrid({
  episodes,
  activeNum,
  watchedNum,
  onSelect,
  className,
}: {
  episodes: VideoEpisode[];
  activeNum?: number | null;
  watchedNum?: number | null;
  onSelect: (episode: VideoEpisode) => void;
  className?: string;
}) {
  return (
    <div className={clsx(styles.grid, className)}>
      {episodes.map((episode) => {
        const active = activeNum === episode.num;
        const watched = watchedNum === episode.num;
        const name = episode.displayName.trim();
        return (
          <button
            key={`${episode.code}-${episode.num}`}
            type="button"
            className={clsx(
              styles.ticket,
              active && styles.active,
              watched && styles.watched,
            )}
            aria-current={active ? 'true' : undefined}
            aria-label={`播放 ${episode.displayName || `第 ${episode.num} 话`}${
              watched ? '，上次看到这里' : ''
            }`}
            onClick={() => onSelect(episode)}
          >
            {watched && (
              <span className={styles.watchedBadge}>
                <Heart size={9} fill="currentColor" />
                上次看到
              </span>
            )}
            <span className={styles.num}>{String(episode.num).padStart(2, '0')}</span>
            <span className={styles.info}>
              <span className={styles.name}>
                {name || (episodes.length === 1 ? '正片' : 'EP')}
              </span>
              {episode.isVip && <span className={styles.vip}>VIP</span>}
            </span>
          </button>
        );
      })}
    </div>
  );
}
