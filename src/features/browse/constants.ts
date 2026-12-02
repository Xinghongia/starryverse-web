export const SORT_OPTIONS = [
  { id: '', label: '综合' },
  { id: 'latest', label: '最新' },
  { id: 'hottest', label: '最热' },
  { id: 'score', label: '高分' },
  { id: 'discuss', label: '讨论最多' },
] as const;

export const BROWSE_PAGE_SIZE = 30;
export const BROWSE_PAGE_SIZE_OPTIONS = [20, 30, 50];
export const FILTER_OPTION_LIMIT = 10;

export type SortId = (typeof SORT_OPTIONS)[number]['id'];
