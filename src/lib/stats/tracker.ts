import { statsDayKey } from './date';
import {
  applyActivityToStats,
  pruneOwnerStats,
  readOwnerStats,
  writeOwnerStats,
  type StatsOwner,
} from './store';
import type { StatsTarget } from './types';

export type StatsActivityMode = 'media' | 'reading';

const TICK_MS = 15_000;
/** 后台标签页的定时器会被节流到约 1 分钟一次，补记上限要能覆盖它。 */
const MAX_DELTA_SECONDS = 90;
const IDLE_MS = 5 * 60_000;
const LOCK_NAME = 'starryverse-stats';

interface Activity {
  target: StatsTarget;
  mode: StatsActivityMode;
  active: boolean;
  lastCountAt: number;
}

interface Addition {
  target: StatsTarget;
  seconds: number;
  day: string;
  hour: number;
}

const activities = new Map<string, Activity>();
let activeOwner: StatsOwner = 'guest';
let heartbeat: number | null = null;
let lastInteractionAt = Date.now();
let listenersReady = false;
let ticking = false;
let queue: Promise<unknown> = Promise.resolve();

function ensureListeners(): void {
  if (listenersReady || typeof window === 'undefined') return;
  listenersReady = true;
  const mark = () => {
    lastInteractionAt = Date.now();
  };
  window.addEventListener('pointerdown', mark, { passive: true });
  window.addEventListener('keydown', mark);
  window.addEventListener('touchstart', mark, { passive: true });
  window.addEventListener('scroll', mark, { passive: true });
  let lastMove = 0;
  window.addEventListener(
    'pointermove',
    () => {
      const now = Date.now();
      if (now - lastMove < 1000) return;
      lastMove = now;
      lastInteractionAt = now;
    },
    { passive: true },
  );
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      lastInteractionAt = Date.now();
    } else {
      flushStatsNow();
    }
  });
  window.addEventListener('pagehide', flushStatsNow);
}

function ensureHeartbeat(): void {
  if (heartbeat !== null || typeof window === 'undefined') return;
  heartbeat = window.setInterval(() => {
    void tick();
  }, TICK_MS);
}

function stopHeartbeatIfIdle(): void {
  if (activities.size > 0) return;
  if (heartbeat !== null) {
    window.clearInterval(heartbeat);
    heartbeat = null;
  }
}

function isEligible(activity: Activity, now: number): boolean {
  if (!activity.active) return false;
  if (activity.mode === 'media') return true;
  if (
    typeof document !== 'undefined' &&
    document.visibilityState !== 'visible'
  ) {
    return false;
  }
  return now - lastInteractionAt < IDLE_MS;
}

function collect(now: number): Addition[] {
  const additions: Addition[] = [];
  if (activities.size === 0) return additions;
  const day = statsDayKey(new Date(now));
  const hour = new Date(now).getHours();
  for (const activity of activities.values()) {
    const elapsed = Math.min(
      Math.max(0, now - activity.lastCountAt),
      MAX_DELTA_SECONDS * 1000,
    );
    activity.lastCountAt = now;
    if (!isEligible(activity, now)) continue;
    const seconds = Math.round(elapsed / 1000);
    if (seconds <= 0) continue;
    additions.push({ target: activity.target, seconds, day, hour });
  }
  return additions;
}

function commit(additions: Addition[], owner: StatsOwner): void {
  if (additions.length === 0) return;
  const stats = readOwnerStats(owner);
  const now = Date.now();
  for (const addition of additions) {
    applyActivityToStats(
      stats,
      addition.target,
      addition.seconds,
      addition.hour,
      addition.day,
      now,
    );
  }
  pruneOwnerStats(stats, now);
  writeOwnerStats(owner, stats);
}

async function withLock<T>(fn: () => T | Promise<T>): Promise<T> {
  const locks =
    typeof navigator !== 'undefined' ? navigator.locks : undefined;
  if (locks && typeof locks.request === 'function') {
    return locks.request(LOCK_NAME, fn) as Promise<T>;
  }
  const next = queue.then(fn, fn);
  queue = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}

async function tick(): Promise<void> {
  if (ticking) return;
  ticking = true;
  const owner = activeOwner;
  try {
    const additions = collect(Date.now());
    if (additions.length === 0) return;
    await withLock(() => commit(additions, owner));
  } finally {
    ticking = false;
  }
}

/** pagehide / 切后台 / 暂停时同步落盘，不等待锁。 */
export function flushStatsNow(): void {
  if (activities.size === 0) return;
  const additions = collect(Date.now());
  if (additions.length === 0) return;
  commit(additions, activeOwner);
}

function flushActivity(activity: Activity, now: number): void {
  const elapsed = Math.min(
    Math.max(0, now - activity.lastCountAt),
    MAX_DELTA_SECONDS * 1000,
  );
  activity.lastCountAt = now;
  if (!isEligible(activity, now)) return;
  const seconds = Math.round(elapsed / 1000);
  if (seconds <= 0) return;
  commit(
    [
      {
        target: activity.target,
        seconds,
        day: statsDayKey(new Date(now)),
        hour: new Date(now).getHours(),
      },
    ],
    activeOwner,
  );
}

/** 切换账号时先把旧 owner 的尾数落盘，再切。 */
export function setStatsOwner(owner: StatsOwner): void {
  if (owner === activeOwner) return;
  const additions = collect(Date.now());
  if (additions.length > 0) commit(additions, activeOwner);
  activeOwner = owner;
}

export function setActivity(
  id: string,
  target: StatsTarget | null,
  mode: StatsActivityMode,
  active: boolean,
): void {
  if (typeof window === 'undefined') return;
  ensureListeners();
  const now = Date.now();
  const existing = activities.get(id);

  if (!target) {
    if (!existing) return;
    flushActivity(existing, now);
    activities.delete(id);
    stopHeartbeatIfIdle();
    return;
  }

  if (!existing) {
    // 还没开始播放/阅读时先不占心跳，等 active 变 true 再注册。
    if (!active) return;
    lastInteractionAt = now;
    activities.set(id, { target, mode, active, lastCountAt: now });
    ensureHeartbeat();
    return;
  }

  if (existing.active && !active) {
    flushActivity(existing, now);
  }
  const modeChanged = existing.mode !== mode;
  existing.target = target;
  existing.mode = mode;
  if (existing.active !== active || modeChanged) {
    existing.active = active;
    existing.lastCountAt = now;
  }
  if (active) lastInteractionAt = now;
}
