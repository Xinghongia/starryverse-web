import { siteFetch } from '../../lib/site/api';
import type {
  LightNovelAuthorPage,
  LightNovelAwards,
  LightNovelCaptchaFlow,
  LightNovelChapter,
  LightNovelDetail,
  LightNovelDirectory,
  LightNovelDownloadPage,
  LightNovelHomeSection,
  LightNovelLinkInfo,
  LightNovelLoginResult,
  LightNovelPage,
  LightNovelReviewThread,
  LightNovelReviewThreadDetail,
  LightNovelSearchType,
  LightNovelShelfItem,
  LightNovelStatus,
} from './types';

function query(params: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === '') continue;
    search.set(key, String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : '';
}

export function getLightNovelStatus(signal?: AbortSignal) {
  return siteFetch<LightNovelStatus>('/wenku8/status', { signal });
}

export function getLightNovelHome(signal?: AbortSignal) {
  return siteFetch<{ sections: LightNovelHomeSection[] }>('/wenku8/home', {
    signal,
  });
}

export function getLightNovelList(
  params: {
    classId?: string;
    initial?: string;
    fullflag?: boolean;
    tag?: string;
    page?: number;
  },
  signal?: AbortSignal,
) {
  return siteFetch<LightNovelPage>(
    `/wenku8/list${query({
      class: params.classId,
      initial: params.initial,
      fullflag: params.fullflag ? '1' : '',
      tag: params.tag,
      page: params.page,
    })}`,
    { signal },
  );
}

export function getLightNovelRank(
  params: { sort: string; classId?: string; page?: number },
  signal?: AbortSignal,
) {
  return siteFetch<LightNovelPage>(
    `/wenku8/rank${query({
      sort: params.sort,
      class: params.classId,
      page: params.page,
    })}`,
    { signal },
  );
}

export function getLightNovelTags(signal?: AbortSignal) {
  return siteFetch<{ tags: string[] }>('/wenku8/tags', { signal });
}

export function searchLightNovel(
  params: {
    query: string;
    type: LightNovelSearchType;
    page?: number;
  },
  signal?: AbortSignal,
) {
  return siteFetch<LightNovelPage>(
    `/wenku8/search${query({
      q: params.query,
      type: params.type,
      page: params.page,
    })}`,
    { signal },
  );
}

export function getLightNovelAwards(year: number, signal?: AbortSignal) {
  return siteFetch<LightNovelAwards>(
    `/wenku8/awards${query({ year })}`,
    { signal },
  );
}

export function getLightNovelBook(aid: number, signal?: AbortSignal) {
  return siteFetch<LightNovelDetail>(`/wenku8/books/${aid}`, { signal });
}

export function getLightNovelDirectory(aid: number, signal?: AbortSignal) {
  return siteFetch<LightNovelDirectory>(`/wenku8/books/${aid}/directory`, {
    signal,
  });
}

export function getLightNovelChapter(
  aid: number,
  cid: number,
  signal?: AbortSignal,
) {
  return siteFetch<LightNovelChapter>(
    `/wenku8/books/${aid}/chapters/${cid}`,
    { signal },
  );
}

export function getLightNovelDownloadPage(
  aid: number,
  type: string,
  signal?: AbortSignal,
) {
  return siteFetch<LightNovelDownloadPage>(
    `/wenku8/books/${aid}/downloads/${type}`,
    { signal },
  );
}

export function getLightNovelAuthor(
  name: string,
  page = 1,
  signal?: AbortSignal,
) {
  return siteFetch<LightNovelAuthorPage>(
    `/wenku8/author${query({ name, page })}`,
    { signal },
  );
}

export function getLightNovelReviews(
  aid: number,
  page = 1,
  signal?: AbortSignal,
) {
  return siteFetch<{
    page: number;
    totalPages: number;
    threads: LightNovelReviewThread[];
  }>(`/wenku8/books/${aid}/reviews${query({ page })}`, { signal });
}

export function getLightNovelReviewThread(
  rid: number,
  page = 1,
  signal?: AbortSignal,
) {
  return siteFetch<LightNovelReviewThreadDetail>(
    `/wenku8/reviews/${rid}${query({ page })}`,
    { signal },
  );
}

export function startLightNovelCaptcha(kind: 'login' | 'register') {
  return siteFetch<LightNovelCaptchaFlow>(
    `/wenku8/${kind === 'login' ? 'link' : 'register'}/captcha`,
    { method: 'POST', body: {} },
  );
}

export function refreshLightNovelCaptcha(
  kind: 'login' | 'register',
  flowId: string,
) {
  return siteFetch<LightNovelCaptchaFlow>(
    `/wenku8/${kind === 'login' ? 'link' : 'register'}/captcha/refresh`,
    { method: 'POST', body: { flowId } },
  );
}

export function loginLightNovel(input: {
  flowId: string;
  username: string;
  password: string;
  checkcode: string;
  savePassword: boolean;
}) {
  return siteFetch<LightNovelLoginResult>('/wenku8/link', {
    method: 'POST',
    body: input,
  });
}

export function unlinkLightNovel() {
  return siteFetch<{ ok: boolean }>('/wenku8/unlink', {
    method: 'POST',
    body: {},
  });
}

export function registerLightNovel(input: {
  flowId: string;
  username: string;
  password: string;
  repassword: string;
  email: string;
  checkcode: string;
  sex?: string;
}) {
  return siteFetch<{ message: string }>('/wenku8/register', {
    method: 'POST',
    body: input,
  });
}

export function recoverLightNovel(input: { username: string; email: string }) {
  return siteFetch<{ message: string }>('/wenku8/recover', {
    method: 'POST',
    body: input,
  });
}

export function updateLightNovelSettings(input: { writeback: boolean }) {
  return siteFetch<{ ok: boolean; writeback: boolean }>(
    '/wenku8/settings',
    { method: 'PATCH', body: input },
  );
}

export function getLightNovelShelf() {
  return siteFetch<{ items: LightNovelShelfItem[] }>('/wenku8/shelf');
}

export function refreshLightNovelShelf() {
  return siteFetch<{ items: LightNovelShelfItem[] }>('/wenku8/shelf/refresh', {
    method: 'POST',
    body: {},
  });
}

export function importLightNovelShelf() {
  return siteFetch<{
    items: LightNovelShelfItem[];
    imported: number;
    skipped: number;
  }>('/wenku8/shelf/import', { method: 'POST', body: {} });
}

export function removeLightNovelOfficialShelfItem(aid: number) {
  return siteFetch<{ removed: boolean }>('/wenku8/shelf/official/remove', {
    method: 'POST',
    body: { aid },
  });
}

export function writebackLightNovel(input: {
  action: 'add' | 'remove' | 'bookmark';
  aid: number;
  cid?: number;
}) {
  return siteFetch<{ ok: boolean; upstream: 'ok' | 'failed' | 'skipped' }>(
    '/wenku8/shelf/writeback',
    { method: 'POST', body: input },
  );
}

export function getLightNovelLinkStatus() {
  return siteFetch<LightNovelLinkInfo>('/wenku8/link/status');
}
