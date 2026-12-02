const USERNAME_RE = /^[A-Za-z0-9_]{2,24}$/;
const INVITE_RE = /^[A-Z2-9]{4,32}$/;

/** 登录名只允许字母、数字、下划线；显示名可以另填中文昵称。 */
export function normalizeUsername(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!USERNAME_RE.test(trimmed)) return null;
  return trimmed.toLowerCase();
}

export function displayUsername(value: string): string {
  return value.trim();
}

export function normalizeNickname(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim().slice(0, 24);
  return trimmed || fallback;
}

export function normalizeBio(value: unknown): string {
  if (typeof value !== 'string') return '';
  return Array.from(value, (char) => {
    const code = char.codePointAt(0) ?? 0;
    return code < 32 || code === 127 ? ' ' : char;
  })
    .join('')
    .trim()
    .slice(0, 160);
}

export function normalizeInviteCode(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim().toUpperCase();
  if (!INVITE_RE.test(trimmed)) return null;
  return trimmed;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function stringField(
  body: Record<string, unknown> | null,
  key: string,
): string {
  const value = body?.[key];
  return typeof value === 'string' ? value : '';
}
