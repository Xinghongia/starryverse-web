import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import { writeAudit } from '../audit.js';
import {
  ApiError,
  assertCsrf,
  assertSameOrigin,
  getClientIp,
  getUserAgent,
  readBody,
  type SessionContext,
} from '../api/http.js';
import { consumeRateLimit } from '../auth/rate-limit.js';
import { methodNotAllowed, sendJson } from '../http/respond.js';
import {
  JM_WEB_BASE,
  JM_WEB_ENABLED,
  JM_WEB_TIMEOUT_MS,
  JM_WEB_UA,
} from './config.js';
import {
  cookieHeader,
  createJmWebFlow,
  deleteJmWebFlow,
  getJmWebFlow,
  mergeSetCookies,
  type JmWebCookieJar,
} from './web-flows.js';
import {
  confirmMessage,
  hasSignupForm,
  isCloudflareChallenge,
  parseEmailWhitelist,
  registrationMessage,
} from './web-html.js';
import { upstreamFetch } from '../net/outbound.js';

const MAX_HTML_BYTES = 256 * 1024;
const MAX_CAPTCHA_BYTES = 512 * 1024;

interface WebResponse {
  status: number;
  headers: Headers;
  body: Buffer;
  text: string;
  setCookies: string[];
}

function setCookiesFrom(headers: Headers): string[] {
  const read = (headers as Headers & { getSetCookie?: () => string[] })
    .getSetCookie;
  if (typeof read === 'function') return read.call(headers);
  const raw = headers.get('set-cookie');
  return raw ? [raw] : [];
}

function text(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function validEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) && value.length <= 200;
}

function rateLimitOrThrow(
  key: string,
  limit: number,
  windowMs: number,
  message: string,
): void {
  const result = consumeRateLimit(key, limit, windowMs);
  if (result.allowed) return;
  throw new ApiError(
    429,
    'too_many_requests',
    `${message}（${result.retryAfter} 秒后重试）`,
    result.retryAfter,
  );
}

async function webFetch(
  pathname: string,
  options: {
    method?: 'GET' | 'POST';
    cookies?: JmWebCookieJar;
    form?: URLSearchParams;
    accept?: string;
    referer?: string;
    redirect?: 'follow' | 'manual' | 'error';
    maxBytes?: number;
  } = {},
): Promise<WebResponse> {
  if (!JM_WEB_ENABLED) {
    throw new ApiError(404, 'jm_web_disabled', 'JM 官网注册暂未开启');
  }
  if (!JM_WEB_BASE) {
    throw new ApiError(
      503,
      'jm_web_not_configured',
      '管理员还没有配置 JM 官网地址（JM_WEB_BASE）',
    );
  }
  const url = new URL(pathname, `${JM_WEB_BASE}/`);
  if (url.origin !== JM_WEB_BASE) {
    throw new ApiError(400, 'invalid_url', 'JM 官网地址不正确');
  }
  const headers = new Headers({
    'user-agent': JM_WEB_UA,
    accept:
      options.accept ??
      'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'accept-language': 'zh-CN,zh;q=0.9,en;q=0.8',
  });
  if (options.cookies && Object.keys(options.cookies).length > 0) {
    headers.set('cookie', cookieHeader(options.cookies));
  }
  if (options.referer) headers.set('referer', options.referer);
  if (options.method === 'POST') headers.set('origin', JM_WEB_BASE);
  if (options.form) {
    headers.set('content-type', 'application/x-www-form-urlencoded');
  }

  let response: Response;
  try {
    response = await upstreamFetch(
      url,
      {
        method: options.method ?? 'GET',
        headers,
        body: options.form,
        redirect: options.redirect ?? 'follow',
        signal: AbortSignal.timeout(JM_WEB_TIMEOUT_MS),
      },
      'jm',
    );
  } catch {
    throw new ApiError(
      502,
      'jm_web_unavailable',
      'JM 官网连接失败，请稍后再试或换线路',
    );
  }

  const maxBytes = options.maxBytes ?? MAX_HTML_BYTES;
  const declared = Number(response.headers.get('content-length') ?? '');
  if (Number.isFinite(declared) && declared > maxBytes) {
    await response.body?.cancel().catch(() => undefined);
    throw new ApiError(502, 'jm_web_unavailable', 'JM 官网返回内容过大');
  }
  let body: Buffer;
  try {
    body = Buffer.from(await response.arrayBuffer());
  } catch {
    throw new ApiError(502, 'jm_web_unavailable', 'JM 官网响应读取失败');
  }
  if (body.length > maxBytes) {
    throw new ApiError(502, 'jm_web_unavailable', 'JM 官网返回内容过大');
  }
  const textBody = options.accept?.startsWith('image/')
    ? ''
    : body.toString('utf8');
  if (isCloudflareChallenge(response.status, textBody)) {
    throw new ApiError(
      502,
      'jm_web_unavailable',
      'JM 官网要求人机验证，请稍后再试或换线路',
    );
  }
  if (
    (options.method ?? 'GET') === 'GET' &&
    (response.status < 200 || response.status >= 400)
  ) {
    throw new ApiError(
      502,
      'jm_web_unavailable',
      `JM 官网暂时无法访问（HTTP ${response.status}）`,
    );
  }
  return {
    status: response.status,
    headers: response.headers,
    body,
    text: textBody,
    setCookies: setCookiesFrom(response.headers),
  };
}

