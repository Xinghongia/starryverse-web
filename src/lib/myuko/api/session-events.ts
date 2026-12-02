/**
 * 浏览器端会话变化事件。ApiClient.adoptSession 会派发它，
 * UI 层监听后同步登录态，避免为了一个监听器把整个协议库打进主包。
 */
export const SESSION_EVENT = 'myuko:session-changed';

export function emitSessionChange(session: unknown): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(SESSION_EVENT, { detail: session }));
}
