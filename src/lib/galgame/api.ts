import { siteFetch } from '../site/api';
import type {
  GalgameAppearancePage,
  GalgameCalendarMonth,
  GalgameCharacter,
  GalgameCharacterList,
  GalgameCompany,
  GalgameCompanyList,
  GalgameCompanyWorkList,
  GalgameCreditPage,
  GalgameEngine,
  GalgameEngineList,
  GalgameListPage,
  GalgameRankingList,
  GalgameRatingPage,
  GalgameResource,
  GalgameResourceDownload,
  GalgameResourceList,
  GalgameSeries,
  GalgameSeriesList,
  GalgameStaff,
  GalgameStaffList,
  GalgameTag,
  GalgameTagList,
  GalgameWallCommentPage,
  GalgameWalkthrough,
  GalgameWalkthroughPage,
  GalgameWebsite,
  GalgameWebsiteCategoryList,
  GalgameWebsitePage,
  GalgameWork,
} from './types';

function query(
  params: Record<string, string | number | boolean | undefined>,
): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === '') continue;
    search.set(key, String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : '';
}

export function getWorks(
  params: Record<string, string | number | undefined>,
): Promise<GalgameListPage> {
  return siteFetch(`/galgame/works${query(params)}`);
}

export function getLibraryWorks(params: {
  page?: number;
  limit?: number;
  sort?: string;
  q?: string;
  releasedFrom?: string;
  releasedTo?: string;
}): Promise<GalgameListPage> {
  return siteFetch(
    `/galgame/library${query({
      page: params.page,
      limit: params.limit,
      sort: params.sort,
      q: params.q,
      released_from: params.releasedFrom,
      released_to: params.releasedTo,
    })}`,
  );
}

export function getWork(id: string | number): Promise<GalgameWork> {
  return siteFetch(`/galgame/works/${id}`);
}

export function getCalendar(month?: string): Promise<GalgameCalendarMonth> {
  return siteFetch(`/galgame/calendar${query({ month })}`);
}

export function getRankings(
  kind: 'works' | 'rated-works',
  limit = 20,
): Promise<GalgameRankingList> {
  return siteFetch(`/galgame/rankings/${kind}${query({ limit })}`);
}

export function searchWorks(params: {
  q: string;
  page?: number;
  limit?: number;
  sort?: string;
}): Promise<GalgameListPage> {
  return siteFetch(`/galgame/search${query(params)}`);
}

export function getWorkResources(
  workId: string,
): Promise<GalgameResourceList> {
  return siteFetch(`/galgame/works/${workId}/resources${query({ limit: 100 })}`);
}

export function getWorkComments(
  workId: string,
  cursor?: string,
): Promise<GalgameWallCommentPage> {
  return siteFetch(
    `/galgame/works/${workId}/comments${query({ cursor, limit: 20 })}`,
  );
}

export function getWorkRatings(
  workId: string,
  page = 1,
): Promise<GalgameRatingPage> {
  return siteFetch(
    `/galgame/works/${workId}/ratings${query({ page, limit: 10 })}`,
  );
}

export function downloadResource(
  resourceId: string,
): Promise<GalgameResourceDownload> {
  return siteFetch(`/galgame/resources/${resourceId}/download`, {
    method: 'POST',
  });
}

export function getCompanies(
  page = 1,
  limit = 24,
): Promise<GalgameCompanyList> {
  return siteFetch(`/galgame/companies${query({ page, limit })}`);
}

export function getCompany(id: string): Promise<GalgameCompany> {
  return siteFetch(`/galgame/companies/${id}`);
}

export function getCompanyWorks(
  id: string,
  page = 1,
  limit = 24,
): Promise<GalgameCompanyWorkList> {
  return siteFetch(
    `/galgame/companies/${id}/works${query({ page, limit })}`,
  );
}

export function getTags(page = 1, limit = 24): Promise<GalgameTagList> {
  return siteFetch(`/galgame/tags${query({ page, limit })}`);
}

export function getTag(id: string): Promise<GalgameTag> {
  return siteFetch(`/galgame/tags/${id}`);
}