async function fetchCaptcha(
  cookies: JmWebCookieJar,
): Promise<{ dataUrl: string }> {
  const response = await webFetch('/captcha', {
    cookies,
    accept: 'image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8',
    maxBytes: MAX_CAPTCHA_BYTES,
  });
  mergeSetCookies(cookies, response.setCookies);
  const contentType = (response.headers.get('content-type') ?? '')
    .split(';', 1)[0]
    .trim()
    .toLowerCase();
  if (!contentType.startsWith('image/') || response.body.length === 0) {
    throw new ApiError(
      502,
      'jm_web_unavailable',
      'JM 官网没有返回验证码图片',
    );
  }
  return {
    dataUrl: `data:${contentType};base64,${response.body.toString('base64')}`,
  };
}

async function startRegistration(
  req: IncomingMessage,
  res: ServerResponse,
  db: DatabaseSync,
  session: SessionContext,
): Promise<void> {
  assertSameOrigin(req);
  assertCsrf(req, session.session);
  const ip = getClientIp(req);
  rateLimitOrThrow(
    `jm:web:start:user:${session.user.id}`,
    10,
    60 * 60 * 1000,
    '注册验证码获取太频繁',
  );
  rateLimitOrThrow(
    `jm:web:start:ip:${ip}`,
    20,
    60 * 60 * 1000,
    '注册验证码获取太频繁',
  );

  const cookies: JmWebCookieJar = {};
  const signup = await webFetch('/signup', { cookies });
  mergeSetCookies(cookies, signup.setCookies);
  if (!hasSignupForm(signup.text)) {
    throw new ApiError(
      502,
      'jm_web_unavailable',
      'JM 官网注册页结构变了，请稍后再试或换线路',
    );
  }
  const emailWhitelist = parseEmailWhitelist(signup.text);
  const captcha = await fetchCaptcha(cookies);
  const flow = createJmWebFlow({
    userId: session.user.id,
    cookies,
    emailWhitelist,
  });
  writeAudit(db, {
    actorUserId: session.user.id,
    actorUsername: session.user.username,
    action: 'jm.web_register_start',
    targetType: 'jm_web',
    targetId: '',
    ip,
    userAgent: getUserAgent(req),
    metadata: { ok: true },
  });
  sendJson(res, 200, {
    flowId: flow.id,
    captchaDataUrl: captcha.dataUrl,
    emailWhitelist: flow.emailWhitelist,
    expiresAt: flow.expiresAt,
  });
}

