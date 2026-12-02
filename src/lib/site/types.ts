export type SiteRole = 'admin' | 'user';
export type SiteUserStatus = 'active' | 'disabled';

export interface SiteUser {
  id: number;
  username: string;
  nickname: string;
  role: SiteRole;
  status: SiteUserStatus;
  mustChangePassword: boolean;
  createdAt: number;
  updatedAt: number;
  lastLoginAt: number | null;
  avatarUrl: string;
  bio: string;
  lastLoginIp: string;
  lastLoginUserAgent: string;
}

export interface MyukoLinkInfo {
  status: 'none' | 'linked' | 'needs_relogin';
  nickname: string;
  avatar: string;
  linkedAt: number | null;
  upstreamUserId: string;
  credentialsSaved: boolean;
}

export interface JmProfile {
  uid: string;
  username: string;
  avatar: string;
  level: number;
  levelName: string;
  exp: number;
  nextLevelExp: number;
  expPercent: number;
  coin: number;
  favoriteCount: number;
  favoriteMax: number;
}

export interface JmLinkInfo {
  status: 'none' | 'linked' | 'needs_relogin';
  username: string;
  avatar: string;
  linkedAt: number | null;
  upstreamUserId: string;
  profile: JmProfile | null;
  credentialsSaved: boolean;
}

export interface GallerySettings {
  enabled: boolean;
  ageConfirmedAt: number | null;
}

export interface GalgameSettings {
  enabled: boolean;
  ageConfirmedAt: number | null;
}

export interface MangaSettings {
  enabled: boolean;
  ageConfirmedAt: number | null;
  writeback: boolean;
  historySync: boolean;
  imageShunt: number;
  apiOrigin: string;
  jm: JmLinkInfo;
}

export interface Wenku8ServiceInfo {
  configured: boolean;
  status: 'none' | 'linked' | 'needs_relogin';
  usernameMasked: string;
  lastVerifiedAt: number | null;
  lastLoginAt: number | null;
}

export interface Wenku8Settings {
  service: Wenku8ServiceInfo;
  status: 'none' | 'linked' | 'needs_relogin';
  username: string;
  linkedAt: number | null;
  upstreamUserId: string;
  writeback: boolean;
  credentialsSaved: boolean;
}

export interface SiteAuthPayload {
  user: SiteUser;
  csrfToken: string;
  myuko: MyukoLinkInfo;
  gallery: GallerySettings;
  galgame: GalgameSettings;
  manga: MangaSettings;
  wenku8: Wenku8Settings;
  counts: Record<string, number>;
  avatarUploadEnabled: boolean;
}

export interface SiteSessionItem {
  id: string;
  createdAt: number;
  lastSeenAt: number;
  expiresAt: number;
  ip: string;
  userAgent: string;
  current: boolean;
}
