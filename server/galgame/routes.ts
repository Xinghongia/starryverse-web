import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import { writeAudit } from '../audit.js';
import { consumeRateLimit } from '../auth/rate-limit.js';
import {
  assertCsrf,
  assertSameOrigin,
  getClientIp,
  getSession,
  getUserAgent,
  readBody,
  requireUser,
} from '../api/http.js';
import {
  readGalgameSettings,
  updateGalgameSettings,
} from '../db/repositories/galgame.js';
import {
  methodNotAllowed,
  sendApiError,
  sendJson,
} from '../http/respond.js';
import {
  GalgameError,
  downloadResource,
  getCharacter,
  getCharacterAppearances,
  getCompany,
  getCompanyWorks,
  getEngine,
  getEngineWorks,
  getResource,
  getSeries,
  getSeriesWorks,
  getStaff,
  getStaffCredits,
  getTag,
  getTagDescendants,
  getTagWorks,
  getWalkthrough,
  getWebsite,
  getWork,
  getWorkResources,
  listCharacters,
  listCompanies,
  listEngines,
  listLibraryWorks,
  listResources,
  listSeries,
  listStaff,
  listTags,
  listWebsiteCategories,
  listWalkthroughs,
  listWebsites,
  listWorkComments,
  listWorkRatings,
  listWorks,
  parseLibraryWorkQuery,
  parseResourceListQuery,
  parseWorkListQuery,
  parseWorkSearchQuery,
  rankings,
  releaseCalendar,
  searchWorks,
} from './client.js';
import { GALGAME_ENABLED } from './config.js';

const ID_PATTERN = /^[1-9][0-9]{0,18}$/;

function rateLimit(
  key: string,
  limit: number,
  windowMs: number,
  message: string,
): void {
  const result = consumeRateLimit(key, limit, windowMs);
  if (result.allowed) return;
  throw new GalgameError(
    `${message}（${result.retryAfter} 秒后重试）`,
    429,
    'rate_limited',
    result.retryAfter,
  );
}

function positiveInt(
  value: string | null,
  fallback: number,
  max: number,
): number {
  const parsed = Number.parseInt(value ?? '', 10);
  if (!Number.isFinite(parsed) || parsed < 1) return fallback;
  return Math.min(max, parsed);
}

function textParam(value: string | null, maxLength = 60): string | undefined {
  const raw = (value ?? '').trim().slice(0, maxLength);
  return raw || undefined;
}

function routeId(value: string): string | null {
  return ID_PATTERN.test(value) ? value : null;
}

/** 登录用户在个人中心开启 18+ 后才请求 NSFW；游客始终只看 SFW。 */
function includeNsfwFor(req: IncomingMessage, db: DatabaseSync): boolean {
  const session = getSession(req, db);
  if (!session) return false;
  return readGalgameSettings(db, session.user.id).enabled;
}

function requireNsfwAllowed(includeNsfw: boolean, isNsfw: unknown): void {
  if (!includeNsfw && isNsfw === true) {
    throw new GalgameError(
      '该内容需要先在个人中心开启 18+',
      403,
      'galgame_nsfw_required',
    );
  }
}

