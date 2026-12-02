import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { LOCAL_HISTORY_EVENT } from '../../lib/history/local-history';
import { NOVEL_PROGRESS_EVENT, NOVEL_PROGRESS_PREFIX } from '../../features/novel/progress';
import {
  LIGHTNOVEL_PROGRESS_EVENT,
  LIGHTNOVEL_PROGRESS_PREFIX,
} from '../../features/lightnovel/progress';
import {
  AUDIO_PROGRESS_EVENT,
  AUDIO_PROGRESS_PREFIX,
  replaceAllAudioProgress,
} from '../../features/audio/progress';
import {
  ANIME_FAVORITES_EVENT,
  ANIME_FAVORITES_KEY,
  replaceAnimeFavorites,
} from '../../lib/favorites/anime-favorites';
import {
  DRAMA_HISTORY_EVENT,
  DRAMA_HISTORY_KEY,
  replaceDramaHistory,
} from '../../lib/drama/history';
import {
  DRAMA_FAVORITES_EVENT,
  DRAMA_FAVORITES_KEY,
  replaceDramaFavorites,
} from '../../lib/drama/favorites';
import {
  MANGA_FAVORITES_EVENT,
  MANGA_FAVORITES_KEY,
  replaceMangaFavorites,
} from '../../lib/manga/favorites';
import {
  MANGA_HISTORY_EVENT,
  MANGA_HISTORY_KEY,
  replaceMangaHistory,
} from '../../lib/manga/history';
import {
  GALLERY_FAVORITES_EVENT,
  GALLERY_FAVORITES_KEY,
  replaceGalleryFavorites,
} from '../../lib/gallery/favorites';
import {
  GALLERY_HISTORY_EVENT,
  GALLERY_HISTORY_KEY,
  replaceGalleryHistory,
} from '../../lib/gallery/history';
import { SHELF_EVENT, SHELF_STORAGE_KEY } from '../../lib/shelf/shelf';
import {
  diffSnapshot,
  isApplyingRemote,
  readSnapshot,
  type LocalSnapshot,
} from '../../lib/sync/apply';
import { syncCollections } from '../../lib/sync/client';
import {
  clearSyncState,
  enqueueChange,
  readOutbox,
  readOwner,
  readTombstones,
  writeOwner,
} from '../../lib/sync/outbox';
import { replaceLocalHistory } from '../../lib/history/local-history';
import { replaceShelf } from '../../lib/shelf/shelf';
import { replaceAllProgress } from '../../features/novel/progress';
import { useSiteAuth } from './site-auth-context';
import {
  CloudSyncContext,
  type CloudSyncContextValue,
  type CloudSyncStatus,
} from './cloud-sync-context';

const LOCAL_HISTORY_KEY = 'anime-republic:local-history';
const SYNC_DEBOUNCE_MS = 800;
// 听书播放时每 5 秒写一次本机；云端每 30 秒合并上传一次即可，
// 避免长时间播放把同步请求打爆。
const AUDIO_SYNC_INTERVAL_MS = 30_000;

function pendingCount(): number {
  return readOutbox().length + readTombstones().length;
}

