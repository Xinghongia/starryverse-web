export type SyncKind =
  | 'shelf'
  | 'anime_history'
  | 'novel_progress'
  | 'audio_progress'
  | 'anime_favorites'
  | 'drama_history'
  | 'drama_favorites'
  | 'manga_favorites'
  | 'manga_history'
  | 'gallery_favorites'
  | 'gallery_history'
  | 'lightnovel_progress';

export interface SyncChange {
  kind: SyncKind;
  key: string;
  updatedAt: number;
  deleted: boolean;
  payload: Record<string, unknown> | null;
}

export interface SyncItem extends SyncChange {
  deletedAt: number | null;
  seq: number;
}

export interface SyncResponse {
  items: SyncItem[];
  cursor: number;
  hasMore: boolean;
  serverTime: number;
}

export interface SyncTombstone {
  kind: SyncKind;
  key: string;
  deletedAt: number;
}
