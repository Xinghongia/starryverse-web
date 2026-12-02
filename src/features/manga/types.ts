import type { JmProfile } from '../../lib/site/types';

export interface MangaItem {
  id: string;
  title: string;
  author: string;
  category: string;
  categorySub: string;
  cover: string;
  coverPath: string;
  updatedAt: number;
  addDate: string;
}

export interface MangaHomeBlock {
  id: string;
  type: string;
  title: string;
  filter: string;
  items: MangaItem[];
}

export interface MangaSeriesChapter {
  id: string;
  name: string;
  sort: number;
}

export interface MangaAlbum {
  id: string;
  title: string;
  description: string;
  cover: string;
  coverPath: string;
  authors: string[];
  tags: string[];
  category: string;
  series: MangaSeriesChapter[];
  seriesId: string;
  related: MangaItem[];
  stats: {
    views: number;
    likes: number;
    comments: number;
    photos: number;
  };
  addTime: number;
  updatedAt: number;
  favorite: boolean;
  liked: boolean;
}

export interface MangaDailyRecord {
  date: string;
  signed: boolean;
  bonus: boolean;
}

export interface MangaDaily {
  dailyId: string;
  eventName: string;
  threeDaysCoin: number;
  records: MangaDailyRecord[];
}

export interface MangaAccountProfile {
  linked: boolean;
  profile: JmProfile | null;
  settings: {
    imageShunt: number;
    apiOrigin: string;
  };
  apiHosts: string[];
  apiHostLocked: boolean;
  loginOrigin: string;
}

export interface MangaChapterImage {
  name: string;
  page: string;
  path: string;
  src: string;
  host?: string;
}

export interface MangaChapter {
  id: string;
  albumId: string;
  scrambleId: number;
  speed: string;
  images: MangaChapterImage[];
}

export interface MangaWeek {
  periods: { id: string; label: string }[];
  types: { id: string; label: string }[];
}

export interface MangaCategory {
  id: string;
  name: string;
  slug: string;
  total: number;
  children: { id: string; name: string; slug: string }[];
}

export interface MangaTagGroup {
  title: string;
  tags: string[];
}

export interface MangaListPage {
  items: MangaItem[];
  total: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
}

export interface MangaFavoriteItem extends MangaItem {
  recordId: string;
}

export interface MangaHistoryItem {
  albumId: string;
  title: string;
  author: string;
  cover: string;
  coverPath: string;
  page: number;
  total: number;
  updatedAt: number;
  recordIds: string[];
}

export interface MangaFavoriteRecord {
  albumId: string;
  title: string;
  cover: string;
  coverPath: string;
  author: string;
  category: string;
  categorySub: string;
  createdAt: number;
  updatedAt: number;
}

export interface MangaHistoryRecord {
  albumId: string;
  title: string;
  cover: string;
  coverPath: string;
  author: string;
  chapterId: string;
  chapterIndex: number;
  chapterName: string;
  page: number;
  total: number;
  updatedAt: number;
}