export function CloudSyncProvider({ children }: { children: ReactNode }) {
  const { user, refresh } = useSiteAuth();
  const [status, setStatus] = useState<CloudSyncStatus>('idle');
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(0);

  const snapshotRef = useRef<LocalSnapshot>(readSnapshot());
  const suppressRef = useRef(false);
  const timerRef = useRef<number | null>(null);
  const audioTimerRef = useRef<number | null>(null);
  const syncingRef = useRef<number | null>(null);
  const userIdRef = useRef<number | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (timerRef.current) window.clearTimeout(timerRef.current);
      if (audioTimerRef.current) window.clearTimeout(audioTimerRef.current);
    };
  }, []);

  const archiveLocal = useCallback((owner: string) => {
    const snapshot = readSnapshot();
    const payload = {
      shelf: [...snapshot.shelf.values()],
      animeHistory: [...snapshot.animeHistory.values()],
      novelProgress: [...snapshot.novelProgress.values()],
      audioProgress: [...snapshot.audioProgress.values()],
      animeFavorites: [...snapshot.animeFavorites.values()],
      dramaHistory: [...snapshot.dramaHistory.values()],
      dramaFavorites: [...snapshot.dramaFavorites.values()],
      mangaFavorites: [...snapshot.mangaFavorites.values()],
      mangaHistory: [...snapshot.mangaHistory.values()],
      galleryFavorites: [...snapshot.galleryFavorites.values()],
      galleryHistory: [...snapshot.galleryHistory.values()],
      archivedAt: Date.now(),
    };
    try {
      localStorage.setItem(
        `anime-republic:local-archive:${owner}:${Date.now()}`,
        JSON.stringify(payload),
      );
    } catch {
      // 备份失败也继续清空，避免把上一个账号的数据上传到新账号。
    }
    suppressRef.current = true;
    try {
      replaceShelf([]);
      replaceLocalHistory([]);
      replaceAllProgress([]);
      replaceAllAudioProgress([]);
      replaceAnimeFavorites([]);
      replaceDramaHistory([]);
      replaceDramaFavorites([]);
      replaceMangaFavorites([]);
      replaceMangaHistory([]);
      replaceGalleryFavorites([]);
      replaceGalleryHistory([]);
    } finally {
      suppressRef.current = false;
    }
    clearSyncState();
    snapshotRef.current = readSnapshot();
  }, []);

  const runSync = useCallback(
    async (forceFull: boolean) => {
      const userId = userIdRef.current;
      if (!userId || syncingRef.current === userId) return;
      if (audioTimerRef.current) {
        window.clearTimeout(audioTimerRef.current);
        audioTimerRef.current = null;
      }
      syncingRef.current = userId;
      setStatus('syncing');
      setError('');
      try {
        const result = await syncCollections(userId, {
          forceFull,
          shouldApply: () => userIdRef.current === userId,
        });
        if (!mountedRef.current || userIdRef.current !== userId) return;
        snapshotRef.current = readSnapshot();
        setLastSyncedAt(Date.now());
        setPending(pendingCount());
        setStatus('idle');
        if (result.applied > 0) {
          void refresh().catch(() => {
            // 账号计数刷新失败不影响同步本身。
          });
        }
      } catch (err) {
        if (!mountedRef.current || userIdRef.current !== userId) return;
        setError(err instanceof Error ? err.message : '云端同步失败');
        setPending(pendingCount());
        setStatus('error');
        if ((err as { status?: number }).status === 401) {
          void refresh().catch(() => undefined);
        }
      } finally {
        if (syncingRef.current === userId) syncingRef.current = null;
      }
    },
    [refresh],
  );

  const schedule = useCallback(() => {
    if (timerRef.current) window.clearTimeout(timerRef.current);
    if (audioTimerRef.current) {
      window.clearTimeout(audioTimerRef.current);
      audioTimerRef.current = null;
    }
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      void runSync(false);
    }, SYNC_DEBOUNCE_MS);
  }, [runSync]);

  const scheduleAudio = useCallback(() => {
    // 不重置计时器：播放中持续产生的进度会累积在 outbox，
    // 30 秒后统一发一次最新状态。
    if (audioTimerRef.current) return;
    audioTimerRef.current = window.setTimeout(() => {
      audioTimerRef.current = null;
      void runSync(false);
    }, AUDIO_SYNC_INTERVAL_MS);
  }, [runSync]);

  const handleLocalChange = useCallback(() => {
    if (suppressRef.current || isApplyingRemote() || !userIdRef.current) return;
    const next = readSnapshot();
    const changes = diffSnapshot(snapshotRef.current, next);
    snapshotRef.current = next;
    if (changes.length === 0) return;
    for (const change of changes) enqueueChange(change);
    setPending(pendingCount());
    if (
      changes.every(
        (change) =>
          change.kind === 'audio_progress' ||
          change.kind === 'drama_history' ||
          change.kind === 'manga_history',
      )
    ) {
      scheduleAudio();
    } else {
      schedule();
    }
  }, [schedule, scheduleAudio]);

  // 另一个标签页写入本机数据时，只更新基线，不重复上传；
  // 真正的变更由那个标签页负责进 outbox，避免两边互相判成删除。
  const handleExternalStorage = useCallback(() => {
    snapshotRef.current = readSnapshot();
    setPending(pendingCount());
  }, []);

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (
        event.key === null ||
        event.key === SHELF_STORAGE_KEY ||
        event.key === LOCAL_HISTORY_KEY ||
        event.key === ANIME_FAVORITES_KEY ||
        event.key === DRAMA_HISTORY_KEY ||
        event.key === DRAMA_FAVORITES_KEY ||
        event.key === MANGA_HISTORY_KEY ||
        event.key === MANGA_FAVORITES_KEY ||
        event.key === GALLERY_HISTORY_KEY ||
        event.key === GALLERY_FAVORITES_KEY ||
        event.key.startsWith(NOVEL_PROGRESS_PREFIX) ||
        event.key.startsWith(AUDIO_PROGRESS_PREFIX) ||
        event.key.startsWith(LIGHTNOVEL_PROGRESS_PREFIX)
      ) {
        handleExternalStorage();
        return;
      }
      if (
        event.key === 'anime-republic:sync-outbox' ||
        event.key === 'anime-republic:sync-tombstones'
      ) {
        setPending(pendingCount());
      }
    };
    const onOnline = () => {
      if (pendingCount() > 0) void runSync(false);
    };
    const onVisibility = () => {
      // 切后台/回前台都尽快补一次，避免听书进度在 30 秒窗口里丢太久。
      if (pendingCount() > 0) void runSync(false);
    };
    window.addEventListener(SHELF_EVENT, handleLocalChange);
    window.addEventListener(LOCAL_HISTORY_EVENT, handleLocalChange);
    window.addEventListener(NOVEL_PROGRESS_EVENT, handleLocalChange);
    window.addEventListener(LIGHTNOVEL_PROGRESS_EVENT, handleLocalChange);
    window.addEventListener(AUDIO_PROGRESS_EVENT, handleLocalChange);
    window.addEventListener(ANIME_FAVORITES_EVENT, handleLocalChange);
    window.addEventListener(DRAMA_HISTORY_EVENT, handleLocalChange);
    window.addEventListener(DRAMA_FAVORITES_EVENT, handleLocalChange);
    window.addEventListener(MANGA_HISTORY_EVENT, handleLocalChange);
    window.addEventListener(MANGA_FAVORITES_EVENT, handleLocalChange);
    window.addEventListener(GALLERY_HISTORY_EVENT, handleLocalChange);
    window.addEventListener(GALLERY_FAVORITES_EVENT, handleLocalChange);
    window.addEventListener('storage', onStorage);
    window.addEventListener('online', onOnline);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener(SHELF_EVENT, handleLocalChange);
      window.removeEventListener(LOCAL_HISTORY_EVENT, handleLocalChange);
      window.removeEventListener(NOVEL_PROGRESS_EVENT, handleLocalChange);
      window.removeEventListener(LIGHTNOVEL_PROGRESS_EVENT, handleLocalChange);
      window.removeEventListener(AUDIO_PROGRESS_EVENT, handleLocalChange);
      window.removeEventListener(ANIME_FAVORITES_EVENT, handleLocalChange);
      window.removeEventListener(DRAMA_HISTORY_EVENT, handleLocalChange);
      window.removeEventListener(DRAMA_FAVORITES_EVENT, handleLocalChange);
      window.removeEventListener(MANGA_HISTORY_EVENT, handleLocalChange);
      window.removeEventListener(MANGA_FAVORITES_EVENT, handleLocalChange);
      window.removeEventListener(GALLERY_HISTORY_EVENT, handleLocalChange);
      window.removeEventListener(GALLERY_FAVORITES_EVENT, handleLocalChange);
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('online', onOnline);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [handleLocalChange, handleExternalStorage, runSync]);

  const userId = user?.id ?? null;
  useEffect(() => {
    if (!userId) {
      userIdRef.current = null;
      if (timerRef.current) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      // oxlint-disable-next-line react/set-state-in-effect
      setStatus('idle');
      // oxlint-disable-next-line react/set-state-in-effect
      setPending(0);
      return;
    }

    userIdRef.current = userId;
    const owner = readOwner();
    if (owner && owner !== String(userId)) {
      archiveLocal(owner);
    }
    writeOwner(userId);
    snapshotRef.current = readSnapshot();
    setPending(pendingCount());
    void runSync(true);
  }, [userId, archiveLocal, runSync]);

  const syncNow = useCallback(async () => {
    await runSync(false);
  }, [runSync]);

  const value = useMemo<CloudSyncContextValue>(
    () => ({ status, lastSyncedAt, error, pending, syncNow }),
    [status, lastSyncedAt, error, pending, syncNow],
  );

  return (
    <CloudSyncContext.Provider value={value}>
      {children}
    </CloudSyncContext.Provider>
  );
}
