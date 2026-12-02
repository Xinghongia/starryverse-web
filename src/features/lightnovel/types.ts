export interface LightNovelBook {
  aid: number;
  title: string;
  author: string;
  category: string;
  cover: string;
  status: string;
  updated: string;
  wordCount: string;
  tags: string[];
  intro: string;
  anime: boolean;
}

export interface LightNovelDownload {
  type: string;
  label: string;
  url: string;
}

export interface LightNovelDownloadLink {
  label: string;
  url: string;
}

export interface LightNovelDownloadEntry {
  label: string;
  links: LightNovelDownloadLink[];
}

export interface LightNovelDownloadPage {
  type: string;
  title: string;
  entries: LightNovelDownloadEntry[];
}

export interface LightNovelDetail extends LightNovelBook {
  heat: string;
  latestChapterId: number | null;
  latestChapterTitle: string;
  latestChapterUrl: string;
  directoryUrl: string;
  downloads: LightNovelDownload[];
}

export interface LightNovelAuthorPage {
  name: string;
  books: LightNovelBook[];
  page: number;
  totalPages: number;
}

export interface LightNovelReviewThread {
  rid: number;
  title: string;
  replies: number;
  views: number;
  author: string;
  updatedAt: string;
}

export interface LightNovelReviewPost {
  floor: number;
  author: string;
  uid: string;
  level: string;
  joinedAt: string;
  experience: string;
  points: string;
  avatar: string;
  postedAt: string;
  content: string;
}

export interface LightNovelReviewThreadDetail {
  rid: number;
  title: string;
  bookTitle: string;
  page: number;
  totalPages: number;
  posts: LightNovelReviewPost[];
}

export interface LightNovelChapterRef {
  id: number;
  title: string;
  volume: string;
}

export interface LightNovelVolume {
  id: string;
  title: string;
  chapters: { id: number; title: string }[];
}

export interface LightNovelDirectory {
  volumes: LightNovelVolume[];
  chapters: LightNovelChapterRef[];
}

export type LightNovelBlock =
  | { type: 'text'; text: string }
  | { type: 'image'; src: string; alt: string };

export interface LightNovelChapter {
  aid: number;
  cid: number;
  title: string;
  volume: string;
  blocks: LightNovelBlock[];
  index: number;
  total: number;
  prev: LightNovelChapterRef | null;
  next: LightNovelChapterRef | null;
}

export interface LightNovelHomeSection {
  id: string;
  title: string;
  books: LightNovelBook[];
  page: number;
  totalPages: number;
}

export interface LightNovelPage {
  books: LightNovelBook[];
  page: number;
  totalPages: number;
}

export type LightNovelSearchType = 'articlename' | 'author';

export interface LightNovelAwardEntry {
  rank: number;
  title: string;
  aid: number | null;
  cover: string;
}

export interface LightNovelAwardDivision {
  id: 'bunko' | 'tankobon' | 'overall';
  title: string;
  entries: LightNovelAwardEntry[];
}

export interface LightNovelAwards {
  year: number;
  years: number[];
  divisions: LightNovelAwardDivision[];
}

export interface LightNovelServiceStatus {
  configured: boolean;
  status: 'none' | 'linked' | 'needs_relogin';
  usernameMasked: string;
  lastVerifiedAt: number | null;
  lastLoginAt: number | null;
}

export interface LightNovelStatus {
  enabled: boolean;
  service: LightNovelServiceStatus;
  linked: boolean;
  linkStatus: string;
  writeback: boolean;
  username: string;
}

export interface LightNovelLinkInfo {
  service: LightNovelServiceStatus;
  status: 'none' | 'linked' | 'needs_relogin';
  username: string;
  linkedAt: number | null;
  upstreamUserId: string;
  writeback: boolean;
  credentialsSaved: boolean;
}

export interface LightNovelShelfItem {
  bid: number;
  aid: number;
  classId: number;
  title: string;
  author: string;
  cover: string;
  cid: number | null;
  chapterTitle: string;
  sortOrder: number;
  updatedAt?: number;
}

export interface LightNovelCaptchaFlow {
  flowId: string;
  captchaDataUrl: string;
  expiresAt: number;
}

export interface LightNovelLoginResult {
  ok: boolean;
  username: string;
  upstreamUserId: string;
  credentialsSaved: boolean;
  writeback: boolean;
}
