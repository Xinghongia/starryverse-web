export interface ToastrMessages {
  errors: string[];
  successes: string[];
}

export function decodeHtmlEntities(value: string): string {
  return value
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ');
}

/** 注册页里的 `var emailWhitelist = ["gmail.com", "qq.com"];`。 */
export function parseEmailWhitelist(html: string): string[] {
  const block = /var\s+emailWhitelist\s*=\s*\[([\s\S]*?)\]\s*;/i.exec(html);
  if (!block) return [];
  const values = [...(block[1] ?? '').matchAll(/["']([^"']+)["']/g)]
    .map((match) =>
      (match[1] ?? '').trim().toLowerCase().replace(/^@/, ''),
    )
    .filter(Boolean);
  return [...new Set(values)].slice(0, 20);
}

function extractToastr(html: string, kind: 'error' | 'success'): string[] {
  const patterns = [
    new RegExp(
      `toastr\\s*\\[\\s*['"]${kind}['"]\\s*\\]\\s*\\(\\s*(['"])([\\s\\S]*?)\\1\\s*\\)`,
      'gi',
    ),
    new RegExp(
      `toastr\\s*\\.\\s*${kind}\\s*\\(\\s*(['"])([\\s\\S]*?)\\1\\s*\\)`,
      'gi',
    ),
  ];
  const messages: string[] = [];
  for (const pattern of patterns) {
    for (const match of html.matchAll(pattern)) {
      const message = decodeHtmlEntities(match[2] ?? '').trim();
      if (message && !messages.includes(message)) messages.push(message);
      if (messages.length >= 5) return messages;
    }
  }
  return messages;
}

export function parseToastrMessages(html: string): ToastrMessages {
  return {
    errors: extractToastr(html, 'error'),
    successes: extractToastr(html, 'success'),
  };
}

export function isCloudflareChallenge(status: number, html: string): boolean {
  if (status !== 403 && status !== 503) return false;
  return /cf-chl|Just a moment|Attention Required|Cloudflare|challenge-platform/i.test(
    html,
  );
}

export function hasSignupForm(html: string): boolean {
  return (
    html.includes('id="signup_form"') ||
    html.includes('name="signup_form"')
  );
}

export interface JmWebFormResult {
  ok: boolean;
  message: string;
}

/** `/confirm` 的验证码激活/重发结果：失败一定有 toastr 错误，没有错误按成功处理。 */
export function confirmMessage(
  html: string,
  status: number,
): JmWebFormResult {
  if (status >= 300 && status < 400) {
    return { ok: true, message: '官方已处理请求' };
  }
  const { errors, successes } = parseToastrMessages(html);
  if (errors.length) return { ok: false, message: errors[0]! };
  if (successes.length) return { ok: true, message: successes[0]! };
  return { ok: true, message: '官方已处理请求' };
}

export function registrationMessage(
  html: string,
  status: number,
): JmWebFormResult {
  if (status >= 300 && status < 400) {
    return { ok: true, message: '注册请求已提交，请去邮箱确认' };
  }
  const { errors, successes } = parseToastrMessages(html);
  if (errors.length) return { ok: false, message: errors[0]! };
  if (successes.length) {
    return { ok: true, message: successes[0]! };
  }
  if (
    /注册成功|註冊成功|确认邮件|確認信|認證信|check your email|已发送|已發送/i.test(
      html,
    )
  ) {
    return { ok: true, message: '注册请求已提交，请去邮箱确认' };
  }
  if (hasSignupForm(html)) {
    return {
      ok: false,
      message: '注册没有成功，请检查填写内容或验证码',
    };
  }
  return { ok: true, message: '注册请求已提交，请去邮箱确认' };
}
