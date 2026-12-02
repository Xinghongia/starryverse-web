export type NovelSort = 'default' | 'score' | 'word' | 'status';

export const NOVEL_SORT_OPTIONS: Array<{ id: NovelSort; label: string }> = [
  { id: 'default', label: '默认' },
  { id: 'score', label: '评分高' },
  { id: 'word', label: '字数多' },
  { id: 'status', label: '已完结优先' },
];

export function normalizeNovelSort(value: string | null): NovelSort {
  return NOVEL_SORT_OPTIONS.some((option) => option.id === value)
    ? (value as NovelSort)
    : 'default';
}

interface SortableNovel {
  score: string;
  wordNumber: number;
  creationStatus: number;
}

function scoreOf(value: string): number {
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : -1;
}

function statusRank(status: number): number {
  if (status === 0) return 0;
  if (status === 1) return 1;
  if (status === 4) return 2;
  return 3;
}

/**
 * 番茄没有服务端排序，这里只排当前页；用原始下标做稳定兜底。
 */
export function sortNovelItems<T extends SortableNovel>(
  items: T[],
  sort: NovelSort,
): T[] {
  if (sort === 'default' || items.length < 2) return items;
  return items
    .map((item, index) => ({ item, index }))
    .sort((left, right) => {
      let diff = 0;
      if (sort === 'score') {
        diff = scoreOf(right.item.score) - scoreOf(left.item.score);
      } else if (sort === 'word') {
        diff = right.item.wordNumber - left.item.wordNumber;
      } else if (sort === 'status') {
        diff =
          statusRank(left.item.creationStatus) -
          statusRank(right.item.creationStatus);
      }
      return diff !== 0 ? diff : left.index - right.index;
    })
    .map((entry) => entry.item);
}

export function sortAnimeByScore<T extends { score: number }>(
  videos: T[],
): T[] {
  if (videos.length < 2) return videos;
  return videos
    .map((video, index) => ({ video, index }))
    .sort((left, right) => {
      const diff = right.video.score - left.video.score;
      return diff !== 0 ? diff : left.index - right.index;
    })
    .map((entry) => entry.video);
}
