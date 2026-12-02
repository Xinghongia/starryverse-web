import { siteFetch } from '../../lib/site/api';
import type { MangaSettings } from '../../lib/site/types';
import type {
  MangaAccountProfile,
  MangaAlbum,
  MangaCategory,
  MangaChapter,
  MangaDaily,
  MangaFavoriteItem,
  MangaHistoryItem,
  MangaHomeBlock,
  MangaListPage,
  MangaTagGroup,
  MangaWeek,
} from './types';

export function getMangaHome(signal?: AbortSignal): Promise<{ blocks: MangaHomeBlock[] }> {
  return siteFetch('/jm/home', { signal });
}

export function getMangaHomeList(
  id: string,
  page: number,
  signal?: AbortSignal,
): Promise<{ items: MangaHomeBlock['items']; total: number; hasMore: boolean }> {
  return siteFetch(`/jm/home/list?id=${encodeURIComponent(id)}&page=${page}`, { signal });
}

export function getMangaWeek(signal?: AbortSignal): Promise<MangaWeek> {
  return siteFetch('/jm/week', { signal });
}

export function getMangaWeekList(
  id: string,
  type: string,
  page: number,
  signal?: AbortSignal,
): Promise<MangaListPage> {
  return siteFetch(
    `/jm/week/list?id=${encodeURIComponent(id)}&type=${encodeURIComponent(type)}&page=${page}`,
    { signal },
  );
}

export function getMangaCategories(
  signal?: AbortSignal,
): Promise<{ categories: MangaCategory[]; tagGroups: MangaTagGroup[] }> {
  return siteFetch('/jm/categories', { signal });
}

export function getMangaCategoryList(
  c: string,
  o: string,
  page: number,
  signal?: AbortSignal,
  size = 30,
): Promise<MangaListPage> {
  return siteFetch(
    `/jm/categories/list?c=${encodeURIComponent(c)}&o=${encodeURIComponent(o)}&page=${page}&size=${size}`,
    { signal },
  );
}

export function searchManga(
  q: string,
  o: string,
  page: number,
  signal?: AbortSignal,
  size = 30,
): Promise<MangaListPage> {
  return siteFetch(
    `/jm/search?q=${encodeURIComponent(q)}&o=${encodeURIComponent(o)}&page=${page}&size=${size}`,
    { signal },
  );
}

export function getMangaAlbum(id: string, signal?: AbortSignal): Promise<{ album: MangaAlbum }> {
  return siteFetch(`/jm/album/${encodeURIComponent(id)}`, { signal });
}

export function getMangaChapter(
  id: string,
  signal?: AbortSignal,
): Promise<{ chapter: MangaChapter }> {
  return siteFetch(`/jm/chapter/${encodeURIComponent(id)}`, { signal });
}

export function getJmSettings(signal?: AbortSignal): Promise<{ manga: MangaSettings }> {
  return siteFetch('/jm/settings', { signal });
}

export function updateJmSettings(input: {
  enabled?: boolean;
  ageConfirmed?: boolean;
  writeback?: boolean;
  historySync?: boolean;
  imageShunt?: number;
  apiOrigin?: string;
}): Promise<{ ok: boolean; manga: MangaSettings }> {
  return siteFetch('/jm/settings', { method: 'POST', body: input });
}

export function getJmProfile(signal?: AbortSignal): Promise<MangaAccountProfile> {
  return siteFetch('/jm/profile', { signal });
}

export function getJmDaily(signal?: AbortSignal): Promise<{ daily: MangaDaily }> {
  return siteFetch('/jm/daily', { signal });
}

export function checkInJmDaily(
  dailyId: string,
): Promise<{ ok: boolean; message: string }> {
  return siteFetch('/jm/daily', { method: 'POST', body: { dailyId } });
}

export function bindJmAccount(
  username: string,
  password: string,
  saveCredentials = true,
): Promise<{ ok: boolean; manga: MangaSettings }> {
  return siteFetch('/jm/login', {
    method: 'POST',
    body: { username, password, saveCredentials },
  });
}