async function refreshCaptcha(
  req: IncomingMessage,
  res: ServerResponse,
  session: SessionContext,
): Promise<void> {
  assertSameOrigin(req);
  assertCsrf(req, session.session);
  rateLimitOrThrow(
    `jm:web:captcha:user:${session.user.id}`,
    60,
    60 * 60 * 1000,
    '刷新验证码太频繁',
  );
  const body = await readBody(req, 8 * 1024);
  const flowId = text(body.flowId, 128);
  const flow = getJmWebFlow(flowId, session.user.id);
  if (!flow) {
    throw new ApiError(410, 'jm_web_flow_expired', '验证码已过期，请重新获取');
  }
  const captcha = await fetchCaptcha(flow.cookies);
  sendJson(res, 200, {
    flowId: flow.id,
    captchaDataUrl: captcha.dataUrl,
    emailWhitelist: flow.emailWhitelist,
    expiresAt: flow.expiresAt,
  });
}

async function submitRegistration(
  req: IncomingMessage,
  res: ServerResponse,
  db: DatabaseSync,
  session: SessionContext,
): Promise<void> {
  assertSameOrigin(req);
  assertCsrf(req, session.session);
  const ip = getClientIp(req);
  rateLimitOrThrow(
    `jm:web:submit:user:${session.user.id}`,
    5,
    10 * 60 * 1000,
    '注册提交太频繁',
  );
  rateLimitOrThrow(
    `jm:web:submit:ip:${ip}`,
    10,
    10 * 60 * 1000,
    '注册提交太频繁',
  );

  const body = await readBody(req, 16 * 1024);
  const flowId = text(body.flowId, 128);
  const username = text(body.username, 80);
  const password = typeof body.password === 'string' ? body.password : '';
  const passwordConfirm =
    typeof body.passwordConfirm === 'string' ? body.passwordConfirm : '';
  const email = text(body.email, 200).toLowerCase();
  const inviteCode = text(body.inviteCode, 80);
  const verification = text(body.verification, 20);
  const gender = body.gender === 'Female' ? 'Female' : body.gender === 'Male' ? 'Male' : '';
  const age = body.age === true;
  const terms = body.terms === true;

  if (!username || !password || !passwordConfirm) {
    throw new ApiError(400, 'missing_credentials', '请填写用户名和密码');
  }
  if (username.length > 80 || password.length > 200) {
    throw new ApiError(400, 'invalid_credentials', '用户名或密码过长');
  }
  if (password !== passwordConfirm) {
    throw new ApiError(400, 'password_mismatch', '两次输入的密码不一致');
  }
  if (!validEmail(email)) {
    throw new ApiError(400, 'invalid_email', '请输入正确的邮箱');
  }
  if (!verification) {
    throw new ApiError(400, 'missing_captcha', '请输入图片中的验证码');
  }
  if (!gender) {
    throw new ApiError(400, 'missing_gender', '请选择性别');
  }
  if (!age || !terms) {
    throw new ApiError(400, 'missing_consent', '请勾选已满 18 岁并同意使用条款');
  }

  const flow = getJmWebFlow(flowId, session.user.id);
  if (!flow) {
    throw new ApiError(410, 'jm_web_flow_expired', '验证码已过期，请重新获取');
  }
  const form = new URLSearchParams({
    username,
    password,
    password_confirm: passwordConfirm,
    email,
    uicode: inviteCode,
    verification,
    gender,
    age: 'on',
    terms: 'on',
    submit_signup: '1',
  });
  const response = await webFetch('/signup', {
    method: 'POST',
    cookies: flow.cookies,
    form,
    referer: `${JM_WEB_BASE}/signup`,
    redirect: 'manual',
  });
  deleteJmWebFlow(flow.id, session.user.id);
  if (response.status >= 400) {
    throw new ApiError(
      502,
      'jm_web_unavailable',
      `JM 官网注册失败（HTTP ${response.status}）`,
    );
  }
  const result = registrationMessage(response.text, response.status);
  if (!result.ok) {
    throw new ApiError(400, 'jm_web_register_failed', result.message);
  }
  writeAudit(db, {
    actorUserId: session.user.id,
    actorUsername: session.user.username,
    action: 'jm.web_register_submit',
    targetType: 'jm_web',
    targetId: '',
    ip,
    userAgent: getUserAgent(req),
    metadata: { ok: true },
  });
  sendJson(res, 200, {
    ok: true,
    message:
      '注册请求已提交，请去邮箱查看确认邮件，把邮件里的验证码填到「邮箱验证」里激活账号。',
  });
}

