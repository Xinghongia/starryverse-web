import { siteFetch } from '../../lib/site/api';
import type {
  GalleryDetail,
  GalleryHome,
  GalleryListResult,
  GalleryTaxonomy,
} from './types';

function query(
  params: Record<string, string | number | undefined>,
): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === '') continue;
    search.set(key, String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : '';
}

export function getGalleryHome(): Promise<GalleryHome> {
  return siteFetch('/gallery/home');
}

export function getGalleryPosts(params: {
  page?: number;
  perPage?: number;
  category?: number;
  tag?: number;
  search?: string;
  sort?: 'latest' | 'popular';
  range?: string;
}): Promise<GalleryListResult> {
  return siteFetch(`/gallery/posts${query(params)}`);
}

export function getGalleryPost(id: number | string): Promise<GalleryDetail> {
  return siteFetch(`/gallery/posts/${id}`);
}

export function getGalleryTaxonomy(): Promise<GalleryTaxonomy> {
  return siteFetch('/gallery/taxonomy');
}

export function updateGallerySettings(input: {
  enabled: boolean;
  ageConfirmed?: boolean;
}): Promise<{
  ok: boolean;
  gallery: { enabled: boolean; ageConfirmedAt: number | null };
}> {
  return siteFetch('/gallery/settings', {
    method: 'POST',
    body: input,
  });
}

export function galleryImage(
  url: string,
  width: 320 | 480 | 960 | 1440 | 'full' = 480,
): string {
  if (!url) return '';
  return `/api/gallery/image?u=${encodeURIComponent(url)}&w=${width}`;
}
