import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Mascot } from '../../components/brand/Mascot';
import {
  markHistoryImported,
  mergeCloudHistoryIntoLocal,
  readHistoryImported,
} from '../../lib/history/local-history';
import type { PlayHistoryItem } from '../../lib/myuko';
import { sessionFromJson, type Session } from '../../lib/myuko/api/session';
import { SESSION_EVENT } from '../../lib/myuko/api/session-events';
import { siteFetch } from '../../lib/site/api';
import { AuthContext } from './auth-context';
import { useSiteAuth } from './site-auth-context';
import styles from './AuthProvider.module.css';

/** 与 ApiClient 的 LocalStorageStore 前缀保持一致。 */
const SESSION_STORAGE_KEY = 'myuko:session_json';

function readStoredSession(): Session | null {
  try {
    const raw = localStorage.getItem(SESSION_STORAGE_KEY);
    return raw ? sessionFromJson(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

interface RestoredMyukoSession {
  session: Session;
  device?: { deviceId?: string; negotiatedDeviceId?: string };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const {
    user,
    status: siteStatus,
    myuko,
    refresh,
  } = useSiteAuth();
  // 先同步读取本地会话，刷新页面时不会先闪一下未登录。
  const [session, setSession] = useState<Session | null>(readStoredSession);
  const [restoring, setRestoring] = useState(false);
  const [restoreKey, setRestoreKey] = useState('');
  const restoreKeyRef = useRef('');
  const historyImportRef = useRef('');
  const siteUserId = user?.id ?? null;

  useEffect(() => {
    const onSessionChange = (event: Event) => {
      const detail = (event as CustomEvent<unknown>).detail;
      setSession(sessionFromJson(detail));
    };
    window.addEventListener(SESSION_EVENT, onSessionChange);
    return () => window.removeEventListener(SESSION_EVENT, onSessionChange);
  }, []);

  // 本站账号绑定动漫共和国后，新设备没有本地会话时从服务端恢复。
  useEffect(() => {
    if (siteStatus !== 'authenticated' || !siteUserId) {
      if (siteStatus === 'guest') {
        restoreKeyRef.current = '';
        // oxlint-disable-next-line react/set-state-in-effect
        setRestoreKey('');
        // oxlint-disable-next-line react/set-state-in-effect
        setRestoring(false);
      }
      return;
    }
    if (myuko.status !== 'linked' || !myuko.upstreamUserId) {
      // 本站账号没有绑定（或需要重新登录）时，清掉浏览器里可能属于
      // 上一个账号的动漫会话；绑定页会在登录成功后再写回。
      if (readStoredSession()) {
        void (async () => {
          const { myukoClient } = await import('../../lib/myuko/browser');
          await myukoClient.logout();
          // oxlint-disable-next-line react/set-state-in-effect
          setSession(null);
        })();
      }
      // oxlint-disable-next-line react/set-state-in-effect
      setRestoring(false);
      return;
    }
    const key = `${siteUserId}:${myuko.upstreamUserId}`;
    if (restoreKeyRef.current === key) return;
    restoreKeyRef.current = key;

    const local = readStoredSession();
    if (local && local.userId === myuko.upstreamUserId) {
      // oxlint-disable-next-line react/set-state-in-effect
      setRestoreKey(key);
      return;
    }

    let cancelled = false;
    // oxlint-disable-next-line react/set-state-in-effect
    setRestoreKey(key);
    // oxlint-disable-next-line react/set-state-in-effect
    setRestoring(true);
    (async () => {
      try {
        const data = await siteFetch<RestoredMyukoSession>('/myuko/session');
        if (cancelled) return;
        const { myukoClient, myukoApi } = await import(
          '../../lib/myuko/browser'
        );
        if (data.device?.deviceId) {
          await myukoClient.store.write('device_id', data.device.deviceId);
        }
        if (data.device?.negotiatedDeviceId) {
          await myukoClient.store.write(
            'negotiated_device_id',
            data.device.negotiatedDeviceId,
          );
        }
        await myukoClient.adoptSession(data.session);
        if (cancelled) return;
        // 先放行页面，上游资料校验放后台，避免网络慢时一直卡在启动页。
        setRestoring(false);
        void (async () => {
          try {
            await myukoApi.userInfo();
          } catch (error) {
            const status = (error as { status?: number }).status;
            if (cancelled || (status !== 401 && status !== 403)) return;
            await myukoClient.adoptSession(null);
            await siteFetch('/myuko/link/status', { method: 'PUT' }).catch(
              () => undefined,
            );
            await refresh().catch(() => undefined);
          }
        })();
      } catch (error) {
        if (!cancelled) {
          console.warn('myuko session restore failed', error);
        }
      } finally {
        if (!cancelled) setRestoring(false);
      }
    })();

    return () => {
      cancelled = true;
      if (restoreKeyRef.current === key) restoreKeyRef.current = '';
    };
  }, [
    siteStatus,
    siteUserId,
    myuko.status,
    myuko.upstreamUserId,
    refresh,
  ]);

  // 第一次登录时把动漫共和国云端观看历史导入本机；
  // 之后由本站账号云端同步，后台统计才能和前台「共 N 部」对上。
  useEffect(() => {
    if (!siteUserId || !session?.token) return;
    const key = `${siteUserId}:${session.userId}`;
    if (historyImportRef.current === key) return;
    historyImportRef.current = key;
    if (readHistoryImported(siteUserId)) return;

    let cancelled = false;
    let done = false;
    void (async () => {
      const { myukoApi } = await import('../../lib/myuko/browser');
      const all: PlayHistoryItem[] = [];
      let page = 1;
      let pages = 1;
      do {
        const data = await myukoApi.playHistory(page, 50, true);
        all.push(...data.items);
        pages = data.pages;
        page += 1;
      } while (page <= pages && page <= 10 && all.length < 500);
      if (cancelled) return;
      done = true;
      mergeCloudHistoryIntoLocal(all);
      markHistoryImported(siteUserId);
    })().catch(() => {
      // 上游历史暂时不可用；下次登录/恢复会话时再试。
    });

    return () => {
      cancelled = true;
      // token 刷新会换掉 session 对象，导入没完成时允许下一次重试。
      if (!done && historyImportRef.current === key) {
        historyImportRef.current = '';
      }
    };
  }, [siteUserId, session]);

  // 上游 token 刷新后，把新会话防抖回写服务端，换设备仍能恢复。
  useEffect(() => {
    if (!siteUserId || myuko.status !== 'linked') return;
    let disposed = false;
    let timer: number | null = null;
    let unsubscribe: (() => void) | null = null;

    void (async () => {
      const { myukoClient } = await import('../../lib/myuko/browser');
      if (disposed) return;
      unsubscribe = myukoClient.addSessionListener(() => {
        const current = myukoClient.currentSession;
        if (!current) return;
        if (timer) window.clearTimeout(timer);
        timer = window.setTimeout(() => {
          void (async () => {
            try {
              const deviceId =
                (await myukoClient.store.read('device_id')) ?? '';
              const negotiatedDeviceId =
                (await myukoClient.store.read('negotiated_device_id')) ?? '';
              await siteFetch('/myuko/session', {
                method: 'PUT',
                body: {
                  session: current,
                  device: { deviceId, negotiatedDeviceId },
                },
              });
            } catch {
              // 网络失败时保留本地会话，下次刷新还会再试。
            }
          })();
        }, 1200);
      });
    })();

    return () => {
      disposed = true;
      if (timer) window.clearTimeout(timer);
      unsubscribe?.();
    };
  }, [siteUserId, myuko.status]);

  const login = useCallback(async (account: string, password: string) => {
    const { myukoApi } = await import('../../lib/myuko/browser');
    const next = await myukoApi.login(account, password);
    setSession(next);
    return next;
  }, []);

  const logout = useCallback(async () => {
    const { myukoClient } = await import('../../lib/myuko/browser');
    await myukoClient.logout();
    setSession(null);
  }, []);

  const value = useMemo(
    () => ({ session, loggedIn: Boolean(session?.token), login, logout }),
    [session, login, logout],
  );

  const local = readStoredSession();
  const needsRestore =
    siteStatus === 'authenticated' &&
    Boolean(siteUserId) &&
    myuko.status === 'linked' &&
    Boolean(myuko.upstreamUserId) &&
    restoreKey !== `${siteUserId}:${myuko.upstreamUserId}` &&
    local?.userId !== myuko.upstreamUserId;

  if (siteStatus === 'loading' || restoring || needsRestore) {
    return (
      <div className={styles.boot} aria-live="polite">
        <Mascot size={72} />
        <span>
          {siteStatus === 'loading'
            ? '正在读取账号…'
            : '正在恢复动漫共和国登录…'}
        </span>
      </div>
    );
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