async function submitLost(
  req: IncomingMessage,
  res: ServerResponse,
  db: DatabaseSync,
  session: SessionContext,
): Promise<void> {
  assertSameOrigin(req);
  assertCsrf(req, session.session);
  const ip = getClientIp(req);
  rateLimitOrThrow(
    `jm:web:lost:user:${session.user.id}`,
    3,
    60 * 60 * 1000,
    '找回密码请求太频繁',
  );
  rateLimitOrThrow(
    `jm:web:lost:ip:${ip}`,
    5,
    60 * 60 * 1000,
    '找回密码请求太频繁',
  );
  const body = await readBody(req, 8 * 1024);
  const email = text(body.email, 200).toLowerCase();
  if (!validEmail(email)) {
    throw new ApiError(400, 'invalid_email', '请输入正确的邮箱');
  }

  const cookies: JmWebCookieJar = {};
  const page = await webFetch('/lost', { cookies });
  mergeSetCookies(cookies, page.setCookies);
  const form = new URLSearchParams({ email, submit_lost: '1' });
  const response = await webFetch('/lost', {
    method: 'POST',
    cookies,
    form,
    referer: `${JM_WEB_BASE}/lost`,
    redirect: 'manual',
  });
  if (response.status >= 400) {
    throw new ApiError(
      502,
      'jm_web_unavailable',
      `JM 官网找回密码失败（HTTP ${response.status}）`,
    );
  }
  writeAudit(db, {
    actorUserId: session.user.id,
    actorUsername: session.user.username,
    action: 'jm.web_recover',
    targetType: 'jm_web',
    targetId: '',
    ip,
    userAgent: getUserAgent(req),
    metadata: { ok: true },
  });
  sendJson(res, 200, {
    ok: true,
    message:
      '如果这个邮箱已注册，JM 官方会发送找回邮件，请检查收件箱和垃圾箱。',
  });
}

async function verifyEmail(
  req: IncomingMessage,
  res: ServerResponse,
  db: DatabaseSync,
  session: SessionContext,
): Promise<void> {
  assertSameOrigin(req);
  assertCsrf(req, session.session);
  const ip = getClientIp(req);
  rateLimitOrThrow(
    `jm:web:verify:user:${session.user.id}`,
    10,
    10 * 60 * 1000,
    '邮箱验证太频繁',
  );
  rateLimitOrThrow(
    `jm:web:verify:ip:${ip}`,
    20,
    10 * 60 * 1000,
    '邮箱验证太频繁',
  );
  const body = await readBody(req, 8 * 1024);
  const username = text(body.username, 80);
  const numcode = text(body.numcode, 40);
  if (!username) {
    throw new ApiError(400, 'missing_username', '请输入 JM 用户名');
  }
  if (!numcode) {
    throw new ApiError(400, 'missing_numcode', '请输入邮件里的验证码');
  }

  const cookies: JmWebCookieJar = {};
  const page = await webFetch('/confirm', { cookies });
  mergeSetCookies(cookies, page.setCookies);
  const form = new URLSearchParams({
    submit_action: 'verify',
    username,
    numcode,
    submit_confirm: '验证信箱',
  });
  const response = await webFetch('/confirm', {
    method: 'POST',
    cookies,
    form,
    referer: `${JM_WEB_BASE}/confirm`,
    redirect: 'manual',
  });
  if (response.status >= 400) {
    throw new ApiError(
      502,
      'jm_web_unavailable',
      `JM 官网邮箱验证失败（HTTP ${response.status}）`,
    );
  }
  const result = confirmMessage(response.text, response.status);
  if (!result.ok) {
    throw new ApiError(400, 'jm_web_confirm_failed', result.message);
  }
  writeAudit(db, {
    actorUserId: session.user.id,
    actorUsername: session.user.username,
    action: 'jm.web_confirm_verify',
    targetType: 'jm_web',
    targetId: '',
    ip,
    userAgent: getUserAgent(req),
    metadata: { ok: true },
  });
  sendJson(res, 200, {
    ok: true,
    message: '邮箱验证成功，现在可以回登录页用新账号登录了。',
  });
}

