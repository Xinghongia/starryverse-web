import {
  Calendar,
  ChartLine,
  Check,
  Cloud,
  Copy,
  KeyRound,
  Link2,
  LogOut,
  Monitor,
  Pencil,
  RefreshCw,
  Shield,
  User,
} from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useCloudSync } from '../../app/providers/cloud-sync-context';
import { useSiteAuth } from '../../app/providers/site-auth-context';
import { Mascot } from '../../components/brand/Mascot';
import { Stamp } from '../../components/brand/Stamp';
import { PageContainer } from '../../components/layout/PageContainer';
import { Avatar } from '../../components/ui/Avatar';
import { Button } from '../../components/ui/Button';
import { buttonClassName } from '../../components/ui/buttonStyles';
import { Skeleton } from '../../components/ui/Skeleton';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import {
  markFavoritesMigrated,
  readAnimeFavorites,
  replaceAnimeFavorites,
  type AnimeFavorite,
} from '../../lib/favorites/anime-favorites';
import { siteFetch } from '../../lib/site/api';
import type { SiteSessionItem } from '../../lib/site/types';
import { statsAddDays, statsToday } from '../../lib/stats/date';
import { formatStatsDuration } from '../../lib/stats/format';
import { summarizeLocal } from '../../lib/stats/store';
import { GalgameAccountCard } from '../galgame/GalgameAccountCard';
import { GalleryAccountCard } from '../gallery/GalleryAccountCard';
import { LightNovelAccountCard } from '../lightnovel/LightNovelAccountCard';
import { MangaAccountCard } from '../manga/MangaAccountCard';
import { AvatarUploader } from './AvatarUploader';
import auth from './LoginPage.module.css';
import styles from './AccountPage.module.css';

const CLOUD_LABELS: Record<string, string> = {
  shelf: '书架',
  anime_history: '动漫历史',
  novel_progress: '阅读进度',
  lightnovel_progress: '轻小说进度',
  audio_progress: '听书进度',
  anime_favorites: '动漫收藏',
  drama_history: '短剧历史',
  drama_favorites: '短剧收藏',
  manga_favorites: '漫画收藏',
  manga_history: '漫画历史',
  gallery_favorites: '美图收藏',
  gallery_history: '美图历史',
};

const FAVORITE_KINDS = [
  'anime_favorites',
  'drama_favorites',
  'manga_favorites',
  'gallery_favorites',
] as const;

const HISTORY_KINDS = [
  'anime_history',
  'novel_progress',
  'lightnovel_progress',
  'audio_progress',
  'drama_history',
  'manga_history',
  'gallery_history',
] as const;

function sumCounts(
  counts: Record<string, number>,
  kinds: readonly string[],
): number {
  return kinds.reduce((sum, kind) => sum + (counts[kind] ?? 0), 0);
}

