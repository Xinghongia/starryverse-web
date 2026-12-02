import type { DatabaseSync } from 'node:sqlite';
import { decryptJson, encryptJson } from '../auth/crypto.js';
import {
  credentialsSaved,
  removeUpstreamCredentials,
  saveUpstreamCredentials,
} from '../api/upstream-credentials.js';
import {
  COLLECTION_CAPS,
  applyCollectionChange,
  findCollectionItem,
} from '../db/repositories/collections.js';
import { withTransaction } from '../db/database.js';
import {
  deleteWenku8Link,
  deleteWenku8ShelfCache,
  deleteWenku8ShelfCacheItem,
  findWenku8LinkByUpstreamId,
  getWenku8Link,
  getWenku8ShelfCacheItem,
  listWenku8ShelfCache,
  replaceWenku8ShelfCache,
  setWenku8LinkStatus,
  updateWenku8Writeback,
  upsertWenku8Link,
  type Wenku8LinkRow,
  type Wenku8ShelfItem,
} from '../db/repositories/wenku8.js';
import {
  createWenku8Flow,
  deleteWenku8Flow,
  getWenku8Flow,
  replaceWenku8FlowCookies,
  type Wenku8FlowKind,
} from './flows.js';
import {
  Wenku8Error,
  wenku8Html,
  wenku8PostForm,
  wenku8Request,
  type Wenku8CookieJar,
} from './client.js';
import {
  parseLoginResult,
  parseRecoverResult,
  parseRegisterResult,
  parseShelf,
  parseUserDetail,
  type Wenku8UserInfo,
} from './html.js';

export interface Wenku8CaptchaFlow {
  flowId: string;
  captchaDataUrl: string;
  expiresAt: number;
}

export interface Wenku8LoginOutcome {
  user: Wenku8UserInfo;
  cookies: Wenku8CookieJar;
}

function captchaDataUrl(body: Buffer, contentType: string): string {
  const mime = contentType.split(';', 1)[0]?.trim() || 'image/png';
  if (!mime.startsWith('image/')) {
    throw new Wenku8Error('captcha_unavailable', '文库8 验证码加载失败');
  }
  return `data:${mime};base64,${body.toString('base64')}`;
}

export async function startWenku8CaptchaFlow(
  userId: number,
  kind: Wenku8FlowKind,
): Promise<Wenku8CaptchaFlow> {
  const pagePath = kind === 'register' ? '/register.php' : '/login.php';
  const page = await wenku8Request(pagePath, {
    referer: 'https://www.wenku8.cc/',
  });
  if (page.status >= 400) {
    throw new Wenku8Error(
      'captcha_unavailable',
      '文库8 登录页加载失败',
    );
  }
  const captcha = await wenku8Request('/checkcode.php', {
    cookies: page.cookies,
    referer: `https://www.wenku8.cc${pagePath}`,
  });
  if (captcha.status >= 400) {
    throw new Wenku8Error(
      'captcha_unavailable',
      '文库8 验证码加载失败',
    );
  }
  const flow = createWenku8Flow({
    userId,
    kind,
    cookies: captcha.cookies,
  });
  return {
    flowId: flow.id,
    captchaDataUrl: captchaDataUrl(
      captcha.body,
      captcha.headers.get('content-type') ?? '',
    ),
    expiresAt: flow.expiresAt,
  };
}

export async function refreshWenku8Captcha(
  userId: number,
  flowId: string,
  kind: Wenku8FlowKind,
): Promise<Wenku8CaptchaFlow> {
  const flow = getWenku8Flow(flowId, userId, kind);
  if (!flow) {
    throw new Wenku8Error(
      'flow_expired',
      '验证码已过期，请重新打开登录窗口',
      400,
    );
  }
  const captcha = await wenku8Request(
    `/checkcode.php?rand=${Date.now()}`,
    {
      cookies: flow.cookies,
      referer: 'https://www.wenku8.cc/login.php',
    },
  );
  replaceWenku8FlowCookies(flow, captcha.cookies);
  return {
    flowId: flow.id,
    captchaDataUrl: captchaDataUrl(
      captcha.body,
      captcha.headers.get('content-type') ?? '',
    ),
    expiresAt: flow.expiresAt,
  };
}