async function resendConfirmation(
  req: IncomingMessage,
  res: ServerResponse,
  db: DatabaseSync,
  session: SessionContext,
): Promise<void> {
  assertSameOrigin(req);
  assertCsrf(req, session.session);
  const ip = getClientIp(req);
  rateLimitOrThrow(
    `jm:web:resend:user:${session.user.id}`,
    3,
    60 * 60 * 1000,
    '重发确认邮件太频繁',
  );
  rateLimitOrThrow(
    `jm:web:resend:ip:${ip}`,
    5,
    60 * 60 * 1000,
    '重发确认邮件太频繁',
  );
  const body = await readBody(req, 8 * 1024);
  const username = text(body.username, 80);
  const password = typeof body.password === 'string' ? body.password : '';
  if (!username || !password) {
    throw new ApiError(400, 'missing_credentials', '请输入 JM 用户名和密码');
  }
  if (password.length > 200) {
    throw new ApiError(400, 'invalid_credentials', '密码过长');
  }

  const cookies: JmWebCookieJar = {};
  const page = await webFetch('/confirm', { cookies });
  mergeSetCookies(cookies, page.setCookies);
  const form = new URLSearchParams({
    submit_action: 'resend',
    username,
    password,
    submit_confirm: '发送邮件',
  });
  const response = await webFetch('/confirm', {
    method: 'POST',
    cookies,
    form,
    referer: `${JM_WEB_BASE}/confirm`,
    redirect: 'manual',
  });
  if (response.status >= 400) {
    throw new ApiError(
      502,
      'jm_web_unavailable',
      `JM 官网重发确认邮件失败（HTTP ${response.status}）`,
    );
  }
  const result = confirmMessage(response.text, response.status);
  if (!result.ok) {
    throw new ApiError(400, 'jm_web_confirm_failed', result.message);
  }
  writeAudit(db, {
    actorUserId: session.user.id,
    actorUsername: session.user.username,
    action: 'jm.web_confirm_resend',
    targetType: 'jm_web',
    targetId: '',
    ip,
    userAgent: getUserAgent(req),
    metadata: { ok: true },
  });
  sendJson(res, 200, {
    ok: true,
    message: '如果账号信息正确，官方已重新发送确认邮件；请检查收件箱和垃圾箱。',
  });
}

async function closeFlow(
  req: IncomingMessage,
  res: ServerResponse,
  session: SessionContext,
): Promise<void> {
  assertSameOrigin(req);
  assertCsrf(req, session.session);
  const body = await readBody(req, 8 * 1024);
  const flowId = text(body.flowId, 128);
  if (flowId) deleteJmWebFlow(flowId, session.user.id);
  sendJson(res, 200, { ok: true });
}

export async function handleJmWebRoute(
  req: IncomingMessage,
  res: ServerResponse,
  db: DatabaseSync,
  session: SessionContext,
  route: string,
): Promise<void> {
  const method = (req.method ?? 'GET').toUpperCase();
  if (route === '/web/register/start') {
    if (method !== 'POST') return methodNotAllowed(res, 'POST');
    await startRegistration(req, res, db, session);
    return;
  }
  if (route === '/web/register/captcha') {
    if (method !== 'POST') return methodNotAllowed(res, 'POST');
    await refreshCaptcha(req, res, session);
    return;
  }
  if (route === '/web/register/submit') {
    if (method !== 'POST') return methodNotAllowed(res, 'POST');
    await submitRegistration(req, res, db, session);
    return;
  }
  if (route === '/web/lost/submit') {
    if (method !== 'POST') return methodNotAllowed(res, 'POST');
    await submitLost(req, res, db, session);
    return;
  }
  if (route === '/web/confirm/verify') {
    if (method !== 'POST') return methodNotAllowed(res, 'POST');
    await verifyEmail(req, res, db, session);
    return;
  }
  if (route === '/web/confirm/resend') {
    if (method !== 'POST') return methodNotAllowed(res, 'POST');
    await resendConfirmation(req, res, db, session);
    return;
  }
  if (route === '/web/flow/close') {
    if (method !== 'POST') return methodNotAllowed(res, 'POST');
    await closeFlow(req, res, session);
    return;
  }
  throw new ApiError(404, 'not_found', '接口不存在');
}
