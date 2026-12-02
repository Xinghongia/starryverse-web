import { createContext, useContext } from 'react';
import type {
  GalgameSettings,
  GallerySettings,
  MangaSettings,
  MyukoLinkInfo,
  SiteAuthPayload,
  SiteUser,
  Wenku8Settings,
} from '../../lib/site/types';

export interface RegisterInput {
  username: string;
  nickname: string;
  password: string;
  inviteCode: string;
}

export interface SiteAuthContextValue {
  user: SiteUser | null;
  status: 'loading' | 'guest' | 'authenticated';
  csrfToken: string;
  myuko: MyukoLinkInfo;
  gallery: GallerySettings;
  galgame: GalgameSettings;
  manga: MangaSettings;
  wenku8: Wenku8Settings;
  counts: Record<string, number>;
  avatarUploadEnabled: boolean;
  login: (username: string, password: string) => Promise<SiteAuthPayload>;
  register: (input: RegisterInput) => Promise<SiteAuthPayload>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
  applyPayload: (payload: SiteAuthPayload) => void;
  isAdmin: boolean;
}

export const SiteAuthContext = createContext<SiteAuthContextValue | null>(null);

export function useSiteAuth(): SiteAuthContextValue {
  const value = useContext(SiteAuthContext);
  if (!value) throw new Error('useSiteAuth 必须在 SiteAuthProvider 内使用');
  return value;
}