async function handleGet(
  res: ServerResponse,
  url: URL,
  route: string,
  ip: string,
  includeNsfw: boolean,
): Promise<boolean> {
  if (route === '/works') {
    rateLimit(`galgame:works:${ip}`, 120, 60_000, '翻页太频繁');
    sendJson(
      res,
      200,
      await listWorks(parseWorkListQuery(url.searchParams, includeNsfw)),
    );
    return true;
  }

  if (route === '/library') {
    rateLimit(`galgame:library:${ip}`, 120, 60_000, '翻页太频繁');
    sendJson(
      res,
      200,
      await listLibraryWorks(
        parseLibraryWorkQuery(url.searchParams, includeNsfw),
      ),
    );
    return true;
  }

  const workMatch = /^\/works\/([^/]+)$/.exec(route);
  if (workMatch) {
    const id = routeId(workMatch[1]);
    if (!id) {
      sendApiError(res, 404, 'galgame_not_found', '没有找到这个条目');
      return true;
    }
    rateLimit(`galgame:work:${ip}`, 120, 60_000, '打开太频繁');
    const work = await getWork(id, includeNsfw);
    requireNsfwAllowed(
      includeNsfw,
      (work as { is_nsfw?: boolean }).is_nsfw,
    );
    sendJson(res, 200, work);
    return true;
  }

  const workResourcesMatch = /^\/works\/([^/]+)\/resources$/.exec(route);
  if (workResourcesMatch) {
    const id = routeId(workResourcesMatch[1]);
    if (!id) {
      sendApiError(res, 404, 'galgame_not_found', '没有找到这个条目');
      return true;
    }
    rateLimit(`galgame:work-resources:${ip}`, 120, 60_000, '翻页太频繁');
    const work = await getWork(id, includeNsfw);
    requireNsfwAllowed(
      includeNsfw,
      (work as { is_nsfw?: boolean }).is_nsfw,
    );
    const state = url.searchParams.get('state') === 'expired' ? 'expired' : undefined;
    sendJson(
      res,
      200,
      await getWorkResources(
        id,
        positiveInt(url.searchParams.get('page'), 1, 10_000),
        positiveInt(url.searchParams.get('limit'), 50, 100),
        state,
      ),
    );
    return true;
  }

  const workCommentsMatch = /^\/works\/([^/]+)\/comments$/.exec(route);
  if (workCommentsMatch) {
    const id = routeId(workCommentsMatch[1]);
    if (!id) {
      sendApiError(res, 404, 'galgame_not_found', '没有找到这个条目');
      return true;
    }
    rateLimit(`galgame:comments:${ip}`, 120, 60_000, '翻页太频繁');
    const work = await getWork(id, includeNsfw);
    requireNsfwAllowed(
      includeNsfw,
      (work as { is_nsfw?: boolean }).is_nsfw,
    );
    sendJson(
      res,
      200,
      await listWorkComments(
        id,
        textParam(url.searchParams.get('cursor'), 200),
        positiveInt(url.searchParams.get('limit'), 20, 100),
      ),
    );
    return true;
  }

  const workRatingsMatch = /^\/works\/([^/]+)\/ratings$/.exec(route);
  if (workRatingsMatch) {
    const id = routeId(workRatingsMatch[1]);
    if (!id) {
      sendApiError(res, 404, 'galgame_not_found', '没有找到这个条目');
      return true;
    }
    rateLimit(`galgame:ratings:${ip}`, 120, 60_000, '翻页太频繁');
    sendJson(
      res,
      200,
      await listWorkRatings(
        id,
        positiveInt(url.searchParams.get('page'), 1, 10_000),
        positiveInt(url.searchParams.get('limit'), 10, 50),
        includeNsfw,
      ),
    );
    return true;
  }

  if (route === '/resources') {
    rateLimit(`galgame:resources:${ip}`, 120, 60_000, '翻页太频繁');
    sendJson(
      res,
      200,
      await listResources(
        parseResourceListQuery(url.searchParams, includeNsfw),
      ),
    );
    return true;
  }

  const resourceMatch = /^\/resources\/([^/]+)$/.exec(route);
  if (resourceMatch) {
    const id = routeId(resourceMatch[1]);
    if (!id) {
      sendApiError(res, 404, 'galgame_not_found', '没有找到这个资源');
      return true;
    }
    rateLimit(`galgame:resource:${ip}`, 120, 60_000, '打开太频繁');
    const resource = await getResource(id);
    requireNsfwAllowed(
      includeNsfw,
      (resource as { work?: { is_nsfw?: boolean } }).work?.is_nsfw,
    );
    sendJson(res, 200, resource);
    return true;
  }

  if (route === '/tags') {
    rateLimit(`galgame:tags:${ip}`, 60, 60_000, '刷新太频繁');
    sendJson(
      res,
      200,
      await listTags(
        positiveInt(url.searchParams.get('page'), 1, 10_000),
        positiveInt(url.searchParams.get('limit'), 50, 100),
        textParam(url.searchParams.get('q')),
        includeNsfw,
      ),
    );
    return true;
  }

  if (route === '/companies') {
    rateLimit(`galgame:companies:${ip}`, 60, 60_000, '刷新太频繁');
    sendJson(
      res,
      200,
      await listCompanies(
        positiveInt(url.searchParams.get('page'), 1, 10_000),
        positiveInt(url.searchParams.get('limit'), 24, 100),
        textParam(url.searchParams.get('q')),
        textParam(url.searchParams.get('company_kind'), 20),
      ),
    );
    return true;
  }

  const companyMatch = /^\/companies\/([^/]+)$/.exec(route);
  if (companyMatch) {
    const id = routeId(companyMatch[1]);
    if (!id) {
      sendApiError(res, 404, 'galgame_not_found', '没有找到这个会社');
      return true;
    }
    rateLimit(`galgame:company:${ip}`, 120, 60_000, '打开太频繁');
    sendJson(res, 200, await getCompany(id));
    return true;
  }

  const companyWorksMatch = /^\/companies\/([^/]+)\/works$/.exec(route);
  if (companyWorksMatch) {
    const id = routeId(companyWorksMatch[1]);
    if (!id) {
      sendApiError(res, 404, 'galgame_not_found', '没有找到这个会社');
      return true;
    }
    rateLimit(`galgame:company-works:${ip}`, 120, 60_000, '翻页太频繁');
    sendJson(
      res,
      200,
      await getCompanyWorks(
        id,
        positiveInt(url.searchParams.get('page'), 1, 10_000),
        positiveInt(url.searchParams.get('limit'), 24, 100),
        includeNsfw,
      ),
    );
    return true;
  }

  const tagMatch = /^\/tags\/([^/]+)$/.exec(route);
  if (tagMatch) {
    const id = routeId(tagMatch[1]);
    if (!id) {
      sendApiError(res, 404, 'galgame_not_found', '没有找到这个标签');
      return true;
    }
    rateLimit(`galgame:tag:${ip}`, 120, 60_000, '打开太频繁');
    sendJson(res, 200, await getTag(id, includeNsfw));
    return true;
  }

  const tagDescendantsMatch = /^\/tags\/([^/]+)\/descendants$/.exec(route);
  if (tagDescendantsMatch) {
    const id = routeId(tagDescendantsMatch[1]);
    if (!id) {
      sendApiError(res, 404, 'galgame_not_found', '没有找到这个标签');
      return true;
    }
    rateLimit(`galgame:tag-descendants:${ip}`, 120, 60_000, '刷新太频繁');
    sendJson(res, 200, await getTagDescendants(id, includeNsfw));
    return true;
  }

  const tagWorksMatch = /^\/tags\/([^/]+)\/works$/.exec(route);
  if (tagWorksMatch) {
    const id = routeId(tagWorksMatch[1]);
    if (!id) {
      sendApiError(res, 404, 'galgame_not_found', '没有找到这个标签');
      return true;
    }
    rateLimit(`galgame:tag-works:${ip}`, 120, 60_000, '翻页太频繁');
    sendJson(
      res,
      200,
      await getTagWorks(
        id,
        positiveInt(url.searchParams.get('page'), 1, 10_000),
        positiveInt(url.searchParams.get('limit'), 24, 100),
        includeNsfw,
      ),
    );
    return true;
  }

  if (route === '/series') {
    rateLimit(`galgame:series:${ip}`, 120, 60_000, '翻页太频繁');
    sendJson(
      res,
      200,
      await listSeries(
        positiveInt(url.searchParams.get('page'), 1, 10_000),
        positiveInt(url.searchParams.get('limit'), 24, 100),
        includeNsfw,
      ),
    );
    return true;
  }

  const seriesMatch = /^\/series\/([^/]+)$/.exec(route);
  if (seriesMatch) {
    const id = routeId(seriesMatch[1]);
    if (!id) {
      sendApiError(res, 404, 'galgame_not_found', '没有找到这个系列');
      return true;
    }
    rateLimit(`galgame:series-detail:${ip}`, 120, 60_000, '打开太频繁');
    sendJson(res, 200, await getSeries(id, includeNsfw));
    return true;
  }

  const seriesWorksMatch = /^\/series\/([^/]+)\/works$/.exec(route);
  if (seriesWorksMatch) {
    const id = routeId(seriesWorksMatch[1]);
    if (!id) {
      sendApiError(res, 404, 'galgame_not_found', '没有找到这个系列');
      return true;
    }
    rateLimit(`galgame:series-works:${ip}`, 120, 60_000, '翻页太频繁');
    sendJson(
      res,
      200,
      await getSeriesWorks(
        id,
        positiveInt(url.searchParams.get('page'), 1, 10_000),
        positiveInt(url.searchParams.get('limit'), 24, 100),
        includeNsfw,
      ),
    );
    return true;
  }

  if (route === '/characters') {
    rateLimit(`galgame:characters:${ip}`, 120, 60_000, '翻页太频繁');
    sendJson(
      res,
      200,
      await listCharacters(
        positiveInt(url.searchParams.get('page'), 1, 10_000),
        positiveInt(url.searchParams.get('limit'), 24, 100),
        includeNsfw,
      ),
    );
    return true;
  }

  const characterMatch = /^\/characters\/([^/]+)$/.exec(route);
  if (characterMatch) {
    const id = routeId(characterMatch[1]);
    if (!id) {
      sendApiError(res, 404, 'galgame_not_found', '没有找到这个角色');
      return true;
    }
    rateLimit(`galgame:character:${ip}`, 120, 60_000, '打开太频繁');
    sendJson(res, 200, await getCharacter(id, includeNsfw));
    return true;
  }

  const appearancesMatch = /^\/characters\/([^/]+)\/appearances$/.exec(route);
  if (appearancesMatch) {
    const id = routeId(appearancesMatch[1]);
    if (!id) {
      sendApiError(res, 404, 'galgame_not_found', '没有找到这个角色');
      return true;
    }
    rateLimit(`galgame:appearances:${ip}`, 120, 60_000, '翻页太频繁');
    sendJson(
      res,
      200,
      await getCharacterAppearances(
        id,
        textParam(url.searchParams.get('cursor'), 200),
        positiveInt(url.searchParams.get('limit'), 20, 50),
        includeNsfw,
      ),
    );
    return true;
  }

  if (route === '/engines') {
    rateLimit(`galgame:engines:${ip}`, 60, 60_000, '刷新太频繁');
    sendJson(
      res,
      200,
      await listEngines(
        positiveInt(url.searchParams.get('page'), 1, 10_000),
        positiveInt(url.searchParams.get('limit'), 24, 100),
      ),
    );
    return true;
  }

  const engineMatch = /^\/engines\/([^/]+)$/.exec(route);
  if (engineMatch) {
    const id = routeId(engineMatch[1]);
    if (!id) {
      sendApiError(res, 404, 'galgame_not_found', '没有找到这个引擎');
      return true;
    }
    rateLimit(`galgame:engine:${ip}`, 120, 60_000, '打开太频繁');
    sendJson(res, 200, await getEngine(id));
    return true;
  }

  const engineWorksMatch = /^\/engines\/([^/]+)\/works$/.exec(route);
  if (engineWorksMatch) {
    const id = routeId(engineWorksMatch[1]);
    if (!id) {
      sendApiError(res, 404, 'galgame_not_found', '没有找到这个引擎');
      return true;
    }
    rateLimit(`galgame:engine-works:${ip}`, 120, 60_000, '翻页太频繁');
    sendJson(
      res,
      200,
      await getEngineWorks(
        id,
        positiveInt(url.searchParams.get('page'), 1, 10_000),
        positiveInt(url.searchParams.get('limit'), 24, 100),
        includeNsfw,
      ),
    );
    return true;
  }

  if (route === '/staff') {
    const q = textParam(url.searchParams.get('q'), 60);
    if (!q) {
      sendApiError(res, 400, 'galgame_invalid_request', '请输入 Staff 名字');
      return true;
    }
    rateLimit(`galgame:staff:${ip}`, 60, 60_000, '搜索太频繁');
    sendJson(
      res,
      200,
      await listStaff(
        q,
        positiveInt(url.searchParams.get('page'), 1, 100),
        positiveInt(url.searchParams.get('limit'), 20, 100),
      ),
    );
    return true;
  }

  const staffMatch = /^\/staff\/([^/]+)$/.exec(route);
  if (staffMatch) {
    const id = routeId(staffMatch[1]);
    if (!id) {
      sendApiError(res, 404, 'galgame_not_found', '没有找到这位 Staff');
      return true;
    }
    rateLimit(`galgame:staff-detail:${ip}`, 120, 60_000, '打开太频繁');
    sendJson(res, 200, await getStaff(id));
    return true;
  }

  const staffCreditsMatch = /^\/staff\/([^/]+)\/credits$/.exec(route);
  if (staffCreditsMatch) {
    const id = routeId(staffCreditsMatch[1]);
    if (!id) {
      sendApiError(res, 404, 'galgame_not_found', '没有找到这位 Staff');
      return true;
    }
    rateLimit(`galgame:staff-credits:${ip}`, 120, 60_000, '翻页太频繁');
    sendJson(
      res,
      200,
      await getStaffCredits(
        id,
        textParam(url.searchParams.get('cursor'), 200),
        positiveInt(url.searchParams.get('limit'), 20, 50),
        includeNsfw,
      ),
    );
    return true;
  }

  if (route === '/search') {
    const query = parseWorkSearchQuery(url.searchParams, includeNsfw);
    if (!query) {
      sendApiError(res, 400, 'galgame_invalid_request', '请输入搜索关键词');
      return true;
    }
    rateLimit(`galgame:search:${ip}`, 60, 60_000, '搜索太频繁');
    sendJson(res, 200, await searchWorks(query));
    return true;
  }

  if (route === '/calendar') {
    rateLimit(`galgame:calendar:${ip}`, 60, 60_000, '刷新太频繁');
    const month = (url.searchParams.get('month') ?? '').trim();
    sendJson(
      res,
      200,
      await releaseCalendar(
        /^[0-9]{4}-(0[1-9]|1[0-2])$/.test(month) ? month : undefined,
        includeNsfw,
      ),
    );
    return true;
  }

  const rankingMatch = /^\/rankings\/(works|rated-works)$/.exec(route);
  if (rankingMatch) {
    rateLimit(`galgame:rankings:${ip}`, 60, 60_000, '刷新太频繁');
    sendJson(
      res,
      200,
      await rankings(
        rankingMatch[1] as 'works' | 'rated-works',
        positiveInt(url.searchParams.get('limit'), 20, 50),
        includeNsfw,
      ),
    );
    return true;
  }

  if (route === '/walkthroughs') {
    rateLimit(`galgame:walkthroughs:${ip}`, 60, 60_000, '翻页太频繁');
    sendJson(
      res,
      200,
      await listWalkthroughs(
        textParam(url.searchParams.get('cursor'), 200),
        positiveInt(url.searchParams.get('limit'), 20, 50),
        includeNsfw,
      ),
    );
    return true;
  }

  const walkthroughMatch = /^\/walkthroughs\/([^/]+)$/.exec(route);
  if (walkthroughMatch) {
    const id = routeId(walkthroughMatch[1]);
    if (!id) {
      sendApiError(res, 404, 'galgame_not_found', '没有找到这篇攻略');
      return true;
    }
    rateLimit(`galgame:walkthrough:${ip}`, 120, 60_000, '打开太频繁');
    const walkthrough = await getWalkthrough(id);
    requireNsfwAllowed(
      includeNsfw,
      (walkthrough as { is_nsfw?: boolean }).is_nsfw,
    );
    sendJson(res, 200, walkthrough);
    return true;
  }

  if (route === '/website-categories') {
    rateLimit(`galgame:website-categories:${ip}`, 60, 60_000, '刷新太频繁');
    sendJson(res, 200, await listWebsiteCategories());
    return true;
  }

  const websiteMatch = /^\/websites\/([^/]+)$/.exec(route);
  if (websiteMatch) {
    const host = (websiteMatch[1] ?? '').trim().slice(0, 253);
    if (!host || host.includes('..')) {
      sendApiError(res, 404, 'galgame_not_found', '没有找到这个网站');
      return true;
    }
    rateLimit(`galgame:website:${ip}`, 120, 60_000, '打开太频繁');
    const website = await getWebsite(host);
    requireNsfwAllowed(
      includeNsfw,
      (website as { is_nsfw?: boolean }).is_nsfw,
    );
    sendJson(res, 200, website);
    return true;
  }

  if (route === '/websites') {
    rateLimit(`galgame:websites:${ip}`, 60, 60_000, '翻页太频繁');
    sendJson(
      res,
      200,
      await listWebsites(
        textParam(url.searchParams.get('cursor'), 200),
        positiveInt(url.searchParams.get('limit'), 50, 100),
        textParam(url.searchParams.get('category'), 40),
        textParam(url.searchParams.get('tag'), 40),
        includeNsfw,
      ),
    );
    return true;
  }

  return false;
}

