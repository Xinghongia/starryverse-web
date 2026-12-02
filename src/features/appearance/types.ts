export type BackgroundOrientation =
  | 'landscape'
  | 'portrait'
  | 'square'
  | 'unknown';

export interface BackgroundItem {
  name: string;
  url: string;
  width: number;
  height: number;
  orientation: BackgroundOrientation;
  timestamp: number;
}

export interface BackgroundPool {
  landscape: BackgroundItem[];
  portrait: BackgroundItem[];
  square: BackgroundItem[];
  unknown: BackgroundItem[];
  total: number;
  updatedAt: string;
}

export type ViewportOrientation = 'landscape' | 'portrait';
