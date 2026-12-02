import { getDirectory } from '../../lib/fanqie/api';
import type { FanqieDirectory } from '../../lib/fanqie/types';

const TTL_MS = 10 * 60 * 1000;
const STORAGE_PREFIX = 'fanqie:directory:';

const memory = new Map<string, { at: number; data: FanqieDirectory }>();

function readStored(bookId: string): FanqieDirectory | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_PREFIX + bookId);
    if (!raw) return null;
    const value = JSON.parse(raw) as { at?: number; data?: FanqieDirectory };
    if (!value.data || !Array.isArray(value.data.chapters)) return null;
    if (Date.now() - (value.at ?? 0) > TTL_MS) return null;
    return value.data;
  } catch {
    return null;
  }
}

function writeStored(bookId: string, data: FanqieDirectory): void {
  try {
    sessionStorage.setItem(
      STORAGE_PREFIX + bookId,
      JSON.stringify({ at: Date.now(), data }),
    );
  } catch {
    // 目录太大或隐私模式写不进去，内存缓存仍可用。
  }
}

export async function loadDirectoryCached(
  bookId: string,
  signal?: AbortSignal,
): Promise<FanqieDirectory> {
  const cached = memory.get(bookId);
  if (cached && Date.now() - cached.at < TTL_MS) return cached.data;
  const stored = readStored(bookId);
  if (stored) {
    memory.set(bookId, { at: Date.now(), data: stored });
    return stored;
  }
  try {
    const data = await getDirectory(bookId, signal);
    memory.set(bookId, { at: Date.now(), data });
    writeStored(bookId, data);
    return data;
  } catch (error) {
    const fallback = memory.get(bookId)?.data ?? readStored(bookId);
    if (fallback) return fallback;
    throw error;
  }
}
