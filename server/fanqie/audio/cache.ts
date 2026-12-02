/**
 * 听书音频缓存：解密后的 m4a 落到 FANQIE_DATA_DIR/audio-cache。
 *
 * 上游 CDN 地址会过期，解密文件本身不会；命中缓存就不再请求番茄。
 * 同一章并发请求（浏览器 Range 探测）共用一次下载解密任务。
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { fanqieConfig } from '../config.js';
import { errorMessage } from '../errors.js';

const CACHE_DIR = path.join(fanqieConfig.dataDir, 'audio-cache');

function cacheLimitBytes(): number {
  const parsed = Number.parseInt(process.env.FANQIE_AUDIO_CACHE_MB ?? '', 10);
  const mb = Number.isFinite(parsed) && parsed > 0 ? parsed : 512;
  return mb * 1024 * 1024;
}

const SAFE_ID = /^[A-Za-z0-9_-]{1,48}$/;

export function audioCacheFile(
  bookId: string,
  itemId: string,
  toneId: string,
): string | null {
  if (!SAFE_ID.test(bookId) || !SAFE_ID.test(itemId) || !SAFE_ID.test(toneId)) {
    return null;
  }
  return path.join(CACHE_DIR, bookId, `${itemId}-${toneId}.m4a`);
}

export interface CachedAudio {
  /** 已落盘的解密文件；写盘失败时为 null。 */
  file: string | null;
  /** 写盘失败时本次请求直接使用的解密数据。 */
  data: Buffer | null;
}

const inflight = new Map<string, Promise<CachedAudio>>();

async function fileExists(file: string): Promise<boolean> {
  try {
    const stat = await fs.stat(file);
    return stat.isFile() && stat.size > 0;
  } catch {
    return false;
  }
}

async function writeAtomic(file: string, data: Buffer): Promise<void> {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const temp = `${file}.tmp-${process.pid}-${Math.random().toString(36).slice(2, 8)}`;
  await fs.writeFile(temp, data);
  await fs.rename(temp, file);
}

async function pruneCache(): Promise<void> {
  const limit = cacheLimitBytes();
  const files: Array<{ file: string; size: number; mtime: number }> = [];
  let total = 0;
  async function walk(dir: string): Promise<void> {
    let entries;
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(full);
      } else if (entry.isFile() && entry.name.endsWith('.m4a')) {
        try {
          const stat = await fs.stat(full);
          files.push({ file: full, size: stat.size, mtime: stat.mtimeMs });
          total += stat.size;
        } catch {
          // 文件刚被别的清理任务删掉。
        }
      }
    }
  }
  await walk(CACHE_DIR);
  if (total <= limit) return;
  files.sort((a, b) => a.mtime - b.mtime);
  for (const entry of files) {
    if (total <= limit) break;
    try {
      await fs.unlink(entry.file);
      total -= entry.size;
    } catch {
      // 忽略删除失败，下次再清。
    }
  }
}

/**
 * 返回解密后的音频。缓存未命中时调用 loader 下载并解密。
 * loader 失败会原样抛出，不写缓存。
 */
export async function getCachedAudio(
  bookId: string,
  itemId: string,
  toneId: string,
  loader: () => Promise<Buffer>,
): Promise<CachedAudio> {
  const file = audioCacheFile(bookId, itemId, toneId);
  if (!file) throw new Error('invalid audio cache key');
  if (await fileExists(file)) return { file, data: null };

  const existing = inflight.get(file);
  if (existing) return existing;

  const task = (async (): Promise<CachedAudio> => {
    const data = await loader();
    if (!data.length) throw new Error('empty audio payload');
    try {
      await writeAtomic(file, data);
      void pruneCache().catch((error: unknown) => {
        console.warn(`fanqie audio cache prune failed: ${errorMessage(error)}`);
      });
      return { file, data: null };
    } catch (error) {
      // 落盘失败不影响这次播放；把数据交给调用方直接发送。
      console.warn(`fanqie audio cache write failed: ${errorMessage(error)}`);
      return { file: null, data };
    }
  })();

  inflight.set(file, task);
  try {
    return await task;
  } finally {
    inflight.delete(file);
  }
}