async function updateSettings(
  req: IncomingMessage,
  res: ServerResponse,
  db: DatabaseSync,
): Promise<void> {
  assertSameOrigin(req);
  const session = requireUser(req, db);
  assertCsrf(req, session.session);
  rateLimit(
    `galgame:settings:${session.user.id}`,
    20,
    60 * 1000,
    '设置操作太频繁',
  );
  const body = await readBody(req, 8 * 1024);
  const changes: { enabled?: boolean; ageConfirmedAt?: number } = {};
  if (body.enabled !== undefined) {
    if (typeof body.enabled !== 'boolean') {
      throw new GalgameError('开关参数不正确', 400, 'invalid_enabled');
    }
    changes.enabled = body.enabled;
  }
  if (changes.enabled === undefined) {
    throw new GalgameError('没有需要修改的设置', 400, 'no_changes');
  }
  if (changes.enabled) {
    if (body.ageConfirmed !== true) {
      throw new GalgameError('请先确认已满 18 岁', 400, 'age_required');
    }
    changes.ageConfirmedAt = Date.now();
  }
  updateGalgameSettings(db, session.user.id, changes);
  writeAudit(db, {
    actorUserId: session.user.id,
    actorUsername: session.user.username,
    action: 'galgame.settings',
    targetType: 'user',
    targetId: session.user.id,
    ip: getClientIp(req),
    userAgent: getUserAgent(req),
    metadata: { enabled: changes.enabled },
  });
  sendJson(res, 200, {
    ok: true,
    galgame: readGalgameSettings(db, session.user.id),
  });
}

