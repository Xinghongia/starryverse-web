import {
  ArrowLeft,
  Ban,
  Copy,
  Eye,
  KeyRound,
  LogOut,
  Monitor,
  Pencil,
  RefreshCw,
  Shield,
  ShieldOff,
  Smartphone,
  Tablet,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ErrorState } from '../../components/feedback/ErrorState';
import { Avatar } from '../../components/ui/Avatar';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { Skeleton } from '../../components/ui/Skeleton';
import { Tabs } from '../../components/ui/Tabs';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import {
  deleteAdminUser,
  deleteAdminUserCollection,
  getAllAdminUserCollections,
  getAdminUser,
  getAdminUserCollections,
  resetAdminUserPassword,
  revealAdminBinding,
  revokeAdminUserSessions,
  updateAdminUser,
  type AdminBindingReveal,
  type AdminBindingSummary,
  type AdminCollectionItem,
  type AdminCollectionResult,
  type AdminUserDetail,
} from '../../lib/site/admin-api';
import { AdminUserStatsPanel } from './AdminUserStatsPanel';
import {
  describeUserAgent,
  formatAdminTime,
  formatSessionIp,
  ROLE_LABELS,
  STATUS_LABELS,
} from './labels';
import styles from './admin.module.css';

interface AdminMediaTab {
  id: string;
  label: string;
  /** 空表示这一类暂时没有云端数据。 */
  kind?: string;
}

interface AdminCloudGroup {
  id: 'favorites' | 'shelf' | 'history';
  label: string;
  kinds: string[];
  media: AdminMediaTab[];
}

const CLOUD_GROUPS: AdminCloudGroup[] = [
  {
    id: 'favorites',
    label: '收藏',
    kinds: [
      'anime_favorites',
      'drama_favorites',
      'manga_favorites',
      'gallery_favorites',
    ],
    media: [
      { id: 'anime', label: '动漫', kind: 'anime_favorites' },
      { id: 'drama', label: '短剧', kind: 'drama_favorites' },
      { id: 'manga', label: '漫画', kind: 'manga_favorites' },
      { id: 'gallery', label: '美图', kind: 'gallery_favorites' },
    ],
  },
  {
    id: 'shelf',
    label: '书架',
    kinds: ['shelf'],
    media: [
      { id: 'novel', label: '小说', kind: 'shelf' },
      { id: 'lightnovel', label: '轻小说', kind: 'shelf' },
      { id: 'audio', label: '听书', kind: 'shelf' },
      { id: 'manga', label: '漫画', kind: 'shelf' },
    ],
  },
  {
    id: 'history',
    label: '历史',
    kinds: [
      'anime_history',
      'novel_progress',
      'lightnovel_progress',
      'audio_progress',
      'drama_history',
      'manga_history',
      'gallery_history',
    ],
    media: [
      { id: 'anime', label: '动漫', kind: 'anime_history' },
      { id: 'novel', label: '小说', kind: 'novel_progress' },
      {
        id: 'lightnovel',
        label: '轻小说',
        kind: 'lightnovel_progress',
      },
      { id: 'audio', label: '听书', kind: 'audio_progress' },
      { id: 'drama', label: '短剧', kind: 'drama_history' },
      { id: 'manga', label: '漫画', kind: 'manga_history' },
      { id: 'gallery', label: '美图', kind: 'gallery_history' },
    ],
  },
];

const SESSIONS_TAB = { id: 'sessions', label: '登录设备' };

const MEDIA_LABELS: Record<string, string> = {
  novel: '小说',
  lightnovel: '轻小说',
  audio: '听书',
  manga: '漫画',
  anime: '动漫',
  drama: '短剧',
  gallery: '美图',
};

