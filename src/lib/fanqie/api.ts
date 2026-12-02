import type {
  FanqieAudioHome,
  FanqieAudioRankBoard,
  FanqieAudioStreamInfo,
  FanqieAudioTimeline,
  FanqieAudioTimepoint,
  FanqieAudioToneSet,
  FanqieAuthorProfile,
  FanqieBookDetail,
  FanqieCategories,
  FanqieChapterContent,
  FanqieChapterIdeas,
  FanqieCommentReplyPage,
  FanqieDirectory,
  FanqieDramaCapabilities,
  FanqieDramaDetail,
  FanqieDramaFeedPage,
  FanqieDramaKind,
  FanqieDramaPage,
  FanqieDramaPool,
  FanqieDramaSearchResult,
  FanqieGuessFeed,
  FanqieHome,
  FanqieHotSearch,
  FanqieParagraphCommentPage,
  FanqieRankBoard,
  FanqieRankCatalog,
  FanqieReviewPage,
  FanqieSearchResult,
  FanqieUserAvatar,
} from './types';

export class FanqieApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, status = 0, code = 'fanqie_error') {
    super(message);
    this.name = 'FanqieApiError';
    this.status = status;
    this.code = code;
  }
}

async function request<T>(path: string, signal?: AbortSignal): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/fanqie${path}`, {
      signal,
      headers: { accept: 'application/json' },
      cache: 'no-store',
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new FanqieApiError('网络连接失败，请稍后再试', 0, 'network_error');
  }
  const payload = (await response.json().catch(() => null)) as
    | { message?: string; error?: string }
    | null;
  if (!response.ok) {
    throw new FanqieApiError(
      payload?.message || payload?.error || `接口返回 HTTP ${response.status}`,
      response.status,
      payload?.error || 'fanqie_error',
    );
  }
  return payload as T;
}

export function searchNovels(
  query: string,
  options: { offset?: number; count?: number; tabType?: number } = {},
  signal?: AbortSignal,
): Promise<FanqieSearchResult> {
  const params = new URLSearchParams({
    q: query,
    offset: String(options.offset ?? 0),
    count: String(options.count ?? 12),
  });
  if (options.tabType) params.set('tab_type', String(options.tabType));
  return request<FanqieSearchResult>(`/search?${params.toString()}`, signal);
}

export function getBookDetail(
  bookId: string,
  signal?: AbortSignal,
): Promise<FanqieBookDetail> {
  return request<FanqieBookDetail>(`/books/${bookId}`, signal);
}

export function getDirectory(
  bookId: string,
  signal?: AbortSignal,
): Promise<FanqieDirectory> {
  return request<FanqieDirectory>(`/books/${bookId}/chapters`, signal);
}

export function getChapter(
  bookId: string,
  chapterId: string,
  signal?: AbortSignal,
): Promise<FanqieChapterContent> {
  return request<FanqieChapterContent>(
    `/books/${bookId}/chapters/${chapterId}`,
    signal,
  );
}

export function getAudioTones(
  bookId: string,
  signal?: AbortSignal,
): Promise<FanqieAudioToneSet> {
  return request<FanqieAudioToneSet>(`/books/${bookId}/tones`, signal);
}

export function getAudioPlayInfo(
  bookId: string,
  itemId: string,
  toneId = '0',
  signal?: AbortSignal,
): Promise<FanqieAudioStreamInfo> {
  const params = new URLSearchParams({ item: itemId, tone: toneId });
  return request<FanqieAudioStreamInfo>(
    `/books/${bookId}/audio-playinfo?${params.toString()}`,
    signal,
  );
}

export function getAudioHome(
  signal?: AbortSignal,
): Promise<FanqieAudioHome> {
  return request<FanqieAudioHome>('/audio/home', signal);
}

export function getAudioRank(
  type: number,
  offset = 0,
  signal?: AbortSignal,
): Promise<FanqieAudioRankBoard> {
  const params = new URLSearchParams({
    type: String(type === 0 ? 0 : 1),
    offset: String(Math.max(0, offset)),
  });
  return request<FanqieAudioRankBoard>(
    `/audio/rank?${params.toString()}`,
    signal,
  );
}

export function getAudioTimeline(
  itemId: string,
  toneId = '0',
  genre = 1,
  signal?: AbortSignal,
): Promise<FanqieAudioTimeline> {
  const params = new URLSearchParams({
    tone: toneId,
    genre: String(genre),
  });
  return request<FanqieAudioTimeline>(
    `/chapters/${itemId}/timeline?${params.toString()}`,
    signal,
  );
}

export function getAudioTimepoint(
  bookId: string,
  itemId: string,
  toneId = '0',
  signal?: AbortSignal,
): Promise<FanqieAudioTimepoint> {
  const params = new URLSearchParams({ item: itemId, tone: toneId });
  return request<FanqieAudioTimepoint>(
    `/books/${bookId}/audio-timepoint?${params.toString()}`,
    signal,
  );
}

export function getHome(
  tab = 2,
  options: { offset?: number; sessionId?: string } = {},
  signal?: AbortSignal,
): Promise<FanqieHome> {
  const params = new URLSearchParams({ tab: String(tab) });
  if (options.offset) params.set('offset', String(options.offset));
  if (options.sessionId) params.set('session_id', options.sessionId);
  return request<FanqieHome>(`/home?${params.toString()}`, signal);
}

export function getCategories(
  tab = 1,
  signal?: AbortSignal,
): Promise<FanqieCategories> {
  return request<FanqieCategories>(`/categories?tab=${tab}`, signal);
}

export function getGuessFeed(
  offset = 0,
  pages = 2,
  signal?: AbortSignal,
): Promise<FanqieGuessFeed> {
  const params = new URLSearchParams({
    offset: String(offset),
    pages: String(pages),
  });
  return request<FanqieGuessFeed>(`/guess?${params.toString()}`, signal);
}

export function getRankCatalog(
  signal?: AbortSignal,
): Promise<FanqieRankCatalog> {
  return request<FanqieRankCatalog>('/ranks', signal);
}

export function getRankBoard(
  rankId: string,
  options: { algo: number; category?: number; offset?: number; limit?: number },
  signal?: AbortSignal,
): Promise<FanqieRankBoard> {
  const params = new URLSearchParams({
    algo: String(options.algo),
    category: String(options.category ?? 0),
    offset: String(options.offset ?? 0),
    limit: String(options.limit ?? 20),
  });
  return request<FanqieRankBoard>(
    `/ranks/${rankId}?${params.toString()}`,
    signal,
  );
}

export function getHotSearch(signal?: AbortSignal): Promise<FanqieHotSearch> {
  return request<FanqieHotSearch>('/search/hot', signal);
}

export function getBookReviews(
  bookId: string,
  options: { offset?: number; count?: number } = {},
  signal?: AbortSignal,
): Promise<FanqieReviewPage> {
  const params = new URLSearchParams({
    offset: String(options.offset ?? 0),
    count: String(options.count ?? 10),
  });
  return request<FanqieReviewPage>(
    `/books/${bookId}/comments?${params.toString()}`,
    signal,
  );
}

export function getDramaReviews(
  seriesId: string,
  options: { cursor?: string; count?: number; sort?: number } = {},
  signal?: AbortSignal,
): Promise<FanqieReviewPage> {
  const params = new URLSearchParams({
    count: String(options.count ?? 10),
  });
  if (options.cursor) params.set('cursor', options.cursor);
  if (options.sort) params.set('sort', String(options.sort));
  return request<FanqieReviewPage>(
    `/drama/series/${encodeURIComponent(seriesId)}/comments?${params.toString()}`,
    signal,
  );
}

export function getDramaReviewReplies(
  seriesId: string,
  commentId: string,
  options: { cursor?: string; count?: number } = {},
  signal?: AbortSignal,
): Promise<FanqieCommentReplyPage> {
  const params = new URLSearchParams({
    count: String(options.count ?? 20),
  });
  if (options.cursor) params.set('cursor', options.cursor);
  return request<FanqieCommentReplyPage>(
    `/drama/series/${encodeURIComponent(seriesId)}/comments/${encodeURIComponent(commentId)}/replies?${params.toString()}`,
    signal,
  );
}

export function getAuthorProfile(
  authorId: string,
  signal?: AbortSignal,
): Promise<FanqieAuthorProfile> {
  return request<FanqieAuthorProfile>(`/authors/${authorId}`, signal);
}

export function getChapterIdeas(
  bookId: string,
  chapterId: string,
  version = '',
  signal?: AbortSignal,
): Promise<FanqieChapterIdeas> {
  const params = new URLSearchParams();
  if (version) params.set('version', version);
  const query = params.toString();
  return request<FanqieChapterIdeas>(
    `/books/${bookId}/chapters/${chapterId}/ideas${query ? `?${query}` : ''}`,
    signal,
  );
}

export async function getUserAvatars(
  userIds: string[],
  signal?: AbortSignal,
): Promise<Record<string, string>> {
  const unique = [...new Set(userIds.filter(Boolean))];
  if (!unique.length) return {};
  const chunks: string[][] = [];
  for (let index = 0; index < unique.length; index += 30) {
    chunks.push(unique.slice(index, index + 30));
  }
  const pages = await Promise.all(
    chunks.map((chunk) =>
      request<{ avatars: Record<string, FanqieUserAvatar> }>(
        `/users/avatars?ids=${encodeURIComponent(chunk.join(','))}`,
        signal,
      ),
    ),
  );
  const output: Record<string, string> = {};
  for (const page of pages) {
    for (const [id, value] of Object.entries(page.avatars)) {
      if (value.avatar) output[id] = value.avatar;
    }
  }
  return output;
}

export function getCommentReplies(
  bookId: string,
  commentId: string,
  options: {
    groupId?: string;
    source?: number;
    type?: number;
    cursor?: string;
    count?: number;
  } = {},
  signal?: AbortSignal,
): Promise<FanqieCommentReplyPage> {
  const params = new URLSearchParams({
    book_id: bookId,
    group_id: options.groupId ?? bookId,
    source: String(options.source ?? 501),
    type: String(options.type ?? 2),
    count: String(options.count ?? 20),
  });
  if (options.cursor) params.set('cursor', options.cursor);
  return request<FanqieCommentReplyPage>(
    `/comments/${commentId}/replies?${params.toString()}`,
    signal,
  );
}

export function getDramaFeed(
  kind: FanqieDramaKind,
  options: { offset?: number; sessionId?: string } = {},
  signal?: AbortSignal,
): Promise<FanqieDramaFeedPage> {
  const params = new URLSearchParams({ kind });
  if (options.offset) params.set('offset', String(options.offset));
  if (options.sessionId) params.set('session_id', options.sessionId);
  return request<FanqieDramaFeedPage>(
    `/drama/feed?${params.toString()}`,
    signal,
  );
}

export function getDramaPage(
  kind: FanqieDramaKind,
  page: number,
  size: number,
  signal?: AbortSignal,
): Promise<FanqieDramaPage> {
  const params = new URLSearchParams({
    kind,
    page: String(page),
    size: String(size),
  });
  return request<FanqieDramaPage>(
    `/drama/page?${params.toString()}`,
    signal,
  );
}

export function getDramaPool(
  kind: FanqieDramaKind,
  pages = 24,
  signal?: AbortSignal,
): Promise<FanqieDramaPool> {
  const params = new URLSearchParams({ kind, pages: String(pages) });
  return request<FanqieDramaPool>(
    `/drama/pool?${params.toString()}`,
    signal,
  );
}

export function getDramaDetail(
  seriesId: string,
  signal?: AbortSignal,
): Promise<FanqieDramaDetail> {
  return request<FanqieDramaDetail>(
    `/drama/series/${encodeURIComponent(seriesId)}`,
    signal,
  );
}

export function getDramaRelated(
  seriesId: string,
  signal?: AbortSignal,
): Promise<{ items: import('./types').FanqieDramaCard[] }> {
  return request<{ items: import('./types').FanqieDramaCard[] }>(
    `/drama/series/${encodeURIComponent(seriesId)}/related`,
    signal,
  );
}

export function searchDramas(
  query: string,
  options: { offset?: number; count?: number } = {},
  signal?: AbortSignal,
): Promise<FanqieDramaSearchResult> {
  const params = new URLSearchParams({
    q: query,
    offset: String(options.offset ?? 0),
    count: String(options.count ?? 10),
  });
  return request<FanqieDramaSearchResult>(
    `/drama/search?${params.toString()}`,
    signal,
  );
}

export function getDramaCapabilities(
  signal?: AbortSignal,
): Promise<FanqieDramaCapabilities> {
  return request<FanqieDramaCapabilities>('/drama/capabilities', signal);
}

export function dramaStreamUrl(
  vid: string,
  quality = '720p',
  format: 'auto' | 'h264' | 'hevc' = 'auto',
): string {
  const params = new URLSearchParams({
    vid,
    quality,
    format,
  });
  return `/fanqie/drama/stream?${params.toString()}`;
}

/**
 * 后台预热：让服务端提前取流、下载、解密、转码。
 * 不等待结果，失败也不影响当前页面。
 */
export function warmDramaStream(
  vid: string,
  quality = '540p',
  format: 'auto' | 'h264' | 'hevc' = 'auto',
): void {
  if (!vid) return;
  const params = new URLSearchParams({
    vid,
    quality,
    format,
  });
  void fetch(`/fanqie/drama/warm?${params.toString()}`, {
    keepalive: true,
  }).catch(() => undefined);
}

export function getParagraphComments(
  bookId: string,
  chapterId: string,
  options: {
    paraIndex: number;
    version?: string;
    cursor?: string;
    count?: number;
  },
  signal?: AbortSignal,
): Promise<FanqieParagraphCommentPage> {
  const params = new URLSearchParams({
    para: String(options.paraIndex),
    count: String(options.count ?? 20),
  });
  if (options.version) params.set('version', options.version);
  if (options.cursor) params.set('cursor', options.cursor);
  return request<FanqieParagraphCommentPage>(
    `/books/${bookId}/chapters/${chapterId}/paragraph-comments?${params.toString()}`,
    signal,
  );
}
