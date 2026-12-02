import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import iconv from 'iconv-lite';
import { consumeRateLimit } from '../auth/rate-limit.js';
import { writeAudit } from '../audit.js';
import {
  assertCsrf,
  assertSameOrigin,
  getClientIp,
  getSession,
  getUserAgent,
  readBody,
  requireUser,
  ApiError,
} from '../api/http.js';
import { sendApiError, sendJson } from '../http/respond.js';
import { getWenku8Link } from '../db/repositories/wenku8.js';
import {
  importWenku8ShelfToProject,
  linkWenku8Account,
  listWenku8Shelf,
  refreshWenku8Captcha,
  refreshWenku8Shelf,
  removeWenku8OfficialShelfItem,
  setWenku8Writeback,
  startWenku8CaptchaFlow,
  submitWenku8Login,
  submitWenku8Recover,
  submitWenku8Register,
  unlinkWenku8Account,
  verifyWenku8ShelfAccess,
  wenku8LinkInfo,
  writebackWenku8Shelf,
} from './account.js';
import {
  WENKU8_ENABLED,
  WENKU8_TTL,
} from './config.js';
import { Wenku8Error, wenku8Html } from './client.js';
import {
  parseAwardPage,
  parseBookCards,
  parseBookDetail,
  parseChapter,
  parseDirectory,
  parseDownloadPage,
  parsePagination,
  parseReviewThread,
  parseReviewThreads,
  parseTags,
  type Wenku8Awards,
  type Wenku8BookCard,
  type Wenku8BookDetail,
  type Wenku8Chapter,
  type Wenku8Directory,
  type Wenku8ReviewPost,
} from './html.js';
import { cached } from './cache.js';
import { searchWenku8, type Wenku8SearchType } from './search.js';
import {
  handleWenku8Image,
  wenku8ImageProxyUrl,
} from './image.js';
import {
  markWenku8ServiceNeedsRelogin,
  requireWenku8ServiceSession,
  wenku8ServiceStatus,
} from './service-account.js';

const RANK_SORTS = new Set([
  'allvisit',
  'allvote',
  'monthvisit',
  'monthvote',
  'weekvisit',
  'weekvote',
  'dayvisit',
  'dayvote',
  'postdate',
  'lastupdate',
  'goodnum',
  'size',
  'anime',
]);

const HOME_SECTIONS = [
  { id: 'postdate', title: '新书风云榜', sort: 'postdate' },
  { id: 'weekvote', title: '本周推荐榜', sort: 'weekvote' },
  { id: 'lastupdate', title: '最近更新', sort: 'lastupdate' },
  { id: 'dayvisit', title: '今日热榜', sort: 'dayvisit' },
  { id: 'monthvisit', title: '本月热点', sort: 'monthvisit' },
  { id: 'anime', title: '动画化作品', sort: 'anime' },
] as const;

function rateLimit(key: string, limit: number, windowMs: number): void {
  const result = consumeRateLimit(key, limit, windowMs);
  if (result.allowed) return;
  throw new ApiError(
    429,
    'too_many_requests',
    `访问太频繁，请 ${result.retryAfter} 秒后再试`,
    result.retryAfter,
  );
}

function pageParam(value: string | null): number {
  const parsed = Number.parseInt(value ?? '1', 10);
  if (!Number.isInteger(parsed) || parsed < 1) return 1;
  return Math.min(parsed, 10_000);
}

function classParam(value: string | null): string {
  const parsed = Number.parseInt(value ?? '', 10);
  return Number.isInteger(parsed) && parsed >= 1 && parsed <= 14
    ? String(parsed)
    : '';
}

function initialParam(value: string | null): string {
  const letter = (value ?? '').trim().toUpperCase();
  return /^[A-Z]$/.test(letter) ? letter : '';
}

function safeTagLabel(value: string | null): string | null {
  const label = (value ?? '').trim();
  if (!label || label.length > 20) return null;
  for (const char of label) {
    const code = char.codePointAt(0) ?? 0;
    if (code < 32 || code === 127) return null;
  }
  return label;
}

function safeSearchKeyword(value: string | null): string {
  const text = (value ?? '').trim();
  if (!text || text.length > 50) return '';
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0;
    if (code < 32 || code === 127) return '';
  }
  return text;
}

const AWARD_MIN_YEAR = 2005;

function awardYears(latest: number): number[] {
  const years: number[] = [];
  for (let year = latest; year >= AWARD_MIN_YEAR; year -= 1) {
    years.push(year);
  }
  return years;
}

