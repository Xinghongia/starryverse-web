/**
 * 动漫共和国功能（评论、弹幕、动漫收藏、追番）需要先有本站账号，
 * 再绑定动漫共和国。未登录本站去 /login，已登录但未绑定去绑定页。
 */
export function myukoGateHref(siteLoggedIn: boolean, redirect: string): string {
  const target = redirect.startsWith('/') ? redirect : '/';
  return siteLoggedIn
    ? `/account/link-myuko?redirect=${encodeURIComponent(target)}`
    : `/login?redirect=${encodeURIComponent(target)}`;
}