async function verifyUserCookies(
  cookies: Wenku8CookieJar,
): Promise<Wenku8UserInfo> {
  try {
    const result = await wenku8Html('/userdetail.php', {
      cookies,
      requireLogin: true,
      referer: 'https://www.wenku8.cc/index.php',
    });
    const user = parseUserDetail(result.text);
    if (!user) {
      throw new Wenku8Error(
        'login_failed',
        '文库8 登录校验失败，请重试',
        401,
      );
    }
    return user;
  } catch (error) {
    if (error instanceof Wenku8Error && error.code === 'relogin_required') {
      throw new Wenku8Error(
        'login_failed',
        '文库8 用户名、密码或验证码不正确',
        401,
      );
    }
    throw error;
  }
}

export async function submitWenku8Login(
  userId: number,
  flowId: string,
  username: string,
  password: string,
  checkcode: string,
  kind: Wenku8FlowKind = 'login',
): Promise<Wenku8LoginOutcome> {
  const flow = getWenku8Flow(flowId, userId, kind);
  if (!flow) {
    throw new Wenku8Error(
      'flow_expired',
      '验证码已过期，请重新打开登录窗口',
      400,
    );
  }
  const response = await wenku8PostForm(
    '/login.php?do=submit',
    {
      username,
      password,
      checkcode,
      usecookie: '315360000',
      action: 'login',
      submit: '登 录',
    },
    {
      cookies: flow.cookies,
      referer: 'https://www.wenku8.cc/login.php',
      redirect: 'manual',
    },
  );
  replaceWenku8FlowCookies(flow, response.cookies);
  const parsed = parseLoginResult(response.text);
  const redirected =
    response.status >= 300 && response.status < 400;
  if (!parsed.ok && !redirected) {
    deleteWenku8Flow(flowId, userId);
    throw new Wenku8Error(
      parsed.message.includes('验证码') ? 'captcha_invalid' : 'login_failed',
      parsed.message,
      parsed.message.includes('验证码') ? 400 : 401,
    );
  }
  const user = await verifyUserCookies(response.cookies);
  deleteWenku8Flow(flowId, userId);
  return { user, cookies: response.cookies };
}

export interface Wenku8RegisterInput {
  username: string;
  password: string;
  repassword: string;
  email: string;
  sex?: string;
  qq?: string;
  url?: string;
  checkcode: string;
}

export async function submitWenku8Register(
  userId: number,
  flowId: string,
  input: Wenku8RegisterInput,
): Promise<{ message: string }> {
  const flow = getWenku8Flow(flowId, userId, 'register');
  if (!flow) {
    throw new Wenku8Error(
      'flow_expired',
      '验证码已过期，请重新打开注册窗口',
      400,
    );
  }
  const response = await wenku8PostForm(
    '/register.php?do=submit',
    {
      username: input.username,
      password: input.password,
      repassword: input.repassword,
      email: input.email,
      viewemail: '0',
      sex: input.sex === '1' || input.sex === '2' ? input.sex : '0',
      qq: input.qq ?? '',
      url: input.url ?? '',
      checkcode: input.checkcode,
      action: 'newuser',
      cf_fallback: '1',
      submit: '提 交',
    },
    {
      cookies: flow.cookies,
      referer: 'https://www.wenku8.cc/register.php',
      redirect: 'manual',
    },
  );
  replaceWenku8FlowCookies(flow, response.cookies);
  const parsed = parseRegisterResult(response.text);
  const redirected = response.status >= 300 && response.status < 400;
  if (!parsed.ok && !redirected) {
    deleteWenku8Flow(flowId, userId);
    throw new Wenku8Error(
      parsed.message.includes('验证码') ? 'captcha_invalid' : 'register_failed',
      parsed.message,
      parsed.message.includes('验证码') ? 400 : 400,
    );
  }
  deleteWenku8Flow(flowId, userId);
  return {
    message:
      '注册已提交。请到邮箱确认（如果需要），然后回到登录页用新账号登录。',
  };
}