async function fetchAwards(year: number): Promise<Wenku8Awards> {
  return cached(`awards:${year}`, 24 * 60 * 60 * 1000, async () => {
    const html = await anonymousHtml(`/zt/sugoi/${year}.php`);
    const awards = parseAwardPage(html, year);
    if (!awards.divisions.length) {
      throw new Wenku8Error('parse_failed', '文库8 大赏页面解析失败');
    }
    return awards;
  });
}

function gbkPercent(value: string): string {
  return [...iconv.encode(value, 'gbk')]
    .map((byte) => `%${byte.toString(16).toUpperCase().padStart(2, '0')}`)
    .join('');
}

function tagPath(label: string, page: number): string {
  return `/modules/article/tags.php?t=${gbkPercent(label)}&page=${page}`;
}

function mapCard(card: Wenku8BookCard): Wenku8BookCard {
  return {
    ...card,
    cover: card.cover ? wenku8ImageProxyUrl(card.cover) : '',
  };
}

function mapDetail(book: Wenku8BookDetail): Wenku8BookDetail {
  return {
    ...book,
    cover: book.cover ? wenku8ImageProxyUrl(book.cover) : '',
  };
}

async function serviceHtml(
  db: DatabaseSync,
  path: string,
): Promise<string> {
  const service = requireWenku8ServiceSession(db);
  try {
    const result = await wenku8Html(path, {
      cookies: service.cookies,
      requireLogin: true,
      referer: 'https://www.wenku8.cc/index.php',
    });
    return result.text;
  } catch (error) {
    if (error instanceof Wenku8Error && error.code === 'relogin_required') {
      markWenku8ServiceNeedsRelogin(db);
      throw new Wenku8Error(
        'wenku8_service_missing',
        '文库8 服务账号登录已失效，请到后台重新登录',
        503,
      );
    }
    throw error;
  }
}

async function anonymousHtml(path: string): Promise<string> {
  const result = await wenku8Html(path, {
    referer: 'https://www.wenku8.cc/index.php',
  });
  return result.text;
}

async function fetchRankPage(
  db: DatabaseSync,
  sort: string,
  page = 1,
  classId = '',
): Promise<{ books: Wenku8BookCard[]; page: number; totalPages: number }> {
  const params = new URLSearchParams({ sort, page: String(page) });
  if (classId) params.set('class', classId);
  const html = await serviceHtml(
    db,
    `/modules/article/toplist.php?${params.toString()}`,
  );
  const pagination = parsePagination(html);
  return {
    books: parseBookCards(html).map(mapCard),
    page: pagination.page,
    totalPages: pagination.totalPages,
  };
}

function safeAuthorName(value: string | null): string {
  const text = (value ?? '').trim();
  if (!text || text.length > 64) return '';
  if (text.includes('<') || text.includes('>')) return '';
  for (const char of text) {
    const code = char.charCodeAt(0);
    if (code < 32 || code === 127) return '';
  }
  return text;
}

async function fetchAuthorPage(
  name: string,
  page: number,
): Promise<{
  name: string;
  books: Wenku8BookCard[];
  page: number;
  totalPages: number;
}> {
  const html = await anonymousHtml(
    `/modules/article/authorarticle.php?author=${gbkPercent(name)}&page=${page}`,
  );
  const pagination = parsePagination(html);
  return {
    name,
    books: parseBookCards(html).map(mapCard),
    page: pagination.page,
    totalPages: pagination.totalPages,
  };
}

async function fetchReviewPage(
  aid: number,
  page: number,
): Promise<{
  page: number;
  totalPages: number;
  threads: ReturnType<typeof parseReviewThreads>;
}> {
  const html = await anonymousHtml(
    `/modules/article/reviews.php?aid=${aid}&type=all&page=${page}`,
  );
  const pagination = parsePagination(html);
  return {
    page: pagination.page,
    totalPages: pagination.totalPages,
    threads: parseReviewThreads(html),
  };
}

function mapReviewPost(post: Wenku8ReviewPost): Wenku8ReviewPost {
  return {
    ...post,
    avatar: post.avatar ? wenku8ImageProxyUrl(post.avatar) : '',
  };
}

async function fetchReviewThread(
  rid: number,
  page: number,
): Promise<{
  rid: number;
  title: string;
  bookTitle: string;
  page: number;
  totalPages: number;
  posts: Wenku8ReviewPost[];
}> {
  const html = await anonymousHtml(
    `/modules/article/reviewshow.php?rid=${rid}&page=${page}`,
  );
  const pagination = parsePagination(html);
  const thread = parseReviewThread(html);
  return {
    rid,
    title: thread.title,
    bookTitle: thread.bookTitle,
    page: pagination.page,
    totalPages: pagination.totalPages,
    posts: thread.posts.map(mapReviewPost),
  };
}