const KIND_LABELS: Record<string, string> = {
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

interface ConfirmState {
  title: string;
  message: string;
  confirmLabel: string;
  run: () => Promise<void>;
}

function payloadString(
  payload: Record<string, unknown> | null,
  key: string,
): string {
  const value = payload?.[key];
  return typeof value === 'string' ? value : '';
}

function collectionTitle(item: AdminCollectionItem, kind: string): string {
  const payload = item.payload;
  if (kind === 'shelf') return payloadString(payload, 'title') || item.key;
  if (kind === 'anime_history') return payloadString(payload, 'videoName') || item.key;
  if (kind === 'novel_progress' || kind === 'lightnovel_progress') {
    return payloadString(payload, 'bookTitle') || item.key;
  }
  if (kind === 'audio_progress') return payloadString(payload, 'title') || item.key;
  if (kind === 'anime_favorites') return payloadString(payload, 'videoName') || item.key;
  if (kind === 'drama_history' || kind === 'drama_favorites') {
    return payloadString(payload, 'title') || item.key;
  }
  if (kind === 'manga_favorites' || kind === 'manga_history') {
    return payloadString(payload, 'title') || item.key;
  }
  if (kind === 'gallery_favorites' || kind === 'gallery_history') {
    return payloadString(payload, 'title') || item.key;
  }
  return item.key;
}

function shelfMediaType(item: AdminCollectionItem): string {
  const raw = payloadString(item.payload, 'mediaType');
  return raw === 'audio' || raw === 'manga' || raw === 'lightnovel'
    ? raw
    : 'novel';
}

function collectionMeta(item: AdminCollectionItem, kind: string): string {
  const payload = item.payload;
  if (kind === 'shelf') {
    return [
      MEDIA_LABELS[shelfMediaType(item)] ?? '小说',
      payloadString(payload, 'author'),
      `加入 ${formatAdminTime(Number(payload?.addedAt ?? item.updatedAt))}`,
    ]
      .filter(Boolean)
      .join(' · ');
  }
  if (kind === 'anime_history') {
    return [
      `第 ${Number(payload?.episodeNum ?? 0) || '?'} 集`,
      `${Math.round(Number(payload?.positionMs ?? 0) / 1000)} 秒`,
      `更新 ${formatAdminTime(item.updatedAt)}`,
    ].join(' · ');
  }
  if (kind === 'novel_progress') {
    return [
      payloadString(payload, 'chapterTitle'),
      `第 ${Number(payload?.index ?? 0) + 1} 章`,
      `更新 ${formatAdminTime(item.updatedAt)}`,
    ]
      .filter(Boolean)
      .join(' · ');
  }
  if (kind === 'lightnovel_progress') {
    const fraction = Math.min(
      1,
      Math.max(0, Number(payload?.fraction ?? 0)),
    );
    return [
      payloadString(payload, 'chapterTitle'),
      `第 ${Number(payload?.chapterIndex ?? 0) + 1} 章`,
      fraction > 0.01 ? `本章 ${Math.round(fraction * 100)}%` : '',
      `更新 ${formatAdminTime(item.updatedAt)}`,
    ]
      .filter(Boolean)
      .join(' · ');
  }
  if (kind === 'audio_progress') {
    const position = Math.max(0, Number(payload?.position ?? 0));
    return [
      payloadString(payload, 'chapterTitle'),
      `第 ${Number(payload?.index ?? 0) + 1} 章`,
      position > 0 ? `听到 ${Math.round(position)} 秒` : '',
      payloadString(payload, 'mode') === 'narrator' ? '真人讲书' : '智能朗读',
      `更新 ${formatAdminTime(item.updatedAt)}`,
    ]
      .filter(Boolean)
      .join(' · ');
  }
  if (kind === 'anime_favorites') {
    return `收藏于 ${formatAdminTime(Number(payload?.createdAt ?? item.updatedAt))}`;
  }
  if (kind === 'drama_history') {
    const kindLabel = payloadString(payload, 'kind') === 'manju' ? '漫剧' : '短剧';
    const episode = Number(payload?.episodeIndex ?? 0) + 1;
    const position = Math.max(0, Number(payload?.position ?? 0));
    return [
      kindLabel,
      `第 ${episode} 集`,
      position > 0 ? `看到 ${Math.round(position)} 秒` : '',
      `更新 ${formatAdminTime(item.updatedAt)}`,
    ]
      .filter(Boolean)
      .join(' · ');
  }
  if (kind === 'drama_favorites') {
    const kindLabel = payloadString(payload, 'kind') === 'manju' ? '漫剧' : '短剧';
    return [
      kindLabel,
      Number(payload?.episodeCount ?? 0) > 0
        ? `共 ${Number(payload?.episodeCount)} 集`
        : '',
      `收藏于 ${formatAdminTime(Number(payload?.createdAt ?? item.updatedAt))}`,
    ]
      .filter(Boolean)
      .join(' · ');
  }
  if (kind === 'manga_favorites') {
    return [
      payloadString(payload, 'author'),
      payloadString(payload, 'categorySub') || payloadString(payload, 'category'),
      `收藏于 ${formatAdminTime(Number(payload?.createdAt ?? item.updatedAt))}`,
    ]
      .filter(Boolean)
      .join(' · ');
  }
  if (kind === 'manga_history') {
    return [
      payloadString(payload, 'chapterName'),
      Number(payload?.total ?? 0) > 0
        ? `第 ${Number(payload?.page ?? 0) + 1}/${Number(payload?.total)} 页`
        : '',
      `更新 ${formatAdminTime(item.updatedAt)}`,
    ]
      .filter(Boolean)
      .join(' · ');
  }
  if (kind === 'gallery_favorites') {
    const photos = Number(payload?.photos ?? 0);
    const videos = Number(payload?.videos ?? 0);
    return [
      photos > 0 ? `${photos} 张` : '',
      videos > 0 ? `${videos} 段视频` : '',
      `收藏于 ${formatAdminTime(Number(payload?.createdAt ?? item.updatedAt))}`,
    ]
      .filter(Boolean)
      .join(' · ');
  }
  if (kind === 'gallery_history') {
    return `打开于 ${formatAdminTime(
      Number(payload?.viewedAt ?? item.updatedAt),
    )}`;
  }
  return formatAdminTime(item.updatedAt);
}

export function AdminUserDetailPage() {
  useDocumentTitle('用户详情');
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const userId = Number.parseInt(id, 10);

  const [detail, setDetail] = useState<AdminUserDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('shelf');
  const [media, setMedia] = useState('novel');
  const [statsVisited, setStatsVisited] = useState(false);
  const [records, setRecords] = useState<
    Record<string, AdminCollectionResult>
  >({});
  const [collectionLoading, setCollectionLoading] = useState(false);
  const [collectionError, setCollectionError] = useState('');
  const prefetchedRef = useRef('');
  const panelScrollRef = useRef<HTMLDivElement>(null);
  const [notice, setNotice] = useState('');
  const [actionError, setActionError] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const [temporary, setTemporary] = useState('');
  const [copied, setCopied] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [editUsername, setEditUsername] = useState('');
  const [editNickname, setEditNickname] = useState('');
  const [editBusy, setEditBusy] = useState(false);
  const [editError, setEditError] = useState('');
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState('');
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [revealTarget, setRevealTarget] = useState<{
    provider: 'myuko' | 'jm' | 'wenku8';
    part: 'credentials' | 'session';
  } | null>(null);
  const [revealData, setRevealData] = useState<AdminBindingReveal | null>(
    null,
  );
  const [revealLoading, setRevealLoading] = useState(false);
  const [revealError, setRevealError] = useState('');
  const [revealCountdown, setRevealCountdown] = useState(0);
  const [revealCopied, setRevealCopied] = useState('');
  const revealRequestRef = useRef(0);

  const load = useCallback(async () => {
    if (!Number.isFinite(userId)) {
      setError('用户编号不正确');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      setDetail(await getAdminUser(userId));
    } catch (err) {
      setError(err instanceof Error ? err.message : '用户资料加载失败');
    } finally {
      setLoading(false);
    }
  }, [userId]);

  const loadGroup = useCallback(async () => {
    const group = CLOUD_GROUPS.find((item) => item.id === tab);
    if (!Number.isFinite(userId) || !group) return;
    setCollectionLoading(true);
    setCollectionError('');
    try {
      const results = await Promise.all(
        group.kinds.map((kind) => getAdminUserCollections(userId, kind)),
      );
      setRecords(
        Object.fromEntries(results.map((result) => [result.kind, result])),
      );
    } catch (err) {
      setCollectionError(
        err instanceof Error ? err.message : '云端数据加载失败',
      );
    } finally {
      setCollectionLoading(false);
    }
  }, [userId, tab]);

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect
    void load();
  }, [load]);

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect
    void loadGroup();
  }, [loadGroup]);

  // 后台详情页一次把各分类都取回来缓存，切换 Tab 时直接显示，
  // 不会每次都先掉成骨架屏再长回来。
  useEffect(() => {
    if (!detail || !Number.isFinite(userId)) return;
    const key = String(userId);
    if (prefetchedRef.current === key) return;
    prefetchedRef.current = key;
    void getAllAdminUserCollections(userId)
      .then(({ results }) => {
        const next: Record<string, AdminCollectionResult> = {};
        for (const result of results) next[result.kind] = result;
        if (Object.keys(next).length > 0) {
          setRecords((previous) => ({ ...previous, ...next }));
        }
      })
      .catch(() => {
        // 预取失败不影响当前 Tab；点过去时会按单类再取一次。
      });
  }, [detail, userId]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(''), 3600);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const closeReveal = useCallback(() => {
    revealRequestRef.current += 1;
    setRevealTarget(null);
    setRevealData(null);
    setRevealError('');
    setRevealLoading(false);
    setRevealCountdown(0);
    setRevealCopied('');
  }, []);

  useEffect(() => {
    if (!revealData) return;
    const timer = window.setTimeout(() => closeReveal(), 30_000);
    const interval = window.setInterval(() => {
      setRevealCountdown((value) => Math.max(0, value - 1));
    }, 1000);
    return () => {
      window.clearTimeout(timer);
      window.clearInterval(interval);
    };
  }, [revealData, closeReveal]);

  const openReveal = (
    provider: 'myuko' | 'jm' | 'wenku8',
    part: 'credentials' | 'session',
  ) => {
    revealRequestRef.current += 1;
    setRevealTarget({ provider, part });
    setRevealData(null);
    setRevealError('');
    setRevealLoading(false);
    setRevealCountdown(0);
    setRevealCopied('');
  };

  const confirmReveal = async () => {
    if (!revealTarget || !Number.isFinite(userId)) return;
    const requestId = revealRequestRef.current + 1;
    revealRequestRef.current = requestId;
    setRevealLoading(true);
    setRevealError('');
    try {
      const data = await revealAdminBinding(
        userId,
        revealTarget.provider,
        revealTarget.part,
      );
      if (revealRequestRef.current !== requestId) return;
      setRevealData(data);
      setRevealCountdown(30);
    } catch (err) {
      if (revealRequestRef.current !== requestId) return;
      setRevealError(err instanceof Error ? err.message : '查看失败');
    } finally {
      if (revealRequestRef.current === requestId) {
        setRevealLoading(false);
      }
    }
  };

  const copyRevealValue = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setRevealCopied(key);
      window.setTimeout(() => {
        setRevealCopied((current) => (current === key ? '' : current));
      }, 1500);
    } catch {
      setRevealError('复制失败，请手动选中文本复制');
    }
  };

  const runAction = async (state: ConfirmState) => {
    setBusy(true);
    setActionError('');
    try {
      await state.run();
      await load();
      await loadGroup();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : '操作失败');
    } finally {
      setBusy(false);
      setConfirm(null);
    }
  };

  const askStatus = () => {
    if (!detail) return;
    const disabling = detail.user.status === 'active';
    setConfirm({
      title: disabling ? '停用这个账号？' : '恢复这个账号？',
      message: disabling
        ? '停用后所有登录设备会立即失效，用户无法再登录。'
        : '恢复后用户可以重新登录，历史数据不受影响。',
      confirmLabel: disabling ? '确认停用' : '确认恢复',
      run: async () => {
        await updateAdminUser(detail.user.id, {
          status: disabling ? 'disabled' : 'active',
        });
        setNotice(disabling ? '账号已停用' : '账号已恢复');
      },
    });
  };

  const askRole = () => {
    if (!detail) return;
    const demoting = detail.user.role === 'admin';
    setConfirm({
      title: demoting ? '取消管理员？' : '设为管理员？',
      message: demoting
        ? '取消后这个账号将无法进入 /admin；至少会保留一个管理员。'
        : '设为管理员后可以进入后台并查看用户云端数据。',
      confirmLabel: demoting ? '取消管理员' : '设为管理员',
      run: async () => {
        await updateAdminUser(detail.user.id, {
          role: demoting ? 'user' : 'admin',
        });
        setNotice(demoting ? '已取消管理员' : '已设为管理员');
      },
    });
  };

  const askReset = () => {
    if (!detail) return;
    setConfirm({
      title: '重置密码？',
      message:
        '会生成一个一次性临时密码，并让该用户所有设备下线。临时密码只显示一次。',
      confirmLabel: '生成临时密码',
      run: async () => {
        const result = await resetAdminUserPassword(detail.user.id);
        setTemporary(result.password);
        setNotice('临时密码已生成');
      },
    });
  };

  const askRevoke = () => {
    if (!detail) return;
    setConfirm({
      title: '强制所有设备下线？',
      message: '该用户需要重新登录，云端数据不受影响。',
      confirmLabel: '全部下线',
      run: async () => {
        await revokeAdminUserSessions(detail.user.id);
        setNotice('已让该用户全部设备下线');
      },
    });
  };

  const openEdit = () => {
    if (!detail) return;
    setEditUsername(detail.user.username);
    setEditNickname(detail.user.nickname);
    setEditError('');
    setEditOpen(true);
  };

  const saveEdit = async () => {
    if (!detail || editBusy) return;
    setEditBusy(true);
    setEditError('');
    try {
      await updateAdminUser(detail.user.id, {
        username: editUsername.trim(),
        nickname: editNickname.trim(),
      });
      setEditOpen(false);
      setNotice('用户资料已更新');
      await load();
    } catch (err) {
      setEditError(err instanceof Error ? err.message : '用户资料保存失败');
    } finally {
      setEditBusy(false);
    }
  };

  const askDeleteCollection = (kind: string, item: AdminCollectionItem) => {
    if (!detail) return;
    setConfirm({
      title: '删除这条云端记录？',
      message: `会从该用户的「${KIND_LABELS[kind] ?? kind}」中删除；用户下次同步会收到删除，不能在本机恢复。`,
      confirmLabel: '删除记录',
      run: async () => {
        await deleteAdminUserCollection(detail.user.id, kind, item.key);
        setNotice('云端记录已删除');
      },
    });
  };

  const handleDeleteUser = async () => {
    if (!detail || deleteBusy) return;
    if (deleteConfirm.trim() !== detail.user.username) {
      setDeleteError('请输入完整用户名确认');
      return;
    }
    setDeleteBusy(true);
    setDeleteError('');
    try {
      await deleteAdminUser(detail.user.id, deleteConfirm.trim());
      navigate('/admin/users', { replace: true });
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : '删除用户失败');
    } finally {
      setDeleteBusy(false);
    }
  };

  const copyTemporary = async () => {
    try {
      await navigator.clipboard.writeText(temporary);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setActionError('复制失败，请手动选中密码');
    }
  };

  if (loading && !detail) {
    return (
      <div className={styles.page}>
        <Skeleton className={styles.skeletonBlock} />
      </div>
    );
  }

  if (error || !detail) {
    return (
      <ErrorState
        title="用户资料没加载出来"
        message={error}
        onRetry={load}
      />
    );
  }

  const user = detail.user;
  const sessionTab = tab === 'sessions';
  const group = CLOUD_GROUPS.find((item) => item.id === tab) ?? null;
  const mediaConfig =
    group?.media.find((item) => item.id === media) ?? group?.media[0] ?? null;
  const activeKind = mediaConfig?.kind ?? '';
  const activeRecords = activeKind ? records[activeKind] : undefined;
  const visibleItems = !activeRecords
    ? []
    : activeKind === 'shelf'
      ? activeRecords.items.filter((item) => shelfMediaType(item) === media)
      : activeRecords.items;
  const deletedCount = activeRecords?.deletedCount ?? 0;

  const groupCount = (kinds: string[]): number =>
    kinds.reduce((sum, kind) => sum + (user.counts[kind] ?? 0), 0);

  const tabItems = [
    ...CLOUD_GROUPS.map((item) => ({
      id: item.id,
      label: item.label,
      count: groupCount(item.kinds),
    })),
    { id: 'stats', label: '统计' },
    { ...SESSIONS_TAB, count: detail.sessions.length },
  ];

  const mediaTabs = (group?.media ?? []).map((item) => {
    let count = 0;
    if (item.kind) {
      if (group?.id === 'shelf') {
        count = records.shelf
          ? records.shelf.items.filter(
              (record) => shelfMediaType(record) === item.id,
            ).length
          : item.id === 'novel'
            ? (user.counts.shelf ?? 0)
            : 0;
      } else {
        count = records[item.kind]?.items.length ?? user.counts[item.kind] ?? 0;
      }
    }
    return { ...item, count };
  });

  const changeTab = (next: string) => {
    setTab(next);
    if (next === 'stats') setStatsVisited(true);
    const nextGroup = CLOUD_GROUPS.find((item) => item.id === next);
    if (nextGroup) setMedia(nextGroup.media[0]?.id ?? '');
    panelScrollRef.current?.scrollTo({ top: 0 });
  };

  const renderBinding = (
    provider: 'myuko' | 'jm' | 'wenku8',
    title: string,
    binding: AdminBindingSummary,
  ) => {
    const statusLabel =
      binding.status === 'linked'
        ? '已绑定'
        : binding.status === 'needs_relogin'
          ? '需重新登录'
          : '未绑定';
    const meta = [
      `账号 ${binding.accountMasked || '—'}`,
      binding.hasCredentials
        ? binding.credentialsUnreadable
          ? '密码无法解密'
          : '密码已保存'
        : '未保存密码',
      binding.hasSession ? '会话已保存' : '无会话',
    ];
    if (binding.lastVerifiedAt) {
      meta.push(`最近验证 ${formatAdminTime(binding.lastVerifiedAt)}`);
    }
    if (provider === 'myuko' && binding.expireTime) {
      meta.push(`会话到期 ${formatAdminTime(binding.expireTime)}`);
    }
    if (provider === 'jm' && binding.origin) {
      meta.push(`origin ${binding.origin}`);
    }
    if (provider === 'wenku8') {
      meta.push(binding.writeback ? '写回已开启' : '写回已关闭');
    }
    return (
      <div className={styles.bindingRow} key={provider}>
        <div className={styles.bindingHead}>
          <Avatar
            src={binding.avatar ?? ''}
            name={
              binding.nickname ||
              binding.usernameMasked ||
              title
            }
            size={38}
          />
          <div>
            <strong>{title}</strong>
            <span
              className={`${styles.bindingStatus} ${
                binding.linked ? styles.bindingOn : ''
              }`}
            >
              {statusLabel}
            </span>
          </div>
        </div>
        <p className={styles.bindingMeta}>{meta.join(' · ')}</p>
        <div className={styles.bindingActions}>
          <Button
            variant="secondary"
            size="sm"
            icon={<KeyRound size={13} />}
            disabled={!binding.hasCredentials || binding.credentialsUnreadable}
            onClick={() => openReveal(provider, 'credentials')}
          >
            账号密码
          </Button>
          <Button
            variant="secondary"
            size="sm"
            icon={<Eye size={13} />}
            disabled={!binding.hasSession}
            onClick={() => openReveal(provider, 'session')}
          >
            Cookie / 会话
          </Button>
        </div>
      </div>
    );
  };

  const revealProviderLabel =
    revealTarget?.provider === 'myuko'
      ? '动漫共和国'
      : revealTarget?.provider === 'jm'
        ? 'JM'
        : '文库8';
  const revealPartLabel =
    revealTarget?.part === 'credentials' ? '账号密码' : 'Cookie / 会话';
  const revealRows: { key: string; label: string; value: string }[] = [];
  if (revealData && revealTarget) {
    if (revealTarget.part === 'credentials' && 'account' in revealData) {
      revealRows.push(
        { key: 'account', label: '账号', value: revealData.account },
        { key: 'password', label: '密码', value: revealData.password },
      );
    } else if ('token' in revealData) {
      revealRows.push(
        { key: 'token', label: 'Token', value: revealData.token },
        {
          key: 'refreshToken',
          label: 'RefreshToken',
          value: revealData.refreshToken,
        },
        {
          key: 'expireTime',
          label: 'Token 到期',
          value: formatAdminTime(revealData.expireTime),
        },
        {
          key: 'refreshExpireTime',
          label: 'Refresh 到期',
          value: formatAdminTime(revealData.refreshExpireTime),
        },
        { key: 'userId', label: '上游用户 ID', value: revealData.userId },
        { key: 'email', label: '邮箱', value: revealData.email },
        { key: 'deviceId', label: '设备 ID', value: revealData.deviceId },
        {
          key: 'negotiatedDeviceId',
          label: '协商设备 ID',
          value: revealData.negotiatedDeviceId,
        },
      );
    } else if ('cookies' in revealData && 'username' in revealData) {
      const cookieText = Object.entries(revealData.cookies)
        .map(([name, value]) => `${name}=${value}`)
        .join('; ');
      revealRows.push(
        { key: 'username', label: '文库8 用户名', value: revealData.username },
        { key: 'status', label: '状态', value: revealData.status },
        {
          key: 'lastVerifiedAt',
          label: '最近验证',
          value: revealData.lastVerifiedAt
            ? formatAdminTime(revealData.lastVerifiedAt)
            : '—',
        },
        {
          key: 'writeback',
          label: '写回官方书架',
          value: revealData.writeback ? '已开启' : '已关闭',
        },
        { key: 'cookies', label: 'Cookie', value: cookieText },
      );
    } else if ('cookies' in revealData) {
      const cookieText = Object.entries(revealData.cookies)
        .map(([name, value]) => `${name}=${value}`)
        .join('; ');
      revealRows.push(
        { key: 'origin', label: 'Origin', value: revealData.origin },
        { key: 'cookies', label: 'Cookie', value: cookieText },
      );
    }
  }

  return (
    <div className={styles.page}>
      <Link to="/admin/users" className={styles.backLink}>
        <ArrowLeft size={14} />
        返回用户列表
      </Link>

      <section className={`${styles.userHeader} corner-ticks`}>
        <Avatar
          src={user.avatarUrl}
          name={user.nickname || user.username}
          size={72}
        />
        <div className={styles.userHeadInfo}>
          <span className={styles.eyebrow}>MEMBER CARD / UID {user.id}</span>
          <h2>{user.nickname || user.username}</h2>
          <p>@{user.username}</p>
          {user.bio && <p className={styles.muted}>{user.bio}</p>}
          <div className={styles.badgeRow}>
            <span
              className={`${styles.badge} ${
                user.role === 'admin' ? styles.badgeAdmin : styles.badgeUser
              }`}
            >
              {ROLE_LABELS[user.role]}
            </span>
            <span
              className={`${styles.badge} ${
                user.status === 'active'
                  ? styles.badgeActive
                  : styles.badgeDisabled
              }`}
            >
              {STATUS_LABELS[user.status]}
            </span>
            {user.inviteCode && (
              <span className={styles.badge}>邀请码 {user.inviteCode}</span>
            )}
          </div>
        </div>
        <div className={styles.userActions}>
          <Button
            variant="secondary"
            size="sm"
            icon={<Pencil size={13} />}
            disabled={busy}
            onClick={openEdit}
          >
            编辑资料
          </Button>
          <Button
            variant="secondary"
            size="sm"
            icon={<KeyRound size={13} />}
            disabled={busy}
            onClick={askReset}
          >
            重置密码
          </Button>
          <Button
            variant="secondary"
            size="sm"
            icon={<LogOut size={13} />}
            disabled={busy}
            onClick={askRevoke}
          >
            强制下线
          </Button>
          <Button
            variant="ghost"
            size="sm"
            icon={user.status === 'active' ? <Ban size={13} /> : <UserCheck size={13} />}
            disabled={busy}
            onClick={askStatus}
          >
            {user.status === 'active' ? '停用' : '恢复'}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            icon={user.role === 'admin' ? <ShieldOff size={13} /> : <Shield size={13} />}
            disabled={busy}
            onClick={askRole}
          >
            {user.role === 'admin' ? '取消管理员' : '设为管理员'}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            icon={<Trash2 size={13} />}
            disabled={busy}
            onClick={() => {
              setDeleteConfirm('');
              setDeleteError('');
              setDeleteOpen(true);
            }}
          >
            删除用户
          </Button>
        </div>
      </section>

      {notice && <p className={styles.notice}>{notice}</p>}
      {actionError && <p className={styles.error}>{actionError}</p>}

      <section className={styles.bindingsCard}>
        <header className={styles.cardHead}>
          <div>
            <h3>上游账号</h3>
            <p className={styles.muted}>
              本站登录密码是 scrypt 单向哈希，后台无法查看；这里只显示
              Myuko / JM / 文库8 的加密凭据。
            </p>
          </div>
          <Shield size={17} />
        </header>
        <div className={styles.bindingGrid}>
          {renderBinding(
            'myuko',
            '动漫共和国 / Myuko',
            detail.bindings.myuko,
          )}
          {renderBinding('jm', 'JM / 18+', detail.bindings.jm)}
          {renderBinding('wenku8', '轻小说文库8', detail.bindings.wenku8)}
        </div>
        <p className={styles.bindingNote}>
          查看账号密码或 Cookie 会写入审计日志；明文只在这个弹窗里显示 30 秒。
        </p>
      </section>

      <div className={styles.split}>
        <section className={styles.card}>
          <header className={styles.cardHead}>
            <h3>账号信息</h3>
            <UserCheck size={17} />
          </header>
          <dl className={styles.infoList}>
            <div>
              <dt>UID</dt>
              <dd>{user.id}</dd>
            </div>
            <div>
              <dt>用户名</dt>
              <dd>{user.username}</dd>
            </div>
            <div>
              <dt>昵称</dt>
              <dd>{user.nickname || '—'}</dd>
            </div>
            <div>
              <dt>个人简介</dt>
              <dd>{user.bio || '—'}</dd>
            </div>
            <div>
              <dt>注册时间</dt>
              <dd>{formatAdminTime(user.createdAt)}</dd>
            </div>
            <div>
              <dt>最近登录</dt>
              <dd>{formatAdminTime(user.lastLoginAt)}</dd>
            </div>
            <div>
              <dt>最近登录 IP</dt>
              <dd>{user.lastLoginIp || '—'}</dd>
            </div>
            <div>
              <dt>登录设备</dt>
              <dd>{user.lastLoginUserAgent || '—'}</dd>
            </div>
            <div>
              <dt>使用邀请码</dt>
              <dd>
                {detail.invite ? (
                  <code className={styles.code}>{detail.invite.code}</code>
                ) : (
                  '—'
                )}
              </dd>
            </div>
          </dl>
        </section>

        <section className={styles.card}>
          <header className={styles.cardHead}>
            <h3>云端数据量</h3>
            <RefreshCw size={17} />
          </header>
          <div className={styles.miniStats}>
            <div className={styles.miniStat}>
              <strong>
                {(user.counts.anime_favorites ?? 0) +
                  (user.counts.drama_favorites ?? 0) +
                  (user.counts.manga_favorites ?? 0) +
                  (user.counts.gallery_favorites ?? 0)}
              </strong>
              <span>收藏</span>
            </div>
            <div className={styles.miniStat}>
              <strong>{user.counts.shelf ?? 0}</strong>
              <span>书架</span>
            </div>
            <div className={styles.miniStat}>
              <strong>
                {(user.counts.anime_history ?? 0) +
                  (user.counts.novel_progress ?? 0) +
                  (user.counts.lightnovel_progress ?? 0) +
                  (user.counts.audio_progress ?? 0) +
                  (user.counts.drama_history ?? 0) +
                  (user.counts.manga_history ?? 0) +
                  (user.counts.gallery_history ?? 0)}
              </strong>
              <span>历史</span>
            </div>
            <div className={styles.miniStat}>
              <strong>
                {Object.values(user.counts).reduce(
                  (sum, value) => sum + (Number(value) || 0),
                  0,
                )}
              </strong>
              <span>云端总计</span>
            </div>
          </div>
        </section>
      </div>

      <Tabs
        items={tabItems}
        activeId={tab}
        onChange={changeTab}
        groupId="admin-user-detail"
        className={styles.tabs}
      />

      <div className={styles.tabPanel}>
        {!sessionTab && tab !== 'stats' && mediaTabs.length > 1 && (
          <div className={styles.subTabsBar}>
            <Tabs
              items={mediaTabs}
              activeId={mediaConfig?.id ?? ''}
              onChange={setMedia}
              groupId="admin-user-media"
              className={styles.subTabs}
            />
          </div>
        )}

        <div className={styles.tabScroll} ref={panelScrollRef}>
          <div hidden={tab === 'stats'}>
            {sessionTab ? (
              <section className={styles.card}>
                <header className={styles.cardHead}>
                  <div>
                    <h3>活跃登录设备</h3>
                    <p>
                      共 {detail.sessions.length} 个会话；强制下线后需要重新登录。
                    </p>
                  </div>
                  <Monitor size={17} />
                </header>
                {detail.sessions.length === 0 ? (
                  <p className={styles.empty}>没有活跃的登录设备。</p>
                ) : (
                  <ul className={styles.sessionList}>
                    {detail.sessions.map((session) => {
                      const device = describeUserAgent(session.userAgent);
                      const DeviceIcon =
                        device.kind === 'mobile'
                          ? Smartphone
                          : device.kind === 'tablet'
                            ? Tablet
                            : Monitor;
                      return (
                        <li key={session.id} className={styles.sessionRow}>
                          <span className={styles.sessionIcon}>
                            <DeviceIcon size={16} />
                          </span>
                          <div className={styles.sessionInfo}>
                            <strong>
                              {device.name}
                              {session.current && (
                                <span className={styles.sessionTag}>
                                  当前设备
                                </span>
                              )}
                            </strong>
                            <span className={styles.sessionMeta}>
                              {formatSessionIp(session.ip)} · 最近活动{' '}
                              {formatAdminTime(session.lastSeenAt)} · 到期{' '}
                              {formatAdminTime(session.expiresAt)}
                            </span>
                          </div>
                          <code
                            className={styles.sessionId}
                            title={session.id}
                          >
                            {session.id.slice(0, 12)}…
                          </code>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            ) : collectionLoading && !activeRecords ? (
              <Skeleton className={styles.skeletonBlock} />
            ) : collectionError && !activeRecords ? (
              <ErrorState
                title="云端数据没加载出来"
                message={collectionError}
                onRetry={loadGroup}
              />
            ) : !activeKind || visibleItems.length === 0 ? (
              <p className={styles.empty}>
                这个分类还没有数据。
                {deletedCount > 0
                  ? `（另有 ${deletedCount} 条已删除墓碑）`
                  : ''}
              </p>
            ) : (
              <>
                {deletedCount > 0 && (
                  <p className={styles.muted}>
                    这里只显示活动记录，另有 {deletedCount} 条已删除墓碑。
                  </p>
                )}
                <div className={styles.collectionGrid}>
                  {visibleItems.map((item) => (
                    <article key={item.key} className={styles.collectionCard}>
                      <div className={styles.collectionHead}>
                        <strong>{collectionTitle(item, activeKind)}</strong>
                        <span className={styles.collectionKey}>{item.key}</span>
                      </div>
                      <p>{collectionMeta(item, activeKind)}</p>
                      <details>
                        <summary>原始数据</summary>
                        <pre>{JSON.stringify(item.payload, null, 2)}</pre>
                      </details>
                      <div>
                        <Button
                          variant="ghost"
                          size="sm"
                          icon={<Trash2 size={12} />}
                          onClick={() =>
                            askDeleteCollection(activeKind, item)
                          }
                        >
                          删除记录
                        </Button>
                      </div>
                    </article>
                  ))}
                </div>
              </>
            )}
          </div>

          {statsVisited && (
            <div hidden={tab !== 'stats'}>
              <AdminUserStatsPanel userId={userId} />
            </div>
          )}
        </div>
      </div>

      <Modal
        open={editOpen}
        onClose={() => {
          if (!editBusy) setEditOpen(false);
        }}
        title="编辑用户资料"
        eyebrow="EDIT MEMBER"
        size="sm"
      >
        <form
          className={styles.modalForm}
          onSubmit={(event) => {
            event.preventDefault();
            void saveEdit();
          }}
        >
          <label className={styles.modalField}>
            <span>用户名</span>
            <input
              value={editUsername}
              onChange={(event) => setEditUsername(event.target.value)}
              maxLength={24}
              autoComplete="off"
              disabled={editBusy}
            />
          </label>
          <label className={styles.modalField}>
            <span>昵称</span>
            <input
              value={editNickname}
              onChange={(event) => setEditNickname(event.target.value)}
              maxLength={24}
              disabled={editBusy}
            />
          </label>
          <p className={styles.muted}>
            用户名用于登录，只能使用字母、数字和下划线；昵称可以中文。
          </p>
          {editError && <p className={styles.error}>{editError}</p>}
          <div className={styles.confirmActions}>
            <Button
              type="button"
              variant="secondary"
              disabled={editBusy}
              onClick={() => setEditOpen(false)}
            >
              取消
            </Button>
            <Button type="submit" variant="primary" disabled={editBusy}>
              {editBusy ? '保存中…' : '保存'}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={deleteOpen}
        onClose={() => {
          if (!deleteBusy) setDeleteOpen(false);
        }}
        title="彻底删除用户？"
        eyebrow="DELETE MEMBER"
        size="sm"
      >
        <div className={styles.confirmBody}>
          <p>
            会删除这个账号的云端书架、动漫历史、阅读进度、听书进度、动漫收藏、动漫绑定和头像文件，并撤销已使用的邀请码。此操作不可恢复。
          </p>
          <label className={styles.modalField}>
            <span>输入完整用户名 {user.username} 确认</span>
            <input
              value={deleteConfirm}
              onChange={(event) => {
                setDeleteConfirm(event.target.value);
                if (deleteError) setDeleteError('');
              }}
              autoComplete="off"
              disabled={deleteBusy}
            />
          </label>
          {deleteError && <p className={styles.error}>{deleteError}</p>}
          <div className={styles.confirmActions}>
            <Button
              variant="secondary"
              disabled={deleteBusy}
              onClick={() => setDeleteOpen(false)}
            >
              取消
            </Button>
            <Button
              variant="primary"
              disabled={
                deleteBusy || deleteConfirm.trim() !== user.username
              }
              onClick={() => void handleDeleteUser()}
            >
              {deleteBusy ? '删除中…' : '彻底删除'}
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        open={Boolean(confirm)}
        onClose={() => {
          if (!busy) setConfirm(null);
        }}
        title={confirm?.title ?? ''}
        eyebrow="ADMIN CONFIRM"
        size="sm"
      >
        <div className={styles.confirmBody}>
          <p>{confirm?.message}</p>
          <div className={styles.confirmActions}>
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => setConfirm(null)}
            >
              取消
            </Button>
            <Button
              variant="primary"
              disabled={busy}
              onClick={() => {
                if (confirm) void runAction(confirm);
              }}
            >
              {busy ? '处理中…' : confirm?.confirmLabel ?? '确认'}
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        open={Boolean(temporary)}
        onClose={() => {
          setTemporary('');
          setCopied(false);
        }}
        title="临时密码只显示一次"
        eyebrow="TEMPORARY PASSWORD"
        size="sm"
      >
        <div className={styles.confirmBody}>
          <code className={styles.tempPassword}>{temporary}</code>
          <p className={styles.muted}>
            请通过可信渠道发给用户，并提醒登录后立即修改。用户所有旧登录已失效。
          </p>
          <div className={styles.confirmActions}>
            <Button variant="secondary" onClick={() => void copyTemporary()}>
              {copied ? '已复制' : '复制密码'}
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                setTemporary('');
                setCopied(false);
              }}
            >
              我记下了
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        open={Boolean(revealTarget)}
        onClose={closeReveal}
        title={`查看 ${revealProviderLabel} ${revealPartLabel}`}
        eyebrow="UPSTREAM CREDENTIALS"
        size="md"
      >
        <div className={styles.revealBody}>
          {!revealData && !revealLoading && !revealError && (
            <>
              <p>
                即将解密这个用户的 {revealProviderLabel} {revealPartLabel}。
                查看操作会写入审计日志，明文只在本窗口显示 30 秒。
              </p>
              <div className={styles.confirmActions}>
                <Button variant="secondary" onClick={closeReveal}>
                  取消
                </Button>
                <Button
                  variant="primary"
                  icon={<Eye size={14} />}
                  onClick={() => void confirmReveal()}
                >
                  确认查看
                </Button>
              </div>
            </>
          )}

          {revealLoading && (
            <p className={styles.muted}>正在解密…</p>
          )}

          {revealError && (
            <p className={styles.error}>{revealError}</p>
          )}

          {revealData && (
            <>
              <p className={styles.revealWarning}>
                这些凭据可以直接登录上游账号。窗口将在 {revealCountdown} 秒后
                自动关闭，关闭后不会保留。
              </p>
              <div className={styles.revealGrid}>
                {revealRows.map((row) => (
                  <div className={styles.revealRow} key={row.key}>
                    <span>{row.label}</span>
                    <div className={styles.revealValue}>
                      <code>{row.value || '—'}</code>
                      <Button
                        variant="ghost"
                        size="sm"
                        icon={<Copy size={13} />}
                        onClick={() =>
                          void copyRevealValue(row.key, row.value)
                        }
                      >
                        {revealCopied === row.key ? '已复制' : '复制'}
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
              <div className={styles.confirmActions}>
                <Button variant="primary" onClick={closeReveal}>
                  关闭
                </Button>
              </div>
            </>
          )}

          {revealError && !revealData && !revealLoading && (
            <div className={styles.confirmActions}>
              <Button variant="secondary" onClick={closeReveal}>
                关闭
              </Button>
              <Button
                variant="primary"
                onClick={() => void confirmReveal()}
              >
                重试
              </Button>
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
}