function formatTime(value: number | null): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function AccountPage() {
  useDocumentTitle('个人中心');
  const {
    user,
    status,
    myuko,
    manga,
    gallery,
    counts,
    avatarUploadEnabled,
    refresh,
    logout,
    isAdmin,
  } = useSiteAuth();
  const cloud = useCloudSync();
  const navigate = useNavigate();

  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [sessions, setSessions] = useState<SiteSessionItem[]>([]);
  const [sessionsLoading, setSessionsLoading] = useState(false);
  const [sessionsError, setSessionsError] = useState('');
  const [loggingOut, setLoggingOut] = useState(false);
  const [mirrorBusy, setMirrorBusy] = useState(false);
  const [profileNickname, setProfileNickname] = useState('');
  const [profileBio, setProfileBio] = useState('');
  const [profileSaving, setProfileSaving] = useState(false);
  const [uidCopied, setUidCopied] = useState(false);
  const [revokingOthers, setRevokingOthers] = useState(false);
  const [cloudExpanded, setCloudExpanded] = useState(false);

  const loadSessions = useCallback(async () => {
    if (!user) return;
    setSessionsLoading(true);
    setSessionsError('');
    try {
      const data = await siteFetch<{ items: SiteSessionItem[] }>(
        '/auth/sessions',
      );
      setSessions(data.items);
    } catch (err) {
      setSessionsError(err instanceof Error ? err.message : '登录设备加载失败');
    } finally {
      setSessionsLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(''), 3600);
    return () => window.clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect
    void loadSessions();
  }, [loadSessions]);

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect
    setProfileNickname(user?.nickname ?? '');
    // oxlint-disable-next-line react/set-state-in-effect
    setProfileBio(user?.bio ?? '');
  }, [user?.nickname, user?.bio]);

  const handleProfile = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (profileSaving || !user) return;
    setProfileSaving(true);
    setError('');
    try {
      await siteFetch('/me', {
        method: 'PATCH',
        body: {
          nickname: profileNickname.trim(),
          bio: profileBio.trim(),
        },
      });
      await refresh();
      setNotice('个人资料已更新');
    } catch (err) {
      setError(err instanceof Error ? err.message : '个人资料保存失败');
    } finally {
      setProfileSaving(false);
    }
  };

  const copyUid = async () => {
    if (!user) return;
    try {
      await navigator.clipboard.writeText(String(user.id));
      setUidCopied(true);
      window.setTimeout(() => setUidCopied(false), 1800);
    } catch {
      setError('复制失败，请手动选中 UID');
    }
  };

  const handleRevokeOthers = async () => {
    const others = sessions.filter((item) => !item.current);
    if (others.length === 0 || revokingOthers) return;
    setRevokingOthers(true);
    try {
      for (const item of others) {
        await siteFetch(`/auth/sessions/${item.id}`, { method: 'DELETE' });
      }
      setNotice(`已让 ${others.length} 台其他设备下线`);
      await loadSessions();
    } catch (err) {
      setError(err instanceof Error ? err.message : '下线其他设备失败');
    } finally {
      setRevokingOthers(false);
    }
  };

  const handlePassword = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (passwordBusy) return;
    if (!oldPassword || !newPassword) {
      setError('请填写旧密码和新密码');
      return;
    }
    if (newPassword.length < 8) {
      setError('新密码至少 8 位');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('两次输入的新密码不一致');
      return;
    }
    setPasswordBusy(true);
    setError('');
    try {
      await siteFetch<{ ok: boolean }>('/auth/password', {
        method: 'POST',
        body: { oldPassword, newPassword },
      });
      setOldPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordOpen(false);
      setNotice('密码已修改，其他设备的登录已失效');
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : '修改密码失败');
    } finally {
      setPasswordBusy(false);
    }
  };

  const handleRevoke = async (item: SiteSessionItem) => {
    try {
      await siteFetch<{ ok: boolean }>(`/auth/sessions/${item.id}`, {
        method: 'DELETE',
      });
      if (item.current) {
        await logout();
        navigate('/login', { replace: true });
        return;
      }
      setNotice('已让该设备下线');
      await loadSessions();
    } catch (err) {
      setError(err instanceof Error ? err.message : '下线失败');
    }
  };

  const handleMirrorFavorites = async () => {
    if (mirrorBusy || !user) return;
    setMirrorBusy(true);
    setError('');
    try {
      const { myukoApi } = await import('../../lib/myuko/browser');
      const all: {
        targetId: string;
        videoName: string;
        coverUrl: string;
        createdAt: number;
        typeItemName?: string;
        updateSchedule?: string;
        currentEpisodes?: number;
        episodeNum?: string;
        watchProgress?: string;
      }[] = [];
      let page = 1;
      let pages = 1;
      do {
        const data = await myukoApi.favoriteList(page, 50);
        all.push(...data.items);
        pages = data.pages;
        page += 1;
      } while (page <= pages && page <= 10 && all.length < 500);

      const current = readAnimeFavorites();
      const seen = new Set(current.map((item) => item.videoId));
      const merged: AnimeFavorite[] = [...current];
      for (const item of all) {
        if (!item.targetId || seen.has(item.targetId)) continue;
        seen.add(item.targetId);
        merged.push({
          videoId: item.targetId,
          videoName: item.videoName,
          coverUrl: item.coverUrl,
          createdAt: item.createdAt || Date.now(),
          updatedAt: Date.now(),
          typeItemName: item.typeItemName,
          updateSchedule: item.updateSchedule,
          currentEpisodes: item.currentEpisodes,
          episodeNum: item.episodeNum,
          watchProgress: item.watchProgress,
        });
      }
      replaceAnimeFavorites(merged);
      markFavoritesMigrated(user.id);
      await cloud.syncNow();
      setNotice(
        `已把 ${merged.length} 部动漫收藏放进账号云端${
          all.length >= 500 ? '（只导入了前 500 部）' : ''
        }`,
      );
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : '导入动漫收藏失败');
    } finally {
      setMirrorBusy(false);
    }
  };

  const handleLogout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await logout();
      navigate('/', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : '退出登录失败');
      setLoggingOut(false);
    }
  };

  if (status === 'loading') {
    return (
      <PageContainer className={auth.page}>
        <div className={styles.wrap}>
          <Skeleton className={styles.skeletonHeader} />
          <div className={styles.grid}>
            <Skeleton className={styles.skeletonCard} />
            <Skeleton className={styles.skeletonCard} />
          </div>
        </div>
      </PageContainer>
    );
  }

  if (!user) {
    return (
      <PageContainer className={auth.page}>
        <div className={styles.gate}>
          <Mascot size={104} />
          <Stamp tone="sakura" rotate={-2}>
            MEMBERS ONLY
          </Stamp>
          <h1>登录后管理本站账号</h1>
          <p>
            本站账号用于云端书架、阅读记录和后台；动漫共和国账号在登录后单独绑定。
          </p>
          <div className={styles.gateActions}>
            <Link
              to={`/login?redirect=${encodeURIComponent('/account')}`}
              className={buttonClassName('primary', 'md')}
            >
              去登录
            </Link>
            <Link
              to={`/register?redirect=${encodeURIComponent('/account')}`}
              className={buttonClassName('secondary', 'md')}
            >
              用邀请码注册
            </Link>
          </div>
        </div>
      </PageContainer>
    );
  }

  const cloudEntries = Object.entries(CLOUD_LABELS).map(([kind, label]) => ({
    kind,
    label,
    value: counts[kind] ?? 0,
  }));
  const cloudSummary = [
    { id: 'favorites', label: '收藏', value: sumCounts(counts, FAVORITE_KINDS) },
    { id: 'shelf', label: '书架', value: counts.shelf ?? 0 },
    { id: 'history', label: '历史', value: sumCounts(counts, HISTORY_KINDS) },
    {
      id: 'total',
      label: '云端总计',
      value: Object.values(counts).reduce(
        (sum, value) => sum + (Number(value) || 0),
        0,
      ),
    },
  ];

  const statsTodayKey = statsToday();
  const statsTodaySummary = summarizeLocal(
    user.id,
    statsTodayKey,
    statsTodayKey,
  );
  const statsRecentSummary = summarizeLocal(
    user.id,
    statsAddDays(statsTodayKey, -364),
    statsTodayKey,
  );

  return (
    <PageContainer className={auth.page}>
      <div className={styles.wrap}>
        <section className={`${styles.headerCard} corner-ticks`}>
          <Avatar
            src={
              user.avatarUrl ||
              (myuko.status === 'linked' ? myuko.avatar : '')
            }
            name={user.nickname || user.username}
            size={76}
          />
          <div className={styles.headInfo}>
            <span className={styles.kicker}>ACCOUNT / 会员证</span>
            <h1>{user.nickname || user.username}</h1>
            <p>
              @{user.username} · UID {user.id}
              {isAdmin ? ' · 管理员' : ' · 普通用户'}
            </p>
            {user.bio && <p className={styles.bio}>{user.bio}</p>}
            <div className={styles.badges}>
              <span>{isAdmin ? 'ADMIN' : 'MEMBER'}</span>
              <span>加入于 {formatTime(user.createdAt)}</span>
              {myuko.status === 'linked' && <span>动漫已绑定</span>}
              {manga.enabled && <span>漫画已开启</span>}
              {gallery.enabled && <span>美图已开启</span>}
            </div>
          </div>
          <div className={styles.headerActions}>
            {isAdmin && (
              <Link to="/admin" className={buttonClassName('secondary', 'sm')}>
                <Shield size={14} />
                后台管理
              </Link>
            )}
            <Button
              variant="secondary"
              icon={<LogOut size={15} />}
              disabled={loggingOut}
              onClick={() => void handleLogout()}
            >
              {loggingOut ? '退出中…' : '退出登录'}
            </Button>
          </div>
        </section>

        {user.mustChangePassword && (
          <p className={styles.warning}>
            当前还是管理员设置的初始密码，建议立即修改。
          </p>
        )}
        {notice && <p className={styles.notice}>{notice}</p>}
        {error && <p className={auth.error}>{error}</p>}

        <section className={styles.card}>
          <header className={styles.cardHead}>
            <div>
              <h2>个人资料</h2>
              <p>头像会上传到图床；昵称和简介会显示在个人中心和后台。</p>
            </div>
            <Pencil size={18} />
          </header>
          <AvatarUploader
            user={user}
            enabled={avatarUploadEnabled}
            fallbackSrc={myuko.status === 'linked' ? myuko.avatar : ''}
            onNotice={setNotice}
          />
          <form className={styles.profileForm} onSubmit={handleProfile}>
            <label>
              <span>昵称</span>
              <input
                value={profileNickname}
                maxLength={24}
                onChange={(event) => {
                  setProfileNickname(event.target.value);
                  if (error) setError('');
                }}
                disabled={profileSaving}
              />
            </label>
            <label>
              <span>个人简介</span>
              <textarea
                value={profileBio}
                maxLength={160}
                rows={3}
                placeholder="介绍一下自己，最多 160 字"
                onChange={(event) => {
                  setProfileBio(event.target.value);
                  if (error) setError('');
                }}
                disabled={profileSaving}
              />
            </label>
            <div className={styles.formActions}>
              <Button type="submit" variant="primary" disabled={profileSaving}>
                {profileSaving ? '保存中…' : '保存资料'}
              </Button>
              <span className={styles.hint}>{profileBio.length}/160</span>
            </div>
          </form>
        </section>

        <div className={styles.grid}>
          <section className={styles.card}>
            <header className={styles.cardHead}>
              <h2>账号信息</h2>
              <User size={18} />
            </header>
            <dl className={styles.infoList}>
              <div>
                <dt>UID</dt>
                <dd className={styles.uidValue}>
                  {user.id}
                  <button
                    type="button"
                    className={styles.copyButton}
                    onClick={() => void copyUid()}
                    aria-label="复制 UID"
                  >
                    {uidCopied ? <Check size={12} /> : <Copy size={12} />}
                    {uidCopied ? '已复制' : '复制'}
                  </button>
                </dd>
              </div>
              <div>
                <dt>用户名</dt>
                <dd>{user.username}</dd>
              </div>
              <div>
                <dt>昵称</dt>
                <dd>{user.nickname || '未设置'}</dd>
              </div>
              <div>
                <dt>角色</dt>
                <dd>{isAdmin ? '管理员' : '普通用户'}</dd>
              </div>
              <div>
                <dt>注册时间</dt>
                <dd>{formatTime(user.createdAt)}</dd>
              </div>
              <div>
                <dt>最近登录</dt>
                <dd>{formatTime(user.lastLoginAt)}</dd>
              </div>
              <div>
                <dt>最近登录 IP</dt>
                <dd>{user.lastLoginIp || '—'}</dd>
              </div>
              <div>
                <dt>登录设备</dt>
                <dd>{user.lastLoginUserAgent || '—'}</dd>
              </div>
            </dl>
          </section>

          <section className={styles.card}>
            <header className={styles.cardHead}>
              <h2>云端数据</h2>
              <Cloud size={18} />
            </header>
            <div className={styles.stats}>
              {cloudSummary.map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  className={styles.stat}
                  aria-expanded={cloudExpanded}
                  onClick={() => setCloudExpanded((value) => !value)}
                >
                  <strong>{entry.value}</strong>
                  <span>{entry.label}</span>
                </button>
              ))}
            </div>
            <p className={styles.hint}>
              点击任意汇总卡片查看分类明细。
            </p>
            {cloudExpanded && (
              <div className={styles.cloudDetails}>
                {cloudEntries.map((entry) => (
                  <div key={entry.kind} className={styles.cloudDetail}>
                    <strong>{entry.value}</strong>
                    <span>{entry.label}</span>
                  </div>
                ))}
              </div>
            )}
            <p className={styles.hint}>
              {cloud.status === 'syncing'
                ? '正在和云端合并本机与账号数据…'
                : cloud.status === 'error'
                  ? `云端同步失败：${cloud.error}`
                  : cloud.lastSyncedAt
                    ? `上次同步：${formatTime(cloud.lastSyncedAt)}${
                        cloud.pending > 0 ? ` · 待上传 ${cloud.pending} 条` : ''
                      }`
                    : '登录后会自动合并本机与云端数据；本机数据仍会保留。'}
            </p>
            <div className={styles.cardActions}>
              <Button
                variant="secondary"
                size="sm"
                icon={<RefreshCw size={13} />}
                disabled={cloud.status === 'syncing'}
                onClick={() => void cloud.syncNow()}
              >
                {cloud.status === 'syncing' ? '同步中…' : '立即同步'}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                icon={<RefreshCw size={13} />}
                onClick={() => void refresh()}
              >
                刷新账号
              </Button>
            </div>
          </section>
        </div>

        <section className={styles.card}>
          <header className={styles.cardHead}>
            <div>
              <h2>阅读统计</h2>
              <p>本机记录的阅读/观看时长；登录后自动同步到账号云端。</p>
            </div>
            <ChartLine size={18} />
          </header>
          <div className={styles.stats}>
            <div className={styles.stat}>
              <strong>{formatStatsDuration(statsTodaySummary.totalSeconds)}</strong>
              <span>今日</span>
            </div>
            <div className={styles.stat}>
              <strong>{statsRecentSummary.currentStreak} 天</strong>
              <span>当前连续</span>
            </div>
            <div className={styles.stat}>
              <strong>{formatStatsDuration(statsRecentSummary.totalSeconds)}</strong>
              <span>近一年</span>
            </div>
            <div className={styles.stat}>
              <strong>{statsRecentSummary.activeDays} 天</strong>
              <span>活跃天数</span>
            </div>
          </div>
          <p className={styles.hint}>
            单部作品累计超过 5 分钟才计入「读过 / 看过」。
          </p>
          <div className={styles.cardActions}>
            <Link to="/stats" className={buttonClassName('secondary', 'sm')}>
              查看完整统计
            </Link>
          </div>
        </section>

        <section className={styles.card}>
          <header className={styles.cardHead}>
            <div>
              <h2>动漫共和国绑定</h2>
              <p>评论、弹幕需要绑定动漫共和国账号；绑定后动漫收藏也会同步官方云端。</p>
            </div>
            <Link2 size={18} />
          </header>
          <div className={styles.bindRow}>
            <Avatar
              src={myuko.status === 'linked' ? myuko.avatar : ''}
              name={myuko.nickname || '未绑定'}
              size={52}
            />
            <div className={styles.bindInfo}>
              <strong>
                {myuko.status === 'linked'
                  ? myuko.nickname || '已绑定'
                  : myuko.status === 'needs_relogin'
                    ? '需要重新登录动漫共和国'
                    : '还没有绑定'}
              </strong>
              <span>
                {myuko.status === 'linked'
                  ? `绑定时间：${formatTime(myuko.linkedAt)}`
                  : '绑定后换设备可自动恢复；不会保存你的动漫共和国密码。'}
              </span>
            </div>
            <div className={styles.cardActions}>
              {myuko.status === 'linked' && (
                <Button
                  variant="secondary"
                  size="sm"
                  icon={<RefreshCw size={13} />}
                  disabled={mirrorBusy}
                  onClick={() => void handleMirrorFavorites()}
                >
                  {mirrorBusy ? '导入中…' : '导入动漫收藏'}
                </Button>
              )}
              <Link
                to={`/account/link-myuko?redirect=${encodeURIComponent('/account')}`}
                className={buttonClassName('primary', 'sm')}
              >
                {myuko.status === 'linked' ? '管理绑定' : '去绑定'}
              </Link>
            </div>
          </div>
          {myuko.status === 'linked' && (
            <p className={styles.hint}>
              动漫收藏以本站账号云端为准，动漫共和国只是镜像；导入不会删除那边的收藏。
            </p>
          )}
        </section>

        <MangaAccountCard />
        <GalleryAccountCard />
        <GalgameAccountCard />
        <LightNovelAccountCard />

        <div className={styles.grid}>
          <section className={styles.card}>
            <header className={styles.cardHead}>
              <div>
                <h2>修改密码</h2>
                <p>修改后其他设备的登录会失效，当前设备保持登录。</p>
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setPasswordOpen((value) => !value);
                  setError('');
                }}
              >
                {passwordOpen ? '收起' : '展开'}
              </Button>
            </header>
            {passwordOpen && (
              <form className={styles.passwordForm} onSubmit={handlePassword}>
                <label className={auth.field}>
                  <span className={auth.label}>旧密码</span>
                  <span className={auth.inputWrap}>
                    <KeyRound size={17} className={auth.inputIcon} />
                    <input
                      type="password"
                      value={oldPassword}
                      onChange={(event) => {
                        setOldPassword(event.target.value);
                        if (error) setError('');
                      }}
                      autoComplete="current-password"
                      disabled={passwordBusy}
                    />
                  </span>
                </label>
                <label className={auth.field}>
                  <span className={auth.label}>新密码</span>
                  <span className={auth.inputWrap}>
                    <KeyRound size={17} className={auth.inputIcon} />
                    <input
                      type="password"
                      value={newPassword}
                      onChange={(event) => {
                        setNewPassword(event.target.value);
                        if (error) setError('');
                      }}
                      autoComplete="new-password"
                      disabled={passwordBusy}
                    />
                  </span>
                </label>
                <label className={auth.field}>
                  <span className={auth.label}>确认新密码</span>
                  <span className={auth.inputWrap}>
                    <KeyRound size={17} className={auth.inputIcon} />
                    <input
                      type="password"
                      value={confirmPassword}
                      onChange={(event) => {
                        setConfirmPassword(event.target.value);
                        if (error) setError('');
                      }}
                      autoComplete="new-password"
                      disabled={passwordBusy}
                    />
                  </span>
                </label>
                <div className={styles.formActions}>
                  <Button type="submit" variant="primary" disabled={passwordBusy}>
                    {passwordBusy ? '提交中…' : '修改密码'}
                  </Button>
                </div>
              </form>
            )}
          </section>

          <section className={styles.card}>
            <header className={styles.cardHead}>
              <div>
                <h2>登录设备</h2>
                <p>最多保留 30 天；发现陌生设备可以直接下线。</p>
              </div>
              <div className={styles.cardActions}>
                {sessions.some((item) => !item.current) && (
                  <Button
                    variant="ghost"
                    size="sm"
                    icon={<LogOut size={13} />}
                    disabled={revokingOthers}
                    onClick={() => void handleRevokeOthers()}
                  >
                    {revokingOthers ? '下线中…' : '下线其他设备'}
                  </Button>
                )}
                <Button
                  variant="ghost"
                  size="sm"
                  icon={<RefreshCw size={13} />}
                  disabled={sessionsLoading}
                  onClick={() => void loadSessions()}
                >
                  刷新
                </Button>
              </div>
            </header>
            {sessionsError && <p className={auth.error}>{sessionsError}</p>}
            {sessionsLoading && sessions.length === 0 ? (
              <p className={styles.hint}>正在加载登录设备…</p>
            ) : sessions.length === 0 ? (
              <p className={styles.hint}>暂时没有可显示的登录设备。</p>
            ) : (
              <ul className={styles.sessionList}>
                {sessions.map((item) => (
                  <li key={item.id} className={styles.sessionRow}>
                    <Monitor size={16} />
                    <div className={styles.sessionInfo}>
                      <strong>
                        {item.ip || '未知 IP'}
                        {item.current ? ' · 当前设备' : ''}
                      </strong>
                      <span>
                        最近活动 {formatTime(item.lastSeenAt)}
                        {item.userAgent ? ` · ${item.userAgent.slice(0, 48)}` : ''}
                      </span>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => void handleRevoke(item)}
                    >
                      {item.current ? '退出' : '下线'}
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <p className={styles.footHint}>
          <Calendar size={13} /> 本站账号与动漫共和国、JM 是不同身份；绑定只保存加密后的上游会话，不保存密码。
        </p>
      </div>
    </PageContainer>
  );
}