export async function submitWenku8Recover(
  username: string,
  email: string,
): Promise<{ message: string }> {
  const page = await wenku8Request('/getpass.php', {
    referer: 'https://www.wenku8.cc/',
  });
  const response = await wenku8PostForm(
    '/getpass.php?do=submit',
    {
      uname: username,
      email,
      action: 'sendpass',
      submit: '提 交',
    },
    {
      cookies: page.cookies,
      referer: 'https://www.wenku8.cc/getpass.php',
      redirect: 'manual',
    },
  );
  // 官方会返回“用户不存在”等具体错误；这里不向调用方暴露，避免枚举。
  parseRecoverResult(response.text);
  return {
    message:
      '如果账号和邮箱匹配，官方会发送找回邮件。请到邮箱查看，或直接到文库8 官网操作。',
  };
}

export async function verifyWenku8ShelfAccess(
  cookies: Wenku8CookieJar,
): Promise<void> {
  await wenku8Html('/modules/article/bookcase.php', {
    cookies,
    requireLogin: true,
    referer: 'https://www.wenku8.cc/index.php',
  });
}

/** 供后续用户绑定使用；服务账号登录后也用它验证书架权限。 */
export async function loginAndVerifyWenku8(
  userId: number,
  flowId: string,
  username: string,
  password: string,
  checkcode: string,
): Promise<Wenku8LoginOutcome> {
  const outcome = await submitWenku8Login(
    userId,
    flowId,
    username,
    password,
    checkcode,
    'login',
  );
  await verifyWenku8ShelfAccess(outcome.cookies);
  return outcome;
}

export interface Wenku8PublicLink {
  status: 'none' | 'linked' | 'needs_relogin';
  username: string;
  linkedAt: number | null;
  upstreamUserId: string;
  writeback: boolean;
  credentialsSaved: boolean;
}

export function wenku8LinkInfo(
  db: DatabaseSync,
  userId: number,
): Wenku8PublicLink {
  const link = getWenku8Link(db, userId);
  return {
    status: link?.status ?? 'none',
    username: link?.username ?? '',
    linkedAt: link?.updated_at ?? null,
    upstreamUserId: link?.upstream_user_id ?? '',
    writeback: link?.writeback === 1,
    credentialsSaved: credentialsSaved(db, userId, 'wenku8'),
  };
}

export function linkWenku8Account(
  db: DatabaseSync,
  userId: number,
  outcome: Wenku8LoginOutcome,
  password: string,
  savePassword: boolean,
): Wenku8LinkRow {
  const existing = findWenku8LinkByUpstreamId(
    db,
    outcome.user.uid,
  );
  if (existing && existing.user_id !== userId) {
    throw new Wenku8Error(
      'wenku8_already_linked',
      '这个文库8 账号已经绑定到其他本站账号',
      409,
    );
  }
  const previous = getWenku8Link(db, userId);
  if (previous && previous.upstream_user_id !== outcome.user.uid) {
    deleteWenku8ShelfCache(db, userId);
    removeUpstreamCredentials(db, userId, 'wenku8');
  }
  upsertWenku8Link(db, {
    userId,
    cookiesEnc: encryptJson(outcome.cookies, `wenku8-link:${userId}`),
    upstreamUserId: outcome.user.uid,
    username: outcome.user.username,
  });
  if (savePassword) {
    saveUpstreamCredentials(
      db,
      userId,
      'wenku8',
      outcome.user.username,
      password,
    );
  } else {
    removeUpstreamCredentials(db, userId, 'wenku8');
  }
  const link = getWenku8Link(db, userId);
  if (!link) {
    throw new Wenku8Error('link_failed', '文库8 绑定保存失败', 500);
  }
  return link;
}

export function unlinkWenku8Account(
  db: DatabaseSync,
  userId: number,
): void {
  deleteWenku8Link(db, userId);
  deleteWenku8ShelfCache(db, userId);
  removeUpstreamCredentials(db, userId, 'wenku8');
}

