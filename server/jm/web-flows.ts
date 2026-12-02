import { randomToken } from '../auth/crypto.js';

export type JmWebCookieJar = Record<string, string>;

export interface JmWebFlow {
  id: string;
  userId: number;
  cookies: JmWebCookieJar;
  emailWhitelist: string[];
  createdAt: number;
  expiresAt: number;
}

const FLOW_TTL_MS = 10 * 60 * 1000;
const MAX_FLOWS = 500;
const MAX_FLOWS_PER_USER = 3;
const MAX_COOKIES = 40;
const MAX_COOKIE_VALUE = 4096;

const flows = new Map<string, JmWebFlow>();

function cleanup(now = Date.now()): void {
  for (const [id, flow] of flows) {
    if (flow.expiresAt <= now) flows.delete(id);
  }
}

function oldestFlows(): JmWebFlow[] {
  return [...flows.values()].sort((a, b) => a.createdAt - b.createdAt);
}

export function createJmWebFlow(input: {
  userId: number;
  cookies: JmWebCookieJar;
  emailWhitelist: string[];
}): JmWebFlow {
  cleanup();
  const userFlows = oldestFlows().filter(
    (flow) => flow.userId === input.userId,
  );
  while (userFlows.length >= MAX_FLOWS_PER_USER) {
    const oldest = userFlows.shift();
    if (oldest) flows.delete(oldest.id);
  }
  while (flows.size >= MAX_FLOWS) {
    const oldest = oldestFlows()[0];
    if (!oldest) break;
    flows.delete(oldest.id);
  }
  const now = Date.now();
  const flow: JmWebFlow = {
    id: randomToken(24),
    userId: input.userId,
    cookies: { ...input.cookies },
    emailWhitelist: input.emailWhitelist.slice(0, 20),
    createdAt: now,
    expiresAt: now + FLOW_TTL_MS,
  };
  flows.set(flow.id, flow);
  return flow;
}

export function getJmWebFlow(
  id: string,
  userId: number,
): JmWebFlow | null {
  cleanup();
  const flow = flows.get(id);
  if (!flow || flow.userId !== userId) return null;
  if (flow.expiresAt <= Date.now()) {
    flows.delete(id);
    return null;
  }
  return flow;
}

export function updateJmWebFlowCookies(
  flow: JmWebFlow,
  setCookies: string[],
): void {
  mergeSetCookies(flow.cookies, setCookies);
}

export function deleteJmWebFlow(id: string, userId: number): void {
  const flow = flows.get(id);
  if (flow?.userId === userId) flows.delete(id);
}

export function cookieHeader(cookies: JmWebCookieJar): string {
  return Object.entries(cookies)
    .filter(([name]) => Boolean(name))
    .map(([name, value]) => `${name}=${value}`)
    .join('; ');
}

export function mergeSetCookies(
  cookies: JmWebCookieJar,
  setCookies: string[],
): void {
  for (const raw of setCookies) {
    const first = raw.split(';', 1)[0] ?? '';
    const separator = first.indexOf('=');
    if (separator <= 0) continue;
    const name = first.slice(0, separator).trim();
    const value = first.slice(separator + 1).trim();
    if (!name || name.length > 64) continue;
    const lower = raw.toLowerCase();
    if (
      lower.includes('max-age=0') ||
      lower.includes('expires=thu, 01 jan 1970')
    ) {
      delete cookies[name];
      continue;
    }
    if (value.length > MAX_COOKIE_VALUE) continue;
    if (Object.keys(cookies).length >= MAX_COOKIES && !(name in cookies)) {
      continue;
    }
    cookies[name] = value;
  }
}

/** 只给测试用；生产进程不清理已建立的 flow。 */
export function resetJmWebFlowsForTests(): void {
  flows.clear();
}