export function getTagDescendants(id: string): Promise<{
  items?: GalgameTag[];
}> {
  return siteFetch(`/galgame/tags/${id}/descendants`);
}

export function getTagWorks(
  id: string,
  page = 1,
  limit = 24,
): Promise<GalgameListPage> {
  return siteFetch(`/galgame/tags/${id}/works${query({ page, limit })}`);
}

export function getSeriesList(
  page = 1,
  limit = 24,
): Promise<GalgameSeriesList> {
  return siteFetch(`/galgame/series${query({ page, limit })}`);
}

export function getSeriesDetail(id: string): Promise<GalgameSeries> {
  return siteFetch(`/galgame/series/${id}`);
}

export function getSeriesWorks(
  id: string,
  page = 1,
  limit = 24,
): Promise<GalgameListPage> {
  return siteFetch(`/galgame/series/${id}/works${query({ page, limit })}`);
}

export function getCharacters(
  page = 1,
  limit = 24,
): Promise<GalgameCharacterList> {
  return siteFetch(`/galgame/characters${query({ page, limit })}`);
}

export function getCharacter(id: string): Promise<GalgameCharacter> {
  return siteFetch(`/galgame/characters/${id}`);
}

export function getCharacterAppearances(
  id: string,
  cursor?: string,
): Promise<GalgameAppearancePage> {
  return siteFetch(
    `/galgame/characters/${id}/appearances${query({ cursor, limit: 20 })}`,
  );
}

export function getEngines(
  page = 1,
  limit = 24,
): Promise<GalgameEngineList> {
  return siteFetch(`/galgame/engines${query({ page, limit })}`);
}

export function getEngine(id: string): Promise<GalgameEngine> {
  return siteFetch(`/galgame/engines/${id}`);
}

export function getEngineWorks(
  id: string,
  page = 1,
  limit = 24,
): Promise<GalgameListPage> {
  return siteFetch(`/galgame/engines/${id}/works${query({ page, limit })}`);
}

export function getStaffList(
  q: string,
  page = 1,
  limit = 20,
): Promise<GalgameStaffList> {
  return siteFetch(`/galgame/staff${query({ q, page, limit })}`);
}

export function getStaff(id: string): Promise<GalgameStaff> {
  return siteFetch(`/galgame/staff/${id}`);
}

export function getStaffCredits(
  id: string,
  cursor?: string,
): Promise<GalgameCreditPage> {
  return siteFetch(
    `/galgame/staff/${id}/credits${query({ cursor, limit: 20 })}`,
  );
}

export function getResources(params: {
  page?: number;
  limit?: number;
  sort?: string;
  state?: string;
}): Promise<GalgameResourceList> {
  return siteFetch(`/galgame/resources${query(params)}`);
}

export function getResourceDetail(id: string): Promise<GalgameResource> {
  return siteFetch(`/galgame/resources/${id}`);
}

export function getWalkthroughs(
  cursor?: string,
  limit = 20,
): Promise<GalgameWalkthroughPage> {
  return siteFetch(`/galgame/walkthroughs${query({ cursor, limit })}`);
}

export function getWalkthrough(id: string): Promise<GalgameWalkthrough> {
  return siteFetch(`/galgame/walkthroughs/${id}`);
}

export function getWebsites(
  cursor?: string,
  categoryId?: string,
  limit = 50,
): Promise<GalgameWebsitePage> {
  return siteFetch(
    `/galgame/websites${query({
      cursor,
      category: categoryId,
      limit,
    })}`,
  );
}

export function getWebsite(host: string): Promise<GalgameWebsite> {
  return siteFetch(`/galgame/websites/${encodeURIComponent(host)}`);
}

export function getWebsiteCategories(): Promise<GalgameWebsiteCategoryList> {
  return siteFetch('/galgame/website-categories');
}

export function updateGalgameSettings(input: {
  enabled: boolean;
  ageConfirmed?: boolean;
}): Promise<{
  ok: boolean;
  galgame: { enabled: boolean; ageConfirmedAt: number | null };
}> {
  return siteFetch('/galgame/settings', {
    method: 'POST',
    body: input,
  });
}
