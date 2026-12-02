import type { FanqieDramaCard } from '../../lib/fanqie/types';

export type DramaSort = 'default' | 'hot' | 'score' | 'episodes';

export const DRAMA_SORT_OPTIONS: Array<{ id: DramaSort; label: string }> = [
  { id: 'default', label: '综合' },
  { id: 'hot', label: '最热' },
  { id: 'score', label: '高分' },
  { id: 'episodes', label: '集数多' },
];

function scoreOf(item: FanqieDramaCard): number {
  const value = Number(item.score);
  return Number.isFinite(value) ? value : 0;
}

export function sortDramaItems(
  items: FanqieDramaCard[],
  sort: DramaSort,
): FanqieDramaCard[] {
  if (sort === 'default') return items;
  const copy = [...items];
  if (sort === 'hot') {
    copy.sort(
      (left, right) =>
        right.playCount - left.playCount ||
        scoreOf(right) - scoreOf(left) ||
        right.episodeCount - left.episodeCount,
    );
  } else if (sort === 'score') {
    copy.sort(
      (left, right) =>
        scoreOf(right) - scoreOf(left) ||
        right.playCount - left.playCount ||
        right.episodeCount - left.episodeCount,
    );
  } else {
    copy.sort(
      (left, right) =>
        right.episodeCount - left.episodeCount ||
        right.playCount - left.playCount ||
        scoreOf(right) - scoreOf(left),
    );
  }
  return copy;
}