async function fetchBook(aid: number): Promise<Wenku8BookDetail> {
  return cached(`book:${aid}`, WENKU8_TTL.book, async () => {
    const html = await anonymousHtml(`/book/${aid}.htm`);
    const detail = parseBookDetail(html, aid);
    if (!detail) {
      throw new Wenku8Error('parse_failed', '文库8 书页解析失败');
    }
    return detail;
  });
}

async function fetchDirectory(aid: number): Promise<Wenku8Directory> {
  return cached(`directory:${aid}`, WENKU8_TTL.directory, async () => {
    const floor = Math.floor(aid / 1000);
    const html = await anonymousHtml(`/novel/${floor}/${aid}/index.htm`);
    const directory = parseDirectory(html);
    if (!directory.chapters.length) {
      throw new Wenku8Error('parse_failed', '文库8 目录解析失败');
    }
    return directory;
  });
}

async function fetchChapter(
  aid: number,
  cid: number,
): Promise<Wenku8Chapter> {
  return cached(`chapter:${aid}:${cid}`, WENKU8_TTL.chapter, async () => {
    const floor = Math.floor(aid / 1000);
    const html = await anonymousHtml(`/novel/${floor}/${aid}/${cid}.htm`);
    const chapter = parseChapter(html);
    if (!chapter.blocks.length && !chapter.title) {
      throw new Wenku8Error('parse_failed', '文库8 正文解析失败');
    }
    return {
      ...chapter,
      blocks: chapter.blocks.map((block) =>
        block.type === 'image'
          ? { ...block, src: wenku8ImageProxyUrl(block.src) }
          : block,
      ),
    };
  });
}

function linkStatus(
  db: DatabaseSync,
  req: IncomingMessage,
): {
  linked: boolean;
  linkStatus: string;
  writeback: boolean;
  username: string;
} {
  const session = getSession(req, db);
  const link = session ? getWenku8Link(db, session.user.id) : null;
  return {
    linked: Boolean(link),
    linkStatus: link?.status ?? 'none',
    writeback: link?.writeback === 1,
    username: link?.username ?? '',
  };
}

function textField(
  body: Record<string, unknown>,
  key: string,
  max: number,
): string {
  const value = body[key];
  return typeof value === 'string' ? value.slice(0, max) : '';
}

