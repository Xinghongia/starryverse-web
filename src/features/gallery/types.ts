export interface GalleryCardItem {
  id: number;
  title: string;
  slug: string;
  link: string;
  date: string;
  image: string;
  categories: number[];
  tags: number[];
  photos: number;
  videos: number;
  views?: number;
}

export interface GalleryTerm {
  id: number;
  name: string;
  slug: string;
  count: number;
  kind: 'category' | 'tag';
}

export interface GalleryTaxonomy {
  types: GalleryTerm[];
  series: GalleryTerm[];
  cosplayers: GalleryTerm[];
  tags: GalleryTerm[];
}

export interface GalleryListResult {
  items: GalleryCardItem[];
  page: number;
  perPage: number;
  totalPages: number;
  total: number;
}

export interface GalleryDetail extends GalleryCardItem {
  images: string[];
  videoId: string;
  videoMasterUrl: string;
  externalUrl: string;
  related: GalleryCardItem[];
}

export interface GalleryHome {
  latest: GalleryCardItem[];
  popular: { range: string; label: string; items: GalleryCardItem[] }[];
  taxonomy: GalleryTaxonomy;
}

export interface GalleryFavoriteRecord {
  id: string;
  title: string;
  cover: string;
  photos: number;
  videos: number;
  createdAt: number;
  updatedAt: number;
}

export interface GalleryHistoryRecord {
  id: string;
  title: string;
  cover: string;
  viewedAt: number;
}