export async function handleGalgame(
  req: IncomingMessage,
  res: ServerResponse,
  db: DatabaseSync,
): Promise<void> {
  if (!GALGAME_ENABLED) {
    sendApiError(res, 404, 'not_found', 'Galgame 频道未启用');
    return;
  }

  const url = new URL(req.url ?? '/', 'http://localhost');
  const route = url.pathname.replace(/^\/api\/galgame/, '');
  const method = (req.method ?? 'GET').toUpperCase();
  const ip = getClientIp(req);
  const includeNsfw = includeNsfwFor(req, db);

  try {
    if (route === '/settings') {
      if (method !== 'POST') {
        methodNotAllowed(res, 'POST');
        return;
      }
      await updateSettings(req, res, db);
      return;
    }

    const downloadMatch = /^\/resources\/([^/]+)\/download$/.exec(route);
    if (downloadMatch) {
      if (method !== 'POST') {
        methodNotAllowed(res, 'POST');
        return;
      }
      const id = routeId(downloadMatch[1]);
      if (!id) {
        sendApiError(res, 404, 'galgame_not_found', '没有找到这个资源');
        return;
      }
      rateLimit(`galgame:download:${ip}`, 10, 60_000, '获取下载太频繁');
      const resource = await getResource(id);
      requireNsfwAllowed(
        includeNsfw,
        (resource as { work?: { is_nsfw?: boolean } }).work?.is_nsfw,
      );
      sendJson(res, 200, await downloadResource(id));
      return;
    }

    if (method !== 'GET' && method !== 'HEAD') {
      methodNotAllowed(res, 'GET, HEAD, POST');
      return;
    }

    const handled = await handleGet(res, url, route, ip, includeNsfw);
    if (!handled) {
      sendApiError(res, 404, 'not_found', '接口不存在');
    }
  } catch (error) {
    if (error instanceof GalgameError) {
      if (error.retryAfter !== undefined) {
        res.setHeader('retry-after', String(error.retryAfter));
      }
      sendApiError(res, error.status, error.code, error.message);
      return;
    }
    throw error;
  }
}
