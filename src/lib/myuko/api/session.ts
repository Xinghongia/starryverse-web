/** 登录会话。字段与旧 Kotlin 版 `SessionStore.Session` 对齐。 */
export interface Session {
  token: string;
  refreshToken: string;
  /** 毫秒时间戳 */
  expireTime: number;
  /** 毫秒时间戳 */
  refreshExpireTime: number;
  userId: string;
  nickname: string;
  avatar: string;
  email: string;
}

export const isLoggedIn = (s: Session | null): boolean => !!s && s.token.length > 0;

export function sessionDisplayName(s: Session): string {
  if (s.nickname) return s.nickname;
  if (s.userId) return `用户 ${s.userId}`;
  return '已登录';
}

export function sessionFromJson(json: unknown): Session | null {
  const map = asRecord(json);
  const token = asString(map?.token) ?? '';
  if (!token) return null;
  return {
    token,
    refreshToken: asString(map?.refreshToken) ?? '',
    expireTime: asInt(map?.expireTime) ?? 0,
    refreshExpireTime: asInt(map?.refreshExpireTime) ?? 0,
    userId: asString(map?.userId) ?? '',
    nickname: asString(map?.nickname) ?? '',
    avatar: asString(map?.avatar) ?? '',
    email: asString(map?.email) ?? '',
  };
}

/** 登录/注册响应的 data → Session。token 为空时返回 null，由调用方报错。 */
export function sessionFromLoginData(data: Record<string, unknown>): Session | null {
  const token = asString(data.token) ?? '';
  if (!token) return null;
  const user = asRecord(data.user);
  return {
    token,
    refreshToken: asString(data.refreshToken) ?? '',
    expireTime: asInt(data.expireTime) ?? 0,
    refreshExpireTime: asInt(data.refreshExpireTime) ?? 0,
    userId: asString(user?.id) ?? '',
    nickname:
      asString(user?.nickname) ?? asString(user?.name) ?? asString(user?.username) ?? '',
    avatar:
      asString(user?.avatar) ??
      asString(user?.avatarUrl) ??
      asString(user?.headImg) ??
      '',
    email: asString(user?.email) ?? '',
  };
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null
    ? (value as Record<string, unknown>)
    : null;
}

function asString(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

function asInt(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return Math.trunc(value);
  if (typeof value === 'string') {
    const n = Number.parseInt(value, 10);
    return Number.isNaN(n) ? null : n;
  }
  return null;
}