export function readWenku8UserCookies(
  db: DatabaseSync,
  userId: number,
): Wenku8CookieJar {
  const link = getWenku8Link(db, userId);
  if (!link) {
    throw new Wenku8Error(
      'wenku8_not_linked',
      '请先绑定文库8 账号',
      409,
    );
  }
  if (link.status !== 'linked') {
    throw new Wenku8Error(
      'relogin_required',
      '文库8 登录状态已失效，请重新绑定',
      409,
    );
  }
  try {
    const cookies = decryptJson<Wenku8CookieJar>(
      link.cookies_enc,
      `wenku8-link:${userId}`,
    );
    if (!cookies || typeof cookies !== 'object') {
      throw new Error('invalid cookies');
    }
    return cookies;
  } catch {
    setWenku8LinkStatus(db, userId, 'needs_relogin');
    throw new Wenku8Error(
      'relogin_required',
      '文库8 登录数据损坏，请重新绑定',
      409,
    );
  }
}

export async function refreshWenku8Shelf(
  db: DatabaseSync,
  userId: number,
): Promise<Wenku8ShelfItem[]> {
  const cookies = readWenku8UserCookies(db, userId);
  const results = await Promise.allSettled(
    [0, 1, 2, 3, 4, 5].map(async (classId) => {
      const result = await wenku8Html(
        `/modules/article/bookcase.php?classid=${classId}`,
        {
          cookies,
          requireLogin: true,
          referer: 'https://www.wenku8.cc/index.php',
        },
      );
      return parseShelf(result.text, classId);
    }),
  );
  const merged = new Map<number, Wenku8ShelfItem>();
  let firstError: unknown = null;
  let fulfilled = 0;
  for (const result of results) {
    if (result.status === 'fulfilled') {
      fulfilled += 1;
      for (const item of result.value) {
        if (!merged.has(item.aid)) merged.set(item.aid, item);
      }
    } else if (!firstError) {
      firstError = result.reason;
    }
  }
  if (!fulfilled) {
    if (
      firstError instanceof Wenku8Error &&
      firstError.code === 'relogin_required'
    ) {
      setWenku8LinkStatus(db, userId, 'needs_relogin');
    }
    throw (
      firstError ??
      new Wenku8Error('upstream_unavailable', '文库8 书架加载失败')
    );
  }
  const items = [...merged.values()];
  replaceWenku8ShelfCache(db, userId, items);
  return items;
}

export function listWenku8Shelf(
  db: DatabaseSync,
  userId: number,
): Wenku8ShelfItem[] {
  return listWenku8ShelfCache(db, userId);
}

const SHELF_TOMBSTONE_MS = 30 * 24 * 60 * 60 * 1000;

function projectShelfKey(aid: number): string {
  return `lightnovel:${aid}`;
}

/** 导入官方书架到本站账号云端书架；只读官方，不修改官方数据。 */
export async function importWenku8ShelfToProject(
  db: DatabaseSync,
  userId: number,
): Promise<{
  items: Wenku8ShelfItem[];
  imported: number;
  skipped: number;
}> {
  const items = await refreshWenku8Shelf(db, userId);
  const importable = items.slice(0, COLLECTION_CAPS.shelf);
  const now = Date.now();
  let imported = 0;
  let skipped = items.length - importable.length;
  withTransaction(db, () => {
    for (const item of importable) {
      const key = projectShelfKey(item.aid);
      const existing = findCollectionItem(db, userId, 'shelf', key);
      if (
        existing?.deleted === 1 &&
        existing.deleted_at &&
        now - existing.deleted_at < SHELF_TOMBSTONE_MS
      ) {
        skipped += 1;
        continue;
      }
      const addedAt = now + imported;
      const changed = applyCollectionChange(db, userId, {
        kind: 'shelf',
        key,
        updatedAt: addedAt,
        deleted: false,
        payload: {
          mediaType: 'lightnovel',
          id: String(item.aid),
          title: item.title,
          author: item.author,
          cover: item.cover,
          category: '',
          addedAt,
        },
      });
      if (changed) imported += 1;
      else skipped += 1;
    }
  });
  return { items, imported, skipped };
}

