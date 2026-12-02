export interface FanqieBookDetail {
  bookId: string;
  title: string;
  author: string;
  authorId: string;
  authorAvatar: string;
  abstract: string;
  cover: string;
  category: string;
  creationStatus: number;
  wordNumber: number;
  serialCount: number;
  readCount: string;
  score: string;
  tags: string[];
  lastChapterTitle: string;
  subInfo: string;
  isAudio: boolean;
  originalBookId: string;
}

export interface FanqieChapter {
  id: string;
  title: string;
  volume: string;
  index: number;
  version: string;
}

export interface FanqieDirectory {
  bookId: string;
  title: string;
  author: string;
  cover: string;
  abstract: string;
  chapters: FanqieChapter[];
  volumes: string[];
}

export interface FanqieChapterParagraph {
  /** 上游 HTML 的 `p[idx]`，段评接口用它定位。 */
  index: number;
  text: string;
}

export interface FanqieChapterContent {
  id: string;
  title: string;
  text: string;
  paragraphs: FanqieChapterParagraph[];
  source: 'content' | 'batch';
}

export interface FanqieSearchItem {
  id: string;
  title: string;
  author: string;
  cover: string;
  abstract: string;
  category: string;
  wordNumber: number;
  creationStatus: number;
  score: string;
  isAudio: boolean;
}

export interface FanqieSearchResult {
  query: string;
  tabTitle: string;
  items: FanqieSearchItem[];
  hasMore: boolean;
  nextOffset: number | null;
}

export interface FanqieBookCard {
  id: string;
  title: string;
  author: string;
  cover: string;
  abstract: string;
  category: string;
  creationStatus: number;
  wordNumber: number;
  readCount: string;
  score: string;
  rankScore: string;
  subInfo: string;
  lastChapterTitle: string;
  tags: string[];
  isAudio: boolean;
}

export interface FanqieHomeTab {
  type: number;
  title: string;
}

export interface FanqieHomeSection {
  id: string;
  name: string;
  alias: string;
  books: FanqieBookCard[];
}

export interface FanqieHome {
  tab: number;
  tabs: FanqieHomeTab[];
  sections: FanqieHomeSection[];
  nextOffset: number;
  sessionId: string;
}

export interface FanqieGuessFeed {
  books: FanqieBookCard[];
  hasMore: boolean;
  nextOffset: number;
}

export interface FanqieCategoryTab {
  name: string;
  value: string;
}

export interface FanqieCategoryDim {
  name: string;
  value: string;
}

export interface FanqieCategoryTile {
  id: string;
  name: string;
  dim: string;
  hot: boolean;
}

export interface FanqieCategoryGroup {
  name: string;
  value: string;
  tiles: FanqieCategoryTile[];
}

export interface FanqieCategories {
  tabs: FanqieCategoryTab[];
  dims: FanqieCategoryDim[];
  groups: FanqieCategoryGroup[];
}

export interface FanqieRankTab {
  name: string;
  algo: number;
}

export interface FanqieRankCategory {
  id: number;
  name: string;
  cover: string;
}

export interface FanqieRankCatalog {
  rankId: string;
  ranks: FanqieRankTab[];
  categories: FanqieRankCategory[];
}

export interface FanqieRankEntry extends FanqieBookCard {
  position: number;
}

export interface FanqieRankBoard {
  rankId: string;
  algo: number;
  category: number;
  entries: FanqieRankEntry[];
  hasMore: boolean;
  nextOffset: number;
}

export interface FanqieHotTag {
  title: string;
  meta: string;
  note: string;
  label: string;
}

export interface FanqieHotSearch {
  title: string;
  tags: FanqieHotTag[];
}

export interface FanqieReview {
  id: string;
  text: string;
  score: number;
  diggCount: number;
  replyCount: number;
  readSeconds: number;
  createdAt: number;
  /** 批量换 JPEG 头像用；书评/剧评都会带。 */
  userId: string;
  userName: string;
  userAvatar: string;
  isAuthor: boolean;
}

export interface FanqieReviewPage {
  items: FanqieReview[];
  total: number;
  scoreCount: number;
  context: string;
  hasMore: boolean;
  nextOffset: number;
  /** 短剧剧评用 cursor 翻页，小说书评仍用 nextOffset。 */
  nextCursor?: string;
}

export interface FanqieParagraphIdea {
  index: number;
  count: number;
  userCount: number;
  isAuthor: boolean;
}

export interface FanqieChapterIdeas {
  itemVersion: string;
  paragraphs: FanqieParagraphIdea[];
}

export interface FanqieParagraphComment {
  id: string;
  text: string;
  diggCount: number;
  replyCount: number;
  createdAt: number;
  userId: string;
  userName: string;
  userAvatar: string;
  isAuthor: boolean;
}

export interface FanqieParagraphCommentPage {
  items: FanqieParagraphComment[];
  total: number;
  hasMore: boolean;
  cursor: string;
}

