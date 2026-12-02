import type { AdminStatsSummary, StatsSummary } from '../stats/types';
import { siteFetch, SiteApiError } from './api';
import type { SiteSessionItem, SiteUser } from './types';

export interface AdminUserSummary extends SiteUser {
  inviteCode: string | null;
  inviteUsedAt: number | null;
  counts: Record<string, number>;
  sessionCount: number;
}

export interface AdminOverview {
  users: { total: number; admins: number; recent7d: number };
  sessions: { active: number };
  invites: {
    unused: number;
    used: number;
    expired: number;
    revoked: number;
    total: number;
  };
  collections: Record<string, number>;
  recentLogs: AdminAuditLog[];
}

export interface AdminAuditLog {
  id: number;
  actorUserId: number | null;
  actorUsername: string;
  action: string;
  targetType: string;
  targetId: string;
  ip: string;
  userAgent: string;
  metadata: Record<string, unknown>;
  createdAt: number;
}

export interface AdminInvite {
  id: number;
  code: string;
  note: string;
  status: 'unused' | 'used' | 'expired' | 'revoked';
  createdAt: number;
  expiresAt: number | null;
  revokedAt: number | null;
  usedBy: { id: number; username: string; nickname: string } | null;
  usedAt: number | null;
  usedIp: string;
  usedUserAgent: string;
  createdBy: { id: number; username: string; nickname: string } | null;
}

export interface AdminBindingSummary {
  linked: boolean;
  status: 'none' | 'linked' | 'needs_relogin';
  nickname?: string;
  avatar?: string;
  usernameMasked?: string;
  upstreamUserId: string;
  accountMasked: string;
  hasCredentials: boolean;
  hasSession: boolean;
  credentialsUnreadable: boolean;
  expireTime?: number;
  lastVerifiedAt: number | null;
  origin?: string;
  writeback?: boolean;
}

export interface AdminUserBindings {
  myuko: AdminBindingSummary;
  jm: AdminBindingSummary;
  wenku8: AdminBindingSummary;
}

export interface AdminCredentialReveal {
  account: string;
  password: string;
}

export interface AdminMyukoSessionReveal {
  token: string;
  refreshToken: string;
  expireTime: number;
  refreshExpireTime: number;
  userId: string;
  email: string;
  nickname: string;
  deviceId: string;
  negotiatedDeviceId: string;
}

export interface AdminJmSessionReveal {
  cookies: Record<string, string>;
  origin: string;
}

export interface AdminWenku8SessionReveal {
  cookies: Record<string, string>;
  username: string;
  status: string;
  lastVerifiedAt: number | null;
  writeback: boolean;
}

export type AdminBindingReveal =
  | AdminCredentialReveal
  | AdminMyukoSessionReveal
  | AdminJmSessionReveal
  | AdminWenku8SessionReveal;

export interface AdminUserDetail {
  user: AdminUserSummary;
  invite: AdminInvite | null;
  sessions: SiteSessionItem[];
  bindings: AdminUserBindings;
}

export interface AdminCollectionItem {
  key: string;
  updatedAt: number;
  deleted: boolean;
  deletedAt: number | null;
  payload: Record<string, unknown> | null;
}

export interface AdminCollectionResult {
  kind: string;
  items: AdminCollectionItem[];
  deletedCount: number;
}

export interface AdminFanqieDevice {
  deviceId: string;
  status: 'active' | 'disabled';
  createdAt: number | null;
  lastUsed: number | null;
  useCount: number;
}

export interface AdminFanqieDevices {
  enabled: boolean;
  targetSize: number;
  maxPoolSize: number;
  devices: AdminFanqieDevice[];
}

interface PageResult<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

function query(params: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') search.set(key, String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : '';
}

export function getAdminOverview(): Promise<AdminOverview> {
  return siteFetch<AdminOverview>('/admin/overview');
}

export function getAdminStats(params: {
  from: string;
  to: string;
}): Promise<AdminStatsSummary> {
  return siteFetch<AdminStatsSummary>(`/admin/stats${query(params)}`);
}

export function getAdminUserStats(
  id: number,
  params: { from: string; to: string },
): Promise<StatsSummary> {
  return siteFetch<StatsSummary>(
    `/admin/users/${id}/stats${query(params)}`,
  );
}

