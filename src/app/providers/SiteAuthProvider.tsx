import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  setSiteCsrfToken,
  siteFetch,
  SiteApiError,
} from '../../lib/site/api';
import type {
  GalgameSettings,
  GallerySettings,
  MangaSettings,
  MyukoLinkInfo,
  SiteAuthPayload,
  SiteUser,
  Wenku8Settings,
} from '../../lib/site/types';
import {
  SiteAuthContext,
  type RegisterInput,
  type SiteAuthContextValue,
} from './site-auth-context';

const EMPTY_MYUKO: MyukoLinkInfo = {
  status: 'none',
  nickname: '',
  avatar: '',
  linkedAt: null,
  upstreamUserId: '',
  credentialsSaved: false,
};

const EMPTY_GALLERY: GallerySettings = {
  enabled: false,
  ageConfirmedAt: null,
};

const EMPTY_GALGAME: GalgameSettings = {
  enabled: false,
  ageConfirmedAt: null,
};

const EMPTY_MANGA: MangaSettings = {
  enabled: false,
  ageConfirmedAt: null,
  writeback: false,
  historySync: false,
  imageShunt: 1,
  apiOrigin: '',
  jm: {
    status: 'none',
    username: '',
    avatar: '',
    linkedAt: null,
    upstreamUserId: '',
    profile: null,
    credentialsSaved: false,
  },
};

const EMPTY_WENKU8: Wenku8Settings = {
  service: {
    configured: false,
    status: 'none',
    usernameMasked: '',
    lastVerifiedAt: null,
    lastLoginAt: null,
  },
  status: 'none',
  username: '',
  linkedAt: null,
  upstreamUserId: '',
  writeback: false,
  credentialsSaved: false,
};

export function SiteAuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<SiteUser | null>(null);
  const [status, setStatus] = useState<'loading' | 'guest' | 'authenticated'>(
    'loading',
  );
  const [csrfToken, setCsrfToken] = useState('');
  const [myuko, setMyuko] = useState<MyukoLinkInfo>(EMPTY_MYUKO);
  const [gallery, setGallery] = useState<GallerySettings>(EMPTY_GALLERY);
  const [galgame, setGalgame] = useState<GalgameSettings>(EMPTY_GALGAME);
  const [manga, setManga] = useState<MangaSettings>(EMPTY_MANGA);
  const [wenku8, setWenku8] = useState<Wenku8Settings>(EMPTY_WENKU8);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [avatarUploadEnabled, setAvatarUploadEnabled] = useState(false);

  const applyPayload = useCallback((payload: SiteAuthPayload) => {
    setSiteCsrfToken(payload.csrfToken);
    setCsrfToken(payload.csrfToken);
    setUser(payload.user);
    setMyuko(payload.myuko);
    setGallery({
      ...EMPTY_GALLERY,
      ...(payload.gallery ?? {}),
    });
    setGalgame({
      ...EMPTY_GALGAME,
      ...(payload.galgame ?? {}),
    });
    const manga = payload.manga ?? EMPTY_MANGA;
    const shunt = Number(manga.imageShunt);
    setManga({
      ...EMPTY_MANGA,
      ...manga,
      imageShunt: [1, 2, 3, 4].includes(shunt) ? shunt : 1,
      apiOrigin: typeof manga.apiOrigin === 'string' ? manga.apiOrigin : '',
      jm: {
        ...EMPTY_MANGA.jm,
        ...(manga.jm ?? {}),
        profile: manga.jm?.profile ?? null,
      },
    });
    setWenku8({
      ...EMPTY_WENKU8,
      ...(payload.wenku8 ?? {}),
      service: {
        ...EMPTY_WENKU8.service,
        ...(payload.wenku8?.service ?? {}),
      },
    });
    setCounts(payload.counts);
    setAvatarUploadEnabled(payload.avatarUploadEnabled);
    setStatus('authenticated');
  }, []);

  const clear = useCallback(() => {
    setSiteCsrfToken('');
    setCsrfToken('');
    setUser(null);
    setMyuko(EMPTY_MYUKO);
    setGallery(EMPTY_GALLERY);
    setGalgame(EMPTY_GALGAME);
    setManga(EMPTY_MANGA);
    setWenku8(EMPTY_WENKU8);
    setCounts({});
    setAvatarUploadEnabled(false);
    setStatus('guest');
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const payload = await siteFetch<SiteAuthPayload>('/auth/me');
        if (!cancelled) applyPayload(payload);
      } catch (error) {
        if (cancelled) return;
        if (!(error instanceof SiteApiError && error.status === 401)) {
          console.warn('site session load failed', error);
        }
        clear();
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [applyPayload, clear]);

  const login = useCallback(
    async (username: string, password: string) => {
      const payload = await siteFetch<SiteAuthPayload>('/auth/login', {
        method: 'POST',
        body: { username, password },
      });
      applyPayload(payload);
      return payload;
    },
    [applyPayload],
  );

  const register = useCallback(
    async (input: RegisterInput) => {
      const payload = await siteFetch<SiteAuthPayload>('/auth/register', {
        method: 'POST',
        body: input,
      });
      applyPayload(payload);
      return payload;
    },
    [applyPayload],
  );

  const logout = useCallback(async () => {
    try {
      await siteFetch<{ ok: boolean }>('/auth/logout', { method: 'POST' });
    } catch (error) {
      if (!(error instanceof SiteApiError && error.status === 401)) {
        throw error;
      }
    } finally {
      clear();
      // 本站退出时清掉浏览器里的动漫共和国会话，避免下一位使用者继续用；
      // 服务端绑定保留，下次本站登录仍可恢复。
      try {
        const { myukoClient } = await import('../../lib/myuko/browser');
        await myukoClient.logout();
      } catch {
        // 本地清理失败不影响本站退出。
      }
    }
  }, [clear]);

  const refresh = useCallback(async () => {
    try {
      const payload = await siteFetch<SiteAuthPayload>('/auth/me');
      applyPayload(payload);
    } catch (error) {
      if (error instanceof SiteApiError && error.status === 401) {
        clear();
        return;
      }
      throw error;
    }
  }, [applyPayload, clear]);

  const value = useMemo<SiteAuthContextValue>(
    () => ({
      user,
      status,
      csrfToken,
      myuko,
      gallery,
      galgame,
      manga,
      wenku8,
      counts,
      avatarUploadEnabled,
      login,
      register,
      logout,
      refresh,
      applyPayload,
      isAdmin: user?.role === 'admin',
    }),
    [
      user,
      status,
      csrfToken,
      myuko,
      gallery,
      galgame,
      manga,
      wenku8,
      counts,
      avatarUploadEnabled,
      login,
      register,
      logout,
      refresh,
      applyPayload,
    ],
  );

  return (
    <SiteAuthContext.Provider value={value}>
      {children}
    </SiteAuthContext.Provider>
  );
}
