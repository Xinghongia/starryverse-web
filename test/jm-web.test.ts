import { afterEach, describe, expect, it } from 'vitest';
import {
  confirmMessage,
  hasSignupForm,
  isCloudflareChallenge,
  parseEmailWhitelist,
  parseToastrMessages,
  registrationMessage,
} from '../server/jm/web-html.js';
import {
  cookieHeader,
  createJmWebFlow,
  getJmWebFlow,
  mergeSetCookies,
  resetJmWebFlowsForTests,
  updateJmWebFlowCookies,
} from '../server/jm/web-flows.js';

afterEach(() => {
  resetJmWebFlowsForTests();
});

describe('JM 官网 HTML 解析', () => {
  it('读取邮箱白名单', () => {
    const html = `<script>
      var emailWhitelist = [
        "gmail.com",
        "@qq.com",
        "gmail.com"
      ];
    </script>`;
    expect(parseEmailWhitelist(html)).toEqual(['gmail.com', 'qq.com']);
  });

  it('读取 toastr 错误和成功消息', () => {
    const html = `
      <script>toastr['error']("验证代码无效!")</script>
      <script>toastr["success"]('注册成功，请查收邮件')</script>
    `;
    expect(parseToastrMessages(html)).toEqual({
      errors: ['验证代码无效!'],
      successes: ['注册成功，请查收邮件'],
    });
  });

  it('识别 Cloudflare 挑战页和注册表单', () => {
    expect(
      isCloudflareChallenge(403, '<title>Just a moment...</title>'),
    ).toBe(true);
    expect(isCloudflareChallenge(200, 'normal page')).toBe(false);
    expect(hasSignupForm('<form id="signup_form"></form>')).toBe(true);
    expect(hasSignupForm('<form id="login_form"></form>')).toBe(false);
  });

  it('注册结果优先返回官方错误，没有错误时按成功处理', () => {
    expect(
      registrationMessage(
        `<form id="signup_form"></form>
         <script>toastr['error']("验证代码无效!")</script>`,
        200,
      ),
    ).toEqual({ ok: false, message: '验证代码无效!' });

    expect(
      registrationMessage(
        `<script>toastr['success']("注册成功")</script>`,
        200,
      ),
    ).toEqual({ ok: true, message: '注册成功' });

    expect(registrationMessage('', 302)).toEqual({
      ok: true,
      message: '注册请求已提交，请去邮箱确认',
    });

    expect(
      registrationMessage('<form id="signup_form"></form>', 200),
    ).toEqual({
      ok: false,
      message: '注册没有成功，请检查填写内容或验证码',
    });
  });

  it('邮箱验证码/重发结果优先返回官方错误，没有错误按成功处理', () => {
    expect(
      confirmMessage(
        `<script>toastr['error']("无效的确认ID和/或代码!")</script>`,
        200,
      ),
    ).toEqual({ ok: false, message: '无效的确认ID和/或代码!' });

    expect(
      confirmMessage(
        `<script>toastr['error']("帳號或密碼錯誤_2")</script>`,
        200,
      ),
    ).toEqual({ ok: false, message: '帳號或密碼錯誤_2' });

    expect(
      confirmMessage(`<script>toastr['success']("信箱驗證成功")</script>`, 200),
    ).toEqual({ ok: true, message: '信箱驗證成功' });

    expect(confirmMessage('<html></html>', 200)).toEqual({
      ok: true,
      message: '官方已处理请求',
    });
    expect(confirmMessage('', 302)).toEqual({
      ok: true,
      message: '官方已处理请求',
    });
  });
});

describe('JM 官网注册 flow', () => {
  it('只允许创建者读取，且单用户最多保留三个', () => {
    const flows = Array.from({ length: 4 }, () =>
      createJmWebFlow({
        userId: 7,
        cookies: { AVS: 'abc' },
        emailWhitelist: ['gmail.com'],
      }),
    );
    expect(getJmWebFlow(flows[0]!.id, 7)).toBeNull();
    expect(getJmWebFlow(flows[3]!.id, 7)?.emailWhitelist).toEqual([
      'gmail.com',
    ]);
    expect(getJmWebFlow(flows[3]!.id, 8)).toBeNull();
  });

  it('过期后取不到，Cookie 可合并和刷新', () => {
    const flow = createJmWebFlow({
      userId: 1,
      cookies: {},
      emailWhitelist: [],
    });
    mergeSetCookies(flow.cookies, [
      'AVS=token; Path=/; HttpOnly',
      'drop=1; Max-Age=0',
    ]);
    expect(cookieHeader(flow.cookies)).toBe('AVS=token');
    updateJmWebFlowCookies(flow, ['ipcountry=CN']);
    expect(flow.cookies).toMatchObject({ AVS: 'token', ipcountry: 'CN' });

    flow.expiresAt = Date.now() - 1;
    expect(getJmWebFlow(flow.id, 1)).toBeNull();
  });
});