export function listAdminUsers(params: {
  q?: string;
  role?: string;
  status?: string;
  page?: number;
  pageSize?: number;
}): Promise<PageResult<AdminUserSummary>> {
  return siteFetch(`/admin/users${query(params)}`);
}

export function getAdminUser(id: number): Promise<AdminUserDetail> {
  return siteFetch(`/admin/users/${id}`);
}

export function revealAdminBinding(
  id: number,
  provider: 'myuko' | 'jm' | 'wenku8',
  part: 'credentials' | 'session',
): Promise<AdminBindingReveal> {
  return siteFetch(`/admin/users/${id}/bindings/${provider}/reveal`, {
    method: 'POST',
    body: { part },
  });
}

export function createAdminUser(input: {
  username: string;
  nickname?: string;
  password?: string;
  role?: 'admin' | 'user';
  status?: 'active' | 'disabled';
}): Promise<{ user: AdminUserSummary; initialPassword?: string }> {
  return siteFetch('/admin/users', { method: 'POST', body: input });
}

export function updateAdminUser(
  id: number,
  changes: {
    username?: string;
    nickname?: string;
    role?: 'admin' | 'user';
    status?: 'active' | 'disabled';
  },
): Promise<{ user: AdminUserSummary }> {
  return siteFetch(`/admin/users/${id}`, {
    method: 'PATCH',
    body: changes,
  });
}

export function deleteAdminUser(
  id: number,
  confirmUsername: string,
): Promise<{ ok: boolean }> {
  return siteFetch(`/admin/users/${id}`, {
    method: 'DELETE',
    body: { confirmUsername },
  });
}

export interface AdminBatchResult {
  updated: number;
  skipped: { id: number; reason: string }[];
}

export function batchAdminUsers(
  action: 'disable' | 'enable' | 'revoke-sessions',
  ids: number[],
): Promise<AdminBatchResult> {
  return siteFetch('/admin/users/batch', {
    method: 'POST',
    body: { action, ids },
  });
}

export function deleteAdminUserCollection(
  id: number,
  kind: string,
  key: string,
): Promise<{ ok: boolean }> {
  return siteFetch(
    `/admin/users/${id}/collections?kind=${encodeURIComponent(kind)}&key=${encodeURIComponent(key)}`,
    { method: 'DELETE' },
  );
}

export function resetAdminUserPassword(
  id: number,
): Promise<{ password: string }> {
  return siteFetch(`/admin/users/${id}/reset-password`, { method: 'POST' });
}

export function revokeAdminUserSessions(id: number): Promise<{ ok: boolean }> {
  return siteFetch(`/admin/users/${id}/revoke-sessions`, { method: 'POST' });
}

export function getAdminUserCollections(
  id: number,
  kind: string,
): Promise<AdminCollectionResult> {
  return siteFetch(`/admin/users/${id}/collections?kind=${encodeURIComponent(kind)}`);
}

export function getAllAdminUserCollections(
  id: number,
): Promise<{ results: AdminCollectionResult[] }> {
  return siteFetch(`/admin/users/${id}/collections?kind=all`);
}

export function listAdminInvites(params: {
  status?: string;
  q?: string;
  page?: number;
  pageSize?: number;
}): Promise<PageResult<AdminInvite>> {
  return siteFetch(`/admin/invites${query(params)}`);
}

export function createAdminInvites(input: {
  count: number;
  expiresInDays: number;
  note: string;
}): Promise<{ items: AdminInvite[] }> {
  return siteFetch('/admin/invites', { method: 'POST', body: input });
}

export function revokeAdminInvite(id: number): Promise<{ invite: AdminInvite }> {
  return siteFetch(`/admin/invites/${id}/revoke`, { method: 'POST' });
}

export function updateAdminInvite(
  id: number,
  changes: { note?: string; expiresInDays?: number },
): Promise<{ invite: AdminInvite }> {
  return siteFetch(`/admin/invites/${id}`, {
    method: 'PATCH',
    body: changes,
  });
}

export function deleteAdminInvite(id: number): Promise<{ ok: boolean }> {
  return siteFetch(`/admin/invites/${id}`, { method: 'DELETE' });
}

export function batchAdminInvites(
  action: 'revoke' | 'delete',
  ids: number[],
): Promise<AdminBatchResult> {
  return siteFetch('/admin/invites/batch', {
    method: 'POST',
    body: { action, ids },
  });
}

