import { describe, expect, it } from 'vitest';
import {
  cookieHeader,
  mergeSetCookies,
  parseCookieString,
} from '../server/wenku8/client';
import {
  isKnownWenku8ImageHost,
  normalizeWenku8Base,
} from '../server/wenku8/config';
import {
  createWenku8Flow,
  deleteWenku8Flow,
  getWenku8Flow,
  resetWenku8FlowsForTests,
} from '../server/wenku8/flows';

describe('文库8 Cookie 与域名', () => {
  it('解析和合并 Cookie', () => {
    const cookies = parseCookieString('PHPSESSID=abc; jieqiUserInfo=u%3D1');
    expect(cookies).toEqual({
      PHPSESSID: 'abc',
      jieqiUserInfo: 'u%3D1',
    });
    mergeSetCookies(cookies, [
      'jieqiUserInfo=new; path=/; expires=Thu, 27 Nov 2036 05:25:05 GMT',
      'PHPSESSID=; Max-Age=0',
    ]);
    expect(cookies.jieqiUserInfo).toBe('new');
    expect(cookies.PHPSESSID).toBeUndefined();
    expect(cookieHeader(cookies)).toBe('jieqiUserInfo=new');
  });

  it('域名只接受 https 公网 origin', () => {
    expect(normalizeWenku8Base('https://www.wenku8.cc')).toBe(
      'https://www.wenku8.cc',
    );
    expect(normalizeWenku8Base('www.wenku8.net')).toBe(
      'https://www.wenku8.net',
    );
    expect(normalizeWenku8Base('http://www.wenku8.cc')).toBe('');
    expect(normalizeWenku8Base('https://127.0.0.1')).toBe('');
    expect(normalizeWenku8Base('https://localhost')).toBe('');
    expect(normalizeWenku8Base('https://www.wenku8.cc/path')).toBe('');
  });

  it('图片白名单允许封面和插图域名', () => {
    expect(isKnownWenku8ImageHost('http://img.wenku8.com')).toBe(true);
    expect(isKnownWenku8ImageHost('https://pic.777743.xyz')).toBe(true);
    expect(isKnownWenku8ImageHost('https://evil.example.com')).toBe(false);
    expect(isKnownWenku8ImageHost('http://127.0.0.1')).toBe(false);
  });
});

describe('文库8 验证码 flow', () => {
  it('按用户隔离并支持删除', () => {
    resetWenku8FlowsForTests();
    const flow = createWenku8Flow({
      userId: 1,
      kind: 'login',
      cookies: { PHPSESSID: 'abc' },
    });
    expect(getWenku8Flow(flow.id, 1, 'login')?.cookies.PHPSESSID).toBe('abc');
    expect(getWenku8Flow(flow.id, 2, 'login')).toBeNull();
    expect(getWenku8Flow(flow.id, 1, 'register')).toBeNull();
    deleteWenku8Flow(flow.id, 1);
    expect(getWenku8Flow(flow.id, 1)).toBeNull();
  });

  it('同一用户最多保留 3 个 flow', () => {
    resetWenku8FlowsForTests();
    const first = createWenku8Flow({ userId: 7, kind: 'login' });
    createWenku8Flow({ userId: 7, kind: 'login' });
    createWenku8Flow({ userId: 7, kind: 'login' });
    createWenku8Flow({ userId: 7, kind: 'login' });
    expect(getWenku8Flow(first.id, 7)).toBeNull();
  });
});
