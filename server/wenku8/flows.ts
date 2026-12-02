import { randomToken } from '../auth/crypto.js';
import type { Wenku8CookieJar } from './client.js';
import { cookieHeader, mergeSetCookies } from './client.js';

export type Wenku8FlowKind = 'login' | 'register' | 'service';

export interface Wenku8Flow {
  id: string;
  userId: number;
  kind: Wenku8FlowKind;
  cookies: Wenku8CookieJar;
  createdAt: number;
  expiresAt: number;
}

const FLOW_TTL_MS = 10 * 60 * 1000;
const MAX_FLOWS = 500;
const MAX_FLOWS_PER_USER = 3;

const flows = new Map<string, Wenku8Flow>();

function cleanup(now = Date.now()): void {
  for (const [id, flow] of flows) {
    if (flow.expiresAt <= now) flows.delete(id);
  }
}

function oldestFlows(): Wenku8Flow[] {
  return [...flows.values()].sort((a, b) => a.createdAt - b.createdAt);
}

export function createWenku8Flow(input: {
  userId: number;
  kind: Wenku8FlowKind;
  cookies?: Wenku8CookieJar;
}): Wenku8Flow {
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
  const flow: Wenku8Flow = {
    id: randomToken(24),
    userId: input.userId,
    kind: input.kind,
    cookies: { ...(input.cookies ?? {}) },
    createdAt: now,
    expiresAt: now + FLOW_TTL_MS,
  };
  flows.set(flow.id, flow);
  return flow;
}

export function getWenku8Flow(
  id: string,
  userId: number,
  kind?: Wenku8FlowKind,
): Wenku8Flow | null {
  cleanup();
  const flow = flows.get(id);
  if (!flow || flow.userId !== userId) return null;
  if (kind && flow.kind !== kind) return null;
  if (flow.expiresAt <= Date.now()) {
    flows.delete(id);
    return null;
  }
  return flow;
}

export function updateWenku8FlowCookies(
  flow: Wenku8Flow,
  setCookies: string[],
): void {
  mergeSetCookies(flow.cookies, setCookies);
}

export function replaceWenku8FlowCookies(
  flow: Wenku8Flow,
  cookies: Wenku8CookieJar,
): void {
  flow.cookies = { ...cookies };
}

export function deleteWenku8Flow(id: string, userId: number): void {
  const flow = flows.get(id);
  if (flow?.userId === userId) flows.delete(id);
}

export function wenku8FlowCookieHeader(flow: Wenku8Flow): string {
  return cookieHeader(flow.cookies);
}

/** 只给测试用。 */
export function resetWenku8FlowsForTests(): void {
  flows.clear();
}