async function handleUserRoutes(
  req: IncomingMessage,
  res: ServerResponse,
  db: DatabaseSync,
  route: string,
  method: string,
  ip: string,
): Promise<boolean> {
  if (route === '/link/status' && (method === 'GET' || method === 'HEAD')) {
    const session = requireUser(req, db);
    sendJson(res, 200, {
      service: wenku8ServiceStatus(db),
      ...wenku8LinkInfo(db, session.user.id),
    });
    return true;
  }

  if (route === '/link/captcha' && method === 'POST') {
    const session = requireUser(req, db);
    assertSameOrigin(req);
    assertCsrf(req, session.session);
    rateLimit(`wenku8:link:captcha:${session.user.id}`, 30, 60 * 60 * 1000);
    const flow = await startWenku8CaptchaFlow(session.user.id, 'login');
    sendJson(res, 200, flow);
    return true;
  }

  if (route === '/link/captcha/refresh' && method === 'POST') {
    const session = requireUser(req, db);
    assertSameOrigin(req);
    assertCsrf(req, session.session);
    rateLimit(`wenku8:link:captcha:${session.user.id}`, 30, 60 * 60 * 1000);
    const body = await readBody(req, 4 * 1024);
    const flowId = textField(body, 'flowId', 80);
    if (!flowId) throw new ApiError(400, 'missing_flow', '验证码会话缺失');
    const flow = await refreshWenku8Captcha(
      session.user.id,
      flowId,
      'login',
    );
    sendJson(res, 200, flow);
    return true;
  }

  if (route === '/link' && method === 'POST') {
    const session = requireUser(req, db);
    assertSameOrigin(req);
    assertCsrf(req, session.session);
    rateLimit(`wenku8:link:${session.user.id}`, 10, 5 * 60 * 1000);
    rateLimit(`wenku8:link:ip:${ip}`, 20, 5 * 60 * 1000);
    const body = await readBody(req, 8 * 1024);
    const flowId = textField(body, 'flowId', 80);
    const username = textField(body, 'username', 30).trim();
    const password = textField(body, 'password', 100);
    const checkcode = textField(body, 'checkcode', 8).trim();
    const savePassword = body.savePassword !== false;
    if (!flowId || !username || !password || !checkcode) {
      throw new ApiError(
        400,
        'missing_fields',
        '请填写文库8 账号、密码和验证码',
      );
    }
    const outcome = await submitWenku8Login(
      session.user.id,
      flowId,
      username,
      password,
      checkcode,
      'login',
    );
    await verifyWenku8ShelfAccess(outcome.cookies);
    const link = linkWenku8Account(
      db,
      session.user.id,
      outcome,
      password,
      savePassword,
    );
    writeAudit(db, {
      actorUserId: session.user.id,
      actorUsername: session.user.username,
      action: 'wenku8.link',
      targetType: 'wenku8_account',
      targetId: link.upstream_user_id,
      ip,
      userAgent: getUserAgent(req),
      metadata: { savedPassword: savePassword },
    });
    writeAudit(db, {
      actorUserId: session.user.id,
      actorUsername: session.user.username,
      action: savePassword
        ? 'wenku8.credentials_save'
        : 'wenku8.credentials_delete',
      targetType: 'wenku8_account',
      targetId: link.upstream_user_id,
      ip,
      userAgent: getUserAgent(req),
      metadata: { saved: savePassword },
    });
    sendJson(res, 200, {
      ok: true,
      ...wenku8LinkInfo(db, session.user.id),
    });
    return true;
  }

  if (route === '/unlink' && method === 'POST') {
    const session = requireUser(req, db);
    assertSameOrigin(req);
    assertCsrf(req, session.session);
    const link = getWenku8Link(db, session.user.id);
    unlinkWenku8Account(db, session.user.id);
    writeAudit(db, {
      actorUserId: session.user.id,
      actorUsername: session.user.username,
      action: 'wenku8.unlink',
      targetType: 'wenku8_account',
      targetId: link?.upstream_user_id ?? '',
      ip,
      userAgent: getUserAgent(req),
      metadata: {},
    });
    sendJson(res, 200, {
      ok: true,
      ...wenku8LinkInfo(db, session.user.id),
    });
    return true;
  }

  if (route === '/register/captcha' && method === 'POST') {
    const session = requireUser(req, db);
    assertSameOrigin(req);
    assertCsrf(req, session.session);
    rateLimit(
      `wenku8:register:captcha:${session.user.id}`,
      10,
      60 * 60 * 1000,
    );
    const flow = await startWenku8CaptchaFlow(session.user.id, 'register');
    sendJson(res, 200, flow);
    return true;
  }

  if (route === '/register/captcha/refresh' && method === 'POST') {
    const session = requireUser(req, db);
    assertSameOrigin(req);
    assertCsrf(req, session.session);
    rateLimit(
      `wenku8:register:captcha:${session.user.id}`,
      10,
      60 * 60 * 1000,
    );
    const body = await readBody(req, 4 * 1024);
    const flowId = textField(body, 'flowId', 80);
    if (!flowId) throw new ApiError(400, 'missing_flow', '验证码会话缺失');
    const flow = await refreshWenku8Captcha(
      session.user.id,
      flowId,
      'register',
    );
    sendJson(res, 200, flow);
    return true;
  }

  if (route === '/register' && method === 'POST') {
    const session = requireUser(req, db);
    assertSameOrigin(req);
    assertCsrf(req, session.session);
    rateLimit(`wenku8:register:${session.user.id}`, 5, 60 * 60 * 1000);
    rateLimit(`wenku8:register:ip:${ip}`, 10, 60 * 60 * 1000);
    const body = await readBody(req, 8 * 1024);
    const flowId = textField(body, 'flowId', 80);
    const username = textField(body, 'username', 30).trim();
    const password = textField(body, 'password', 100);
    const repassword = textField(body, 'repassword', 100);
    const email = textField(body, 'email', 80).trim();
    const checkcode = textField(body, 'checkcode', 8).trim();
    if (
      !flowId ||
      !username ||
      !password ||
      !repassword ||
      !email ||
      !checkcode
    ) {
      throw new ApiError(400, 'missing_fields', '请把注册信息填写完整');
    }
    if (password !== repassword) {
      throw new ApiError(400, 'password_mismatch', '两次密码不一致');
    }
    const result = await submitWenku8Register(session.user.id, flowId, {
      username,
      password,
      repassword,
      email,
      checkcode,
      sex: textField(body, 'sex', 1),
      qq: textField(body, 'qq', 20),
      url: textField(body, 'url', 100),
    });
    writeAudit(db, {
      actorUserId: session.user.id,
      actorUsername: session.user.username,
      action: 'wenku8.register',
      targetType: 'wenku8_account',
      targetId: username,
      ip,
      userAgent: getUserAgent(req),
      metadata: {},
    });
    sendJson(res, 200, { ok: true, message: result.message });
    return true;
  }

  if (route === '/recover' && method === 'POST') {
    const session = requireUser(req, db);
    assertSameOrigin(req);
    assertCsrf(req, session.session);
    rateLimit(`wenku8:recover:${session.user.id}`, 3, 60 * 60 * 1000);
    const body = await readBody(req, 4 * 1024);
    const username = textField(body, 'username', 30).trim();
    const email = textField(body, 'email', 80).trim();
    if (!username || !email) {
      throw new ApiError(400, 'missing_fields', '请输入用户名和邮箱');
    }
    const result = await submitWenku8Recover(username, email);
    writeAudit(db, {
      actorUserId: session.user.id,
      actorUsername: session.user.username,
      action: 'wenku8.recover',
      targetType: 'wenku8_account',
      targetId: '',
      ip,
      userAgent: getUserAgent(req),
      metadata: {},
    });
    sendJson(res, 200, { ok: true, message: result.message });
    return true;
  }

  if (route === '/settings' && method === 'PATCH') {
    const session = requireUser(req, db);
    assertSameOrigin(req);
    assertCsrf(req, session.session);
    const body = await readBody(req, 4 * 1024);
    if (typeof body.writeback !== 'boolean') {
      throw new ApiError(400, 'invalid_writeback', '写回开关参数不正确');
    }
    setWenku8Writeback(db, session.user.id, body.writeback);
    writeAudit(db, {
      actorUserId: session.user.id,
      actorUsername: session.user.username,
      action: 'wenku8.settings_update',
      targetType: 'wenku8_account',
      targetId: '',
      ip,
      userAgent: getUserAgent(req),
      metadata: { writeback: body.writeback },
    });
    sendJson(res, 200, { ok: true, writeback: body.writeback });
    return true;
  }

  if (route === '/shelf' && (method === 'GET' || method === 'HEAD')) {
    const session = requireUser(req, db);
    const info = wenku8LinkInfo(db, session.user.id);
    sendJson(res, 200, {
      ...info,
      items: info.status === 'none' ? [] : listWenku8Shelf(db, session.user.id),
    });
    return true;
  }

  if (route === '/shelf/refresh' && method === 'POST') {
    const session = requireUser(req, db);
    assertSameOrigin(req);
    assertCsrf(req, session.session);
    rateLimit(`wenku8:shelf:refresh:${session.user.id}`, 10, 60 * 1000);
    const items = await refreshWenku8Shelf(db, session.user.id);
    sendJson(res, 200, { items });
    return true;
  }

  if (route === '/shelf/import' && method === 'POST') {
    const session = requireUser(req, db);
    assertSameOrigin(req);
    assertCsrf(req, session.session);
    rateLimit(`wenku8:shelf:import:${session.user.id}`, 10, 10 * 60 * 1000);
    const result = await importWenku8ShelfToProject(db, session.user.id);
    writeAudit(db, {
      actorUserId: session.user.id,
      actorUsername: session.user.username,
      action: 'wenku8.import_shelf',
      targetType: 'wenku8_account',
      targetId: '',
      ip,
      userAgent: getUserAgent(req),
      metadata: {
        imported: result.imported,
        skipped: result.skipped,
      },
    });
    sendJson(res, 200, result);
    return true;
  }

  if (route === '/shelf/official/remove' && method === 'POST') {
    const session = requireUser(req, db);
    assertSameOrigin(req);
    assertCsrf(req, session.session);
    rateLimit(
      `wenku8:shelf:official-remove:${session.user.id}`,
      30,
      10 * 60 * 1000,
    );
    const body = await readBody(req, 4 * 1024);
    const aid = Number(body.aid);
    if (!Number.isInteger(aid) || aid <= 0) {
      throw new ApiError(400, 'invalid_aid', '作品编号不正确');
    }
    const result = await removeWenku8OfficialShelfItem(
      db,
      session.user.id,
      aid,
    );
    writeAudit(db, {
      actorUserId: session.user.id,
      actorUsername: session.user.username,
      action: 'wenku8.official_shelf_remove',
      targetType: 'wenku8_book',
      targetId: String(aid),
      ip,
      userAgent: getUserAgent(req),
      metadata: { removed: result.removed },
    });
    sendJson(res, 200, result);
    return true;
  }

  if (route === '/shelf/writeback' && method === 'POST') {
    const session = requireUser(req, db);
    assertSameOrigin(req);
    assertCsrf(req, session.session);
    rateLimit(`wenku8:writeback:${session.user.id}`, 30, 60 * 1000);
    const body = await readBody(req, 4 * 1024);
    const action = body.action;
    if (action !== 'add' && action !== 'remove' && action !== 'bookmark') {
      throw new ApiError(400, 'invalid_action', '写回动作不正确');
    }
    const aid = Number(body.aid);
    if (!Number.isInteger(aid) || aid <= 0) {
      throw new ApiError(400, 'invalid_aid', '作品编号不正确');
    }
    const cid =
      body.cid === undefined || body.cid === null
        ? undefined
        : Number(body.cid);
    if (cid !== undefined && (!Number.isInteger(cid) || cid <= 0)) {
      throw new ApiError(400, 'invalid_cid', '章节编号不正确');
    }
    const upstream = await writebackWenku8Shelf(db, session.user.id, {
      action,
      aid,
      cid,
    });
    writeAudit(db, {
      actorUserId: session.user.id,
      actorUsername: session.user.username,
      action: 'wenku8.writeback',
      targetType: 'wenku8_shelf',
      targetId: String(aid),
      ip,
      userAgent: getUserAgent(req),
      metadata: { action, cid: cid ?? null, upstream },
    });
    sendJson(res, 200, { ok: true, upstream });
    return true;
  }

  return false;
}