export function listAdminLogs(params: {
  action?: string;
  actor?: string;
  q?: string;
  from?: string;
  to?: string;
  page?: number;
  pageSize?: number;
}): Promise<PageResult<AdminAuditLog>> {
  return siteFetch(`/admin/logs${query(params)}`);
}

export async function exportAdminLogs(params: {
  action?: string;
  actor?: string;
  q?: string;
  from?: string;
  to?: string;
}): Promise<Blob> {
  let response: Response;
  try {
    response = await fetch(`/api/admin/logs/export${query(params)}`, {
      credentials: 'include',
      headers: { accept: 'text/csv' },
    });
  } catch {
    throw new SiteApiError('网络连接失败，请稍后再试', 0, 'network_error');
  }
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as {
      error?: unknown;
      message?: unknown;
    };
    throw new SiteApiError(
      typeof body.message === 'string' ? body.message : '日志导出失败',
      response.status,
      typeof body.error === 'string' ? body.error : 'export_failed',
    );
  }
  return response.blob();
}

export function cleanupAdminLogs(days: number): Promise<{ deleted: number }> {
  return siteFetch('/admin/logs/cleanup', {
    method: 'POST',
    body: { days },
  });
}

export function getAdminFanqieDevices(): Promise<AdminFanqieDevices> {
  return siteFetch('/admin/fanqie/devices');
}

export function replaceAdminFanqieDevice(
  deviceId: string,
): Promise<{ device: AdminFanqieDevice }> {
  return siteFetch('/admin/fanqie/devices/replace', {
    method: 'POST',
    body: { deviceId },
  });
}

export type OutboundChannel =
  | 'gallery'
  | 'galgame'
  | 'jm'
  | 'myuko'
  | 'fanqie'
  | 'imagebed'
  | 'wenku8';

export type OutboundMode = 'direct' | 'proxy';

export type OutboundChannels = Record<OutboundChannel, OutboundMode>;

export interface AdminImagebedSettings {
  base: string;
  listToken: string;
  uploadToken: string;
}

export interface AdminWenku8ServiceStatus {
  configured: boolean;
  status: 'none' | 'linked' | 'needs_relogin';
  usernameMasked: string;
  lastVerifiedAt: number | null;
  lastLoginAt: number | null;
}

export interface AdminWenku8Captcha {
  flowId: string;
  captchaDataUrl: string;
  expiresAt: number;
}

export interface AdminSettings {
  outboundProxyUrl: string;
  outboundChannels: OutboundChannels;
  imagebed: AdminImagebedSettings;
  wenku8: AdminWenku8ServiceStatus;
}

export function startAdminWenku8Captcha(): Promise<AdminWenku8Captcha> {
  return siteFetch('/admin/wenku8/captcha', {
    method: 'POST',
    body: {},
  });
}

export function refreshAdminWenku8Captcha(
  flowId: string,
): Promise<AdminWenku8Captcha> {
  return siteFetch('/admin/wenku8/captcha/refresh', {
    method: 'POST',
    body: { flowId },
  });
}

export function loginAdminWenku8(input: {
  flowId: string;
  username: string;
  password: string;
  checkcode: string;
  savePassword: boolean;
}): Promise<{ ok: boolean; service: AdminWenku8ServiceStatus }> {
  return siteFetch('/admin/wenku8/login', {
    method: 'POST',
    body: input,
  });
}

export function verifyAdminWenku8(): Promise<{
  ok: boolean;
  service: AdminWenku8ServiceStatus;
}> {
  return siteFetch('/admin/wenku8/verify', {
    method: 'POST',
    body: {},
  });
}

export function clearAdminWenku8(): Promise<{
  ok: boolean;
  service: AdminWenku8ServiceStatus;
}> {
  return siteFetch('/admin/wenku8', {
    method: 'DELETE',
  });
}

export function getAdminSettings(): Promise<AdminSettings> {
  return siteFetch('/admin/settings');
}

export function updateAdminSettings(input: {
  outboundProxyUrl: string;
  outboundChannels?: OutboundChannels;
  imagebed?: AdminImagebedSettings;
}): Promise<AdminSettings & { ok: boolean }> {
  return siteFetch('/admin/settings', {
    method: 'PATCH',
    body: input,
  });
}

export function resetAdminImagebed(): Promise<{
  ok: boolean;
  imagebed: AdminImagebedSettings;
}> {
  return siteFetch('/admin/settings/imagebed', { method: 'DELETE' });
}
