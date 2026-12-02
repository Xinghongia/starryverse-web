import { siteFetch } from '../site/api';
import {
  allActiveChanges,
  applyRemoteItems,
  readSnapshot,
  tombstonesToChanges,
} from './apply';
import {
  clearSentChanges,
  readCursor,
  readOutbox,
  readTombstones,
  writeCursor,
} from './outbox';
import type { SyncItem, SyncResponse } from './types';

export interface SyncResult {
  applied: number;
  cursor: number;
  full: boolean;
}

const activeSync = new Map<number, Promise<SyncResult>>();

export function syncCollections(
  userId: number,
  options: { forceFull?: boolean; shouldApply?: () => boolean } = {},
): Promise<SyncResult> {
  const existing = activeSync.get(userId);
  if (existing) return existing;
  const promise = run(userId, options).finally(() => {
    activeSync.delete(userId);
  });
  activeSync.set(userId, promise);
  return promise;
}

async function run(
  userId: number,
  options: { forceFull?: boolean; shouldApply?: () => boolean },
): Promise<SyncResult> {
  const cursor = readCursor(userId);
  const full = options.forceFull === true || cursor === 0;
  const snapshot = readSnapshot();
  const tombstones = readTombstones();
  const sent = full
    ? [...allActiveChanges(snapshot), ...tombstonesToChanges(tombstones)]
    : readOutbox();
  const startedAt = Date.now();
  let since = full ? 0 : cursor;
  let first = true;
  let cursorOut = since;
  let hasMore = true;
  const items: SyncItem[] = [];

  while (hasMore) {
    const response = await siteFetch<SyncResponse>('/sync', {
      method: 'POST',
      body: {
        since,
        changes: first ? sent : [],
      },
    });
    items.push(...response.items);
    cursorOut = response.cursor;
    since = response.cursor;
    first = false;
    hasMore = response.hasMore;
  }

  if (options.shouldApply && !options.shouldApply()) {
    return { applied: 0, cursor: cursorOut, full };
  }

  const { applied } = applyRemoteItems(items, tombstones);
  clearSentChanges(sent, startedAt);
  writeCursor(userId, cursorOut);
  return { applied, cursor: cursorOut, full };
}