async function handleJson(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  db: DatabaseSync,
  route: string,
): Promise<void> {
  const method = (req.method ?? 'GET').toUpperCase();
  const ip = getClientIp(req);

  if (await handleUserRoutes(req, res, db, route, method, ip)) return;

  if (route === '/health') {
    const service = wenku8ServiceStatus(db);
    sendJson(res, 200, {
      ok: true,
      enabled: WENKU8_ENABLED,
      serviceConfigured: service.configured,
    });
    return;
  }

  if (route === '/status' && (method === 'GET' || method === 'HEAD')) {
    sendJson(res, 200, {
      enabled: WENKU8_ENABLED,
      service: wenku8ServiceStatus(db),
      ...linkStatus(db, req),
    });
    return;
  }

  if (route === '/home' && (method === 'GET' || method === 'HEAD')) {
    rateLimit(`wenku8:home:${ip}`, 60, 60_000);
    const sections = await cached('home', WENKU8_TTL.home, async () => {
      const results = await Promise.allSettled(
        HOME_SECTIONS.map(async (section) => ({
          id: section.id as string,
          title: section.title as string,
          ...(await fetchRankPage(db, section.sort, 1)),
        })),
      );
      const sections: {
        id: string;
        title: string;
        books: Wenku8BookCard[];
        page: number;
        totalPages: number;
      }[] = [];
      for (const item of results) {
        if (item.status === 'fulfilled') sections.push(item.value);
      }
      if (!sections.length) {
        const first = results.find(
          (item): item is PromiseRejectedResult =>
            item.status === 'rejected',
        );
        throw (
          first?.reason ??
          new Wenku8Error('parse_failed', '文库8 首页解析失败')
        );
      }
      return sections;
    });
    sendJson(res, 200, { sections }, 60);
    return;
  }

  if (route === '/list' && (method === 'GET' || method === 'HEAD')) {
    rateLimit(`wenku8:list:${ip}`, 60, 60_000);
    const page = pageParam(url.searchParams.get('page'));
    const classId = classParam(url.searchParams.get('class'));
    const initial = initialParam(url.searchParams.get('initial'));
    const fullflag = url.searchParams.get('fullflag') === '1' ? '1' : '';
    const tag = safeTagLabel(url.searchParams.get('tag'));
    const key = `list:${classId}:${initial}:${fullflag}:${tag ?? ''}:${page}`;
    const result = await cached(key, WENKU8_TTL.list, async () => {
      if (tag) {
        const html = await serviceHtml(db, tagPath(tag, page));
        const pagination = parsePagination(html);
        return {
          books: parseBookCards(html).map(mapCard),
          page: pagination.page,
          totalPages: pagination.totalPages,
        };
      }
      const params = new URLSearchParams({ page: String(page) });
      if (classId) params.set('class', classId);
      if (initial) params.set('initial', initial);
      if (fullflag) params.set('fullflag', fullflag);
      const html = await serviceHtml(
        db,
        `/modules/article/articlelist.php?${params.toString()}`,
      );
      const pagination = parsePagination(html);
      return {
        books: parseBookCards(html).map(mapCard),
        page: pagination.page,
        totalPages: pagination.totalPages,
      };
    });
    sendJson(res, 200, result, 60);
    return;
  }

  if (route === '/rank' && (method === 'GET' || method === 'HEAD')) {
    rateLimit(`wenku8:rank:${ip}`, 60, 60_000);
    const sort = url.searchParams.get('sort') ?? 'allvisit';
    if (!RANK_SORTS.has(sort)) {
      throw new ApiError(400, 'invalid_sort', '榜单类型不正确');
    }
    const page = pageParam(url.searchParams.get('page'));
    const classId = classParam(url.searchParams.get('class'));
    const result = await cached(
      `rank:${sort}:${classId}:${page}`,
      WENKU8_TTL.rank,
      () => fetchRankPage(db, sort, page, classId),
    );
    sendJson(res, 200, result, 60);
    return;
  }

  if (route === '/awards' && (method === 'GET' || method === 'HEAD')) {
    rateLimit(`wenku8:awards:${ip}`, 60, 60_000);
    const currentYear = new Date().getFullYear();
    const requested = url.searchParams.get('year');
    let year = currentYear;
    let latestYear = currentYear;
    if (requested) {
      const parsed = Number.parseInt(requested, 10);
      if (
        !Number.isInteger(parsed) ||
        parsed < AWARD_MIN_YEAR ||
        parsed > currentYear
      ) {
        throw new ApiError(400, 'invalid_year', '大赏年份不正确');
      }
      year = parsed;
    }
    let awards: Wenku8Awards;
    try {
      awards = await fetchAwards(year);
    } catch (error) {
      // 跨年时官方可能还没放出当年专题，默认年份自动退回上一年。
      if (!requested && year > AWARD_MIN_YEAR) {
        year -= 1;
        latestYear = year;
        awards = await fetchAwards(year);
      } else {
        throw error;
      }
    }
    sendJson(
      res,
      200,
      {
        ...awards,
        years: awardYears(latestYear),
        divisions: awards.divisions.map((division) => ({
          ...division,
          entries: division.entries.map((entry) => ({
            ...entry,
            cover: entry.cover ? wenku8ImageProxyUrl(entry.cover) : '',
          })),
        })),
      },
      3600,
    );
    return;
  }

  if (route === '/search' && (method === 'GET' || method === 'HEAD')) {
    rateLimit(`wenku8:search:${ip}`, 30, 60_000);
    const keyword = safeSearchKeyword(url.searchParams.get('q'));
    if (!keyword) {
      throw new ApiError(
        400,
        'invalid_query',
        '请输入 1-50 个字的书名或作者名',
      );
    }
    const type: Wenku8SearchType =
      url.searchParams.get('type') === 'author' ? 'author' : 'articlename';
    const page = pageParam(url.searchParams.get('page'));
    const result = await searchWenku8(db, type, keyword, page);
    sendJson(
      res,
      200,
      {
        ...result,
        books: result.books.map(mapCard),
        query: keyword,
        type,
      },
      60,
    );
    return;
  }

  if (route === '/tags' && (method === 'GET' || method === 'HEAD')) {
    rateLimit(`wenku8:tags:${ip}`, 60, 60_000);
    const tag = safeTagLabel(url.searchParams.get('tag'));
    if (!tag) {
      const tags = await cached('tags', WENKU8_TTL.tags, async () => {
        const html = await serviceHtml(db, '/modules/article/tags.php');
        return parseTags(html).map((item) => item.label);
      });
      sendJson(res, 200, { tags }, 300);
      return;
    }
    const page = pageParam(url.searchParams.get('page'));
    const result = await cached(
      `tag:${tag}:${page}`,
      WENKU8_TTL.list,
      async () => {
        const html = await serviceHtml(db, tagPath(tag, page));
        const pagination = parsePagination(html);
        return {
          books: parseBookCards(html).map(mapCard),
          page: pagination.page,
          totalPages: pagination.totalPages,
        };
      },
    );
    sendJson(res, 200, result, 60);
    return;
  }

  if (route === '/author' && (method === 'GET' || method === 'HEAD')) {
    rateLimit(`wenku8:author:${ip}`, 60, 60_000);
    const name = safeAuthorName(url.searchParams.get('name'));
    if (!name) {
      throw new ApiError(400, 'invalid_author', '作者名不正确');
    }
    const page = pageParam(url.searchParams.get('page'));
    const result = await cached(
      `author:${name}:${page}`,
      WENKU8_TTL.list,
      () => fetchAuthorPage(name, page),
    );
    sendJson(res, 200, result, 60);
    return;
  }

  const reviewsMatch = /^\/books\/(\d{1,10})\/reviews$/.exec(route);
  if (reviewsMatch && (method === 'GET' || method === 'HEAD')) {
    rateLimit(`wenku8:reviews:${ip}`, 60, 60_000);
    const aid = Number(reviewsMatch[1]);
    const page = pageParam(url.searchParams.get('page'));
    const result = await cached(
      `reviews:${aid}:${page}`,
      WENKU8_TTL.list,
      () => fetchReviewPage(aid, page),
    );
    sendJson(res, 200, result, 60);
    return;
  }

  const reviewThreadMatch = /^\/reviews\/(\d{1,10})$/.exec(route);
  if (reviewThreadMatch && (method === 'GET' || method === 'HEAD')) {
    rateLimit(`wenku8:review:${ip}`, 120, 60_000);
    const rid = Number(reviewThreadMatch[1]);
    const page = pageParam(url.searchParams.get('page'));
    const result = await cached(
      `review:${rid}:${page}`,
      WENKU8_TTL.list,
      () => fetchReviewThread(rid, page),
    );
    sendJson(res, 200, result, 60);
    return;
  }

  const downloadMatch =
    /^\/books\/(\d{1,10})\/downloads\/(txt|txtfull|umd|jar)$/.exec(route);
  if (downloadMatch && (method === 'GET' || method === 'HEAD')) {
    rateLimit(`wenku8:download:${ip}`, 30, 60_000);
    const aid = Number(downloadMatch[1]);
    const type = downloadMatch[2] ?? '';
    const page = await cached(
      `download:${aid}:${type}`,
      WENKU8_TTL.book,
      async () => {
        const html = await serviceHtml(
          db,
          `/modules/article/packshow.php?id=${aid}&type=${type}`,
        );
        const parsed = parseDownloadPage(html, type);
        if (!parsed.entries.length) {
          throw new Wenku8Error('parse_failed', '文库8 下载页解析失败');
        }
        return parsed;
      },
    );
    sendJson(res, 200, page, 60);
    return;
  }

  const bookMatch = /^\/books\/(\d{1,10})$/.exec(route);
  if (bookMatch && (method === 'GET' || method === 'HEAD')) {
    rateLimit(`wenku8:book:${ip}`, 120, 60_000);
    const aid = Number(bookMatch[1]);
    const book = await fetchBook(aid);
    sendJson(res, 200, mapDetail(book), 300);
    return;
  }

  const directoryMatch = /^\/books\/(\d{1,10})\/directory$/.exec(route);
  if (directoryMatch && (method === 'GET' || method === 'HEAD')) {
    rateLimit(`wenku8:directory:${ip}`, 120, 60_000);
    const aid = Number(directoryMatch[1]);
    const directory = await fetchDirectory(aid);
    sendJson(res, 200, directory, 300);
    return;
  }

  const chapterMatch = /^\/books\/(\d{1,10})\/chapters\/(\d{1,10})$/.exec(
    route,
  );
  if (chapterMatch && (method === 'GET' || method === 'HEAD')) {
    rateLimit(`wenku8:chapter:${ip}`, 120, 60_000);
    const aid = Number(chapterMatch[1]);
    const cid = Number(chapterMatch[2]);
    const chapter = await fetchChapter(aid, cid);
    let directory: Wenku8Directory | null = null;
    try {
      directory = await fetchDirectory(aid);
    } catch {
      directory = null;
    }
    const index = directory
      ? directory.chapters.findIndex((item) => item.id === cid)
      : -1;
    const current = index >= 0 ? directory?.chapters[index] : null;
    const prev =
      index > 0 ? (directory?.chapters[index - 1] ?? null) : null;
    const next =
      index >= 0 && directory && index + 1 < directory.chapters.length
        ? (directory.chapters[index + 1] ?? null)
        : null;
    sendJson(res, 200, {
      aid,
      cid,
      title: chapter.title || current?.title || '',
      volume: current?.volume ?? '',
      blocks: chapter.blocks,
      index: index >= 0 ? index : 0,
      total: directory?.chapters.length ?? 0,
      prev,
      next,
    }, 300);
    return;
  }

  sendApiError(res, 404, 'not_found', '接口不存在');
}

export async function handleWenku8(
  req: IncomingMessage,
  res: ServerResponse,
  db: DatabaseSync,
): Promise<void> {
  if (!WENKU8_ENABLED) {
    sendApiError(res, 503, 'wenku8_disabled', '轻小说频道未启用');
    return;
  }
  const url = new URL(req.url ?? '/', 'http://localhost');
  const route = url.pathname
    .replace(/^\/api\/wenku8/, '')
    .replace(/^\/wenku8/, '');
  try {
    if (route === '/img') {
      const imageUrl = url.searchParams.get('u') ?? '';
      await handleWenku8Image(req, res, imageUrl);
      return;
    }
    await handleJson(req, res, url, db, route);
  } catch (error) {
    if (error instanceof ApiError) {
      if (error.retryAfter) {
        res.setHeader('retry-after', String(error.retryAfter));
      }
      sendApiError(res, error.status, error.code, error.message);
      return;
    }
    if (error instanceof Wenku8Error) {
      sendApiError(res, error.status, error.code, error.message);
      return;
    }
    console.error('wenku8 request failed', error);
    if (!res.headersSent) {
      sendApiError(res, 500, 'internal_error', '轻小说服务开小差了，请稍后再试');
    } else {
      res.destroy();
    }
  }
}