/** 管理官方云端：删官方书架，同时删本站云端并留墓碑，导入时不会复活。 */
export async function removeWenku8OfficialShelfItem(
  db: DatabaseSync,
  userId: number,
  aid: number,
): Promise<{ removed: boolean }> {
  const cookies = readWenku8UserCookies(db, userId);
  let item = getWenku8ShelfCacheItem(db, userId, aid);
  if (!item) {
    await refreshWenku8Shelf(db, userId);
    item = getWenku8ShelfCacheItem(db, userId, aid);
  }
  if (!item) {
    throw new Wenku8Error(
      'not_in_official_shelf',
      '文库8 官方书架里没有这本书',
      404,
    );
  }
  const referer = 'https://www.wenku8.cc/modules/article/bookcase.php';
  try {
    await wenku8Html(
      `/modules/article/bookcase.php?delid=${item.bid}`,
      { cookies, requireLogin: true, referer },
    );
  } catch (error) {
    if (error instanceof Wenku8Error && error.code === 'relogin_required') {
      setWenku8LinkStatus(db, userId, 'needs_relogin');
    }
    throw error;
  }
  deleteWenku8ShelfCacheItem(db, userId, aid);
  applyCollectionChange(db, userId, {
    kind: 'shelf',
    key: projectShelfKey(aid),
    updatedAt: Date.now(),
    deleted: true,
    payload: null,
  });
  await refreshWenku8Shelf(db, userId).catch(() => undefined);
  return { removed: true };
}

export function setWenku8Writeback(
  db: DatabaseSync,
  userId: number,
  writeback: boolean,
): void {
  const link = getWenku8Link(db, userId);
  if (!link) {
    throw new Wenku8Error(
      'wenku8_not_linked',
      '请先绑定文库8 账号',
      409,
    );
  }
  updateWenku8Writeback(db, userId, writeback);
}

export async function writebackWenku8Shelf(
  db: DatabaseSync,
  userId: number,
  input: { action: 'add' | 'remove' | 'bookmark'; aid: number; cid?: number },
): Promise<'ok' | 'skipped'> {
  const link = getWenku8Link(db, userId);
  if (!link) {
    throw new Wenku8Error(
      'wenku8_not_linked',
      '请先绑定文库8 账号',
      409,
    );
  }
  if (link.writeback !== 1) return 'skipped';
  const cookies = readWenku8UserCookies(db, userId);
  const referer = 'https://www.wenku8.cc/modules/article/bookcase.php';
  try {
    if (input.action === 'add') {
      await wenku8Html(
        `/modules/article/addbookcase.php?bid=${input.aid}`,
        { cookies, requireLogin: true, referer },
      );
    } else if (input.action === 'remove') {
      let item = getWenku8ShelfCacheItem(db, userId, input.aid);
      if (!item) {
        await refreshWenku8Shelf(db, userId);
        item = getWenku8ShelfCacheItem(db, userId, input.aid);
      }
      if (item) {
        await wenku8Html(
          `/modules/article/bookcase.php?delid=${item.bid}`,
          { cookies, requireLogin: true, referer },
        );
      }
    } else {
      if (!input.cid) {
        throw new Wenku8Error(
          'invalid_bookmark',
          '缺少章节编号',
          400,
        );
      }
      const item = getWenku8ShelfCacheItem(db, userId, input.aid);
      if (!item) return 'skipped';
      await wenku8Html(
        `/modules/article/addbookcase.php?bid=${input.aid}&cid=${input.cid}`,
        { cookies, requireLogin: true, referer },
      );
    }
    await refreshWenku8Shelf(db, userId).catch(() => undefined);
    return 'ok';
  } catch (error) {
    if (error instanceof Wenku8Error && error.code === 'relogin_required') {
      setWenku8LinkStatus(db, userId, 'needs_relogin');
    }
    throw error;
  }
}