export interface FanqieCommentReply {
  id: string;
  text: string;
  diggCount: number;
  replyCount: number;
  createdAt: number;
  userId: string;
  userName: string;
  userAvatar: string;
  isAuthor: boolean;
  subReplies: FanqieCommentReply[];
}

export interface FanqieCommentReplyPage {
  items: FanqieCommentReply[];
  total: number;
  hasMore: boolean;
  cursor: string;
}

export interface FanqieAudioTone {
  id: string;
  title: string;
  description: string;
  badge: string;
  iconUrl: string;
  isMultiTone: boolean;
  gender: number;
}

export interface FanqieAudioToneSet {
  genreType: number;
  hasFixedTone: boolean;
  relatedNovelId: string;
  relatedNovelTitle: string;
  audioBookIds: string[];
  recommendTone: string;
  ttsTones: FanqieAudioTone[];
  narratorTones: FanqieAudioTone[];
  offlineTones: FanqieAudioTone[];
}

export interface FanqieAudioStreamInfo {
  bookId: string;
  itemId: string;
  toneId: string;
  duration: number;
  size: number;
  mime: string;
  encrypted: boolean;
  streamUrl: string;
}

export interface FanqieAudioHomeSection {
  id: string;
  title: string;
  books: FanqieSearchItem[];
}

export interface FanqieAudioHome {
  sections: FanqieAudioHomeSection[];
}

export interface FanqieAudioRankEntry extends FanqieBookCard {
  position: number;
}

export interface FanqieAudioRankBoard {
  type: number;
  title: string;
  entries: FanqieAudioRankEntry[];
  hasMore: boolean;
  nextOffset: number;
}

export interface FanqieAudioCue {
  startMs: number;
  text: string;
}

export interface FanqieAudioTimeline {
  cues: FanqieAudioCue[];
}

export interface FanqieAudioTimepointEntry {
  startTime: number;
  startPara: number;
  startOff: number;
  endPara: number;
  endOff: number;
}

export interface FanqieAudioTimepoint {
  novelBookId: string;
  novelItemId: string;
  novelItemTitle: string;
  entries: FanqieAudioTimepointEntry[];
}

export interface FanqieUserAvatar {
  name: string;
  avatar: string;
}

export interface FanqieAuthorProfile {
  id: string;
  name: string;
  avatar: string;
  description: string;
  level: string;
  followerCount: number;
  workCount: number;
  works: FanqieBookCard[];
  hasMore: boolean;
}

/** 短剧/漫剧共用一套 series 数据。 */
export type FanqieDramaKind = 'video' | 'manju';

export interface FanqieDramaCard {
  seriesId: string;
  kind: FanqieDramaKind;
  title: string;
  cover: string;
  intro: string;
  episodeCount: number;
  episodeLabel: string;
  playCount: number;
  followerCount: number;
  score: string;
  hotScore: number;
  categories: string[];
  firstVid: string;
  /** true=竖屏；null=上游没给，播放器按可横屏处理。 */
  vertical: boolean | null;
  duration: number;
  status: number;
  color: string;
  relatedAlbumId: string;
  badge: string;
  badgeColors: string[];
}

export interface FanqieDramaCastMember {
  id: string;
  actor: string;
  role: string;
  avatar: string;
  intro: string;
}

export interface FanqieDramaEpisode {
  vid: string;
  title: string;
  index: number;
  duration: number;
  cover: string;
  vertical: boolean | null;
  disabled: boolean;
  newlyUpdate: boolean;
  preview: boolean;
}

export interface FanqieDramaRelatedBook {
  id: string;
  title: string;
  cover: string;
  status: string;
  wordCount: number;
}

export interface FanqieDramaDetail extends FanqieDramaCard {
  cast: FanqieDramaCastMember[];
  episodes: FanqieDramaEpisode[];
  originalBook: FanqieDramaRelatedBook | null;
  commentCount: number;
}

export interface FanqieDramaFeedPage {
  kind: FanqieDramaKind;
  items: FanqieDramaCard[];
  hasMore: boolean;
  nextOffset: number;
  sessionId: string;
}

export interface FanqieDramaPoolCategory {
  name: string;
  count: number;
}

export interface FanqieDramaPool {
  kind: FanqieDramaKind;
  items: FanqieDramaCard[];
  categories: FanqieDramaPoolCategory[];
  total: number;
}

export interface FanqieDramaPage {
  kind: FanqieDramaKind;
  page: number;
  size: number;
  items: FanqieDramaCard[];
  categories: FanqieDramaPoolCategory[];
  hasMore: boolean;
}

export interface FanqieDramaSearchResult {
  query: string;
  items: FanqieDramaCard[];
  hasMore: boolean;
  nextOffset: number | null;
}

export interface FanqieDramaCapabilities {
  ffmpeg: boolean;
}