export function unbindJmAccount(): Promise<{ ok: boolean; manga: MangaSettings }> {
  return siteFetch('/jm/link', { method: 'DELETE' });
}

export interface JmRegisterCaptcha {
  flowId: string;
  captchaDataUrl: string;
  emailWhitelist: string[];
  expiresAt: number;
}

export function startJmRegistration(): Promise<JmRegisterCaptcha> {
  return siteFetch('/jm/web/register/start', { method: 'POST' });
}

export function refreshJmRegistrationCaptcha(
  flowId: string,
): Promise<JmRegisterCaptcha> {
  return siteFetch('/jm/web/register/captcha', {
    method: 'POST',
    body: { flowId },
  });
}

export function submitJmRegistration(input: {
  flowId: string;
  username: string;
  password: string;
  passwordConfirm: string;
  email: string;
  inviteCode: string;
  verification: string;
  gender: 'Male' | 'Female';
  age: boolean;
  terms: boolean;
}): Promise<{ ok: boolean; message: string }> {
  return siteFetch('/jm/web/register/submit', {
    method: 'POST',
    body: input,
  });
}

export function requestJmPasswordRecovery(
  email: string,
): Promise<{ ok: boolean; message: string }> {
  return siteFetch('/jm/web/lost/submit', {
    method: 'POST',
    body: { email },
  });
}

export function verifyJmEmailCode(
  username: string,
  numcode: string,
): Promise<{ ok: boolean; message: string }> {
  return siteFetch('/jm/web/confirm/verify', {
    method: 'POST',
    body: { username, numcode },
  });
}

export function resendJmConfirmationEmail(
  username: string,
  password: string,
): Promise<{ ok: boolean; message: string }> {
  return siteFetch('/jm/web/confirm/resend', {
    method: 'POST',
    body: { username, password },
  });
}

export function closeJmRegistrationFlow(
  flowId: string,
): Promise<{ ok: boolean }> {
  return siteFetch('/jm/web/flow/close', {
    method: 'POST',
    body: { flowId },
  });
}

export function importJmFavorites(): Promise<{
  items: MangaFavoriteItem[];
  folders: { id: string; name: string }[];
  imported: number;
  skipped: number;
}> {
  return siteFetch('/jm/import/favorites', { method: 'POST' });
}

export function importJmHistory(): Promise<{
  items: MangaHistoryItem[];
  imported: number;
  skipped: number;
}> {
  return siteFetch('/jm/import/history', { method: 'POST' });
}

export function getJmCloudFavorites(
  page: number,
  o = 'mr',
  signal?: AbortSignal,
): Promise<{
  items: MangaFavoriteItem[];
  folders: { id: string; name: string }[];
  page: number;
  hasMore: boolean;
}> {
  return siteFetch(
    `/jm/cloud/favorites?page=${page}&o=${encodeURIComponent(o)}`,
    { signal },
  );
}

export function getJmCloudHistory(
  page: number,
  signal?: AbortSignal,
): Promise<{
  items: MangaHistoryItem[];
  total: number;
  page: number;
  hasMore: boolean;
}> {
  return siteFetch(`/jm/cloud/history?page=${page}`, { signal });
}

export function deleteJmCloudFavorite(
  albumId: string,
): Promise<{ ok: boolean; officialRemoved: number; ourCloudDeleted: boolean; warning: string }> {
  return siteFetch(`/jm/cloud/favorites/${encodeURIComponent(albumId)}`, {
    method: 'DELETE',
  });
}

export function deleteJmCloudHistory(
  albumId: string,
): Promise<{ ok: boolean; officialRemoved: number; ourCloudDeleted: boolean; warning: string }> {
  return siteFetch(`/jm/cloud/history/${encodeURIComponent(albumId)}`, {
    method: 'DELETE',
  });
}

export function writebackJmFavorite(
  albumId: string,
  favorite: boolean,
): Promise<{ ok: boolean; changed: boolean }> {
  return siteFetch('/jm/favorite', {
    method: 'POST',
    body: { albumId, favorite },
  });
}
