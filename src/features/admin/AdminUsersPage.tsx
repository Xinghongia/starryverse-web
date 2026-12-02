import {
  Ban,
  Copy,
  LogOut,
  Plus,
  RefreshCw,
  Search,
  UserCheck,
} from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ErrorState } from '../../components/feedback/ErrorState';
import { Avatar } from '../../components/ui/Avatar';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { Pagination } from '../../components/ui/Pagination';
import { Skeleton } from '../../components/ui/Skeleton';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import {
  batchAdminUsers,
  createAdminUser,
  listAdminUsers,
  type AdminUserSummary,
} from '../../lib/site/admin-api';
import {
  formatAdminTime,
  ROLE_LABELS,
  STATUS_LABELS,
} from './labels';
import styles from './admin.module.css';

function numberParam(value: string | null, fallback: number): number {
  const parsed = Number.parseInt(value ?? '', 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export function AdminUsersPage() {
  useDocumentTitle('用户管理');
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const role = params.get('role') ?? 'all';
  const status = params.get('status') ?? 'all';
  const page = numberParam(params.get('page'), 1);
  const pageSize = numberParam(params.get('pageSize'), 20);

  const [search, setSearch] = useState(q);
  const [items, setItems] = useState<AdminUserSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [createUsername, setCreateUsername] = useState('');
  const [createNickname, setCreateNickname] = useState('');
  const [createPassword, setCreatePassword] = useState('');
  const [createRole, setCreateRole] = useState<'user' | 'admin'>('user');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');
  const [createdPassword, setCreatedPassword] = useState('');
  const [copiedPassword, setCopiedPassword] = useState(false);
  const [notice, setNotice] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<number>>(
    () => new Set(),
  );
  const [batchBusy, setBatchBusy] = useState(false);

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect
    setSearch(q);
  }, [q]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await listAdminUsers({ q, role, status, page, pageSize });
      setItems(data.items);
      setTotal(data.total);
    } catch (err) {
      setError(err instanceof Error ? err.message : '用户列表加载失败');
    } finally {
      setLoading(false);
    }
  }, [q, role, status, page, pageSize]);

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect
    void load();
  }, [load]);

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect
    setSelectedIds(new Set());
  }, [q, role, status, page, pageSize]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(''), 3600);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const apply = (next: Record<string, string | number>) => {
    const merged = new URLSearchParams(params);
    for (const [key, value] of Object.entries(next)) {
      if (value === '' || value === 'all') merged.delete(key);
      else merged.set(key, String(value));
    }
    setParams(merged);
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    apply({ q: search.trim(), page: 1 });
  };

  const openCreate = () => {
    setCreateUsername('');
    setCreateNickname('');
    setCreatePassword('');
    setCreateRole('user');
    setCreateError('');
    setCreateOpen(true);
  };

  const handleCreate = async (event: FormEvent) => {
    event.preventDefault();
    if (creating) return;
    setCreating(true);
    setCreateError('');
    try {
      const result = await createAdminUser({
        username: createUsername.trim(),
        nickname: createNickname.trim() || undefined,
        password: createPassword || undefined,
        role: createRole,
      });
      setCreateOpen(false);
      if (result.initialPassword) {
        setCreatedPassword(result.initialPassword);
      }
      await load();
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : '新增用户失败');
    } finally {
      setCreating(false);
    }
  };

  const copyPassword = async () => {
    try {
      await navigator.clipboard.writeText(createdPassword);
      setCopiedPassword(true);
      window.setTimeout(() => setCopiedPassword(false), 1800);
    } catch {
      setCreateError('复制失败，请手动选中密码');
    }
  };

  const toggleUser = (id: number) => {
    setSelectedIds((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const allSelected =
    items.length > 0 && items.every((user) => selectedIds.has(user.id));

  const toggleAll = () => {
    setSelectedIds(
      allSelected ? new Set() : new Set(items.map((user) => user.id)),
    );
  };

  const runBatch = async (
    action: 'disable' | 'enable' | 'revoke-sessions',
  ) => {
    if (selectedIds.size === 0 || batchBusy) return;
    setBatchBusy(true);
    setError('');
    try {
      const result = await batchAdminUsers(action, [...selectedIds]);
      setNotice(
        `已处理 ${result.updated} 人${
          result.skipped.length > 0
            ? `，跳过 ${result.skipped.length} 人`
            : ''
        }`,
      );
      setSelectedIds(new Set());
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : '批量操作失败');
    } finally {
      setBatchBusy(false);
    }
  };

  return (
    <div className={styles.page}>
      <header className={styles.pageHead}>
        <div>
          <span className={styles.eyebrow}>MEMBERS / 名单</span>
          <h2>用户管理</h2>
          <p>搜索、查看云端数据、停用账号或重置密码。所有动作都会记日志。</p>
        </div>
        <div className={styles.headActions}>
          <Button
            variant="primary"
            size="sm"
            icon={<Plus size={13} />}
            onClick={openCreate}
          >
            新增用户
          </Button>
          <Button
            variant="ghost"
            size="sm"
            icon={<RefreshCw size={13} />}
            onClick={() => void load()}
            disabled={loading}
          >
            刷新
          </Button>
        </div>
      </header>

      <form className={styles.filters} onSubmit={submit}>
        <label className={styles.searchField}>
          <Search size={15} />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="用户名、昵称或 UID"
            aria-label="搜索用户"
          />
        </label>
        <select
          value={role}
          onChange={(event) => apply({ role: event.target.value, page: 1 })}
          aria-label="角色筛选"
        >
          <option value="all">全部角色</option>
          <option value="admin">管理员</option>
          <option value="user">普通用户</option>
        </select>
        <select
          value={status}
          onChange={(event) => apply({ status: event.target.value, page: 1 })}
          aria-label="状态筛选"
        >
          <option value="all">全部状态</option>
          <option value="active">正常</option>
          <option value="disabled">已停用</option>
        </select>
        <Button type="submit" variant="primary" size="sm">
          搜索
        </Button>
      </form>

      {notice && <p className={styles.notice}>{notice}</p>}

      {selectedIds.size > 0 && (
        <div className={styles.batchBar}>
          <strong>已选 {selectedIds.size} 人</strong>
          <Button
            variant="secondary"
            size="sm"
            icon={<Ban size={12} />}
            disabled={batchBusy}
            onClick={() => void runBatch('disable')}
          >
            停用
          </Button>
          <Button
            variant="secondary"
            size="sm"
            icon={<UserCheck size={12} />}
            disabled={batchBusy}
            onClick={() => void runBatch('enable')}
          >
            恢复
          </Button>
          <Button
            variant="ghost"
            size="sm"
            icon={<LogOut size={12} />}
            disabled={batchBusy}
            onClick={() => void runBatch('revoke-sessions')}
          >
            强制下线
          </Button>
          <Button
            variant="ghost"
            size="sm"
            disabled={batchBusy}
            onClick={() => setSelectedIds(new Set())}
          >
            取消选择
          </Button>
        </div>
      )}

      {loading && items.length === 0 ? (
        <div className={styles.skeletonList}>
          {Array.from({ length: 6 }, (_, index) => (
            <Skeleton key={index} className={styles.skeletonRow} />
          ))}
        </div>
      ) : error ? (
        <ErrorState title="用户列表没加载出来" message={error} onRetry={load} />
      ) : items.length === 0 ? (
        <p className={styles.empty}>没有找到符合条件的用户。</p>
      ) : (
        <>
          <div className={styles.tableWrap}>
            <table className={`${styles.table} ${styles.selectableTable}`}>
              <thead>
                <tr>
                  <th className={styles.checkCell}>
                    <input
                      type="checkbox"
                      checked={allSelected}
                      onChange={toggleAll}
                      aria-label="全选当前页用户"
                    />
                  </th>
                  <th>用户</th>
                  <th>角色</th>
                  <th>状态</th>
                  <th>邀请码</th>
                  <th>云端数据</th>
                  <th>登录设备</th>
                  <th>最近登录</th>
                  <th>注册时间</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                {items.map((user) => (
                  <tr key={user.id}>
                    <td data-label="选择" className={styles.checkCell}>
                      <input
                        type="checkbox"
                        checked={selectedIds.has(user.id)}
                        onChange={() => toggleUser(user.id)}
                        aria-label={`选择用户 ${user.nickname || user.username}`}
                      />
                    </td>
                    <td data-label="用户">
                      <div className={styles.userCell}>
                        <Avatar
                          src={user.avatarUrl}
                          name={user.nickname || user.username}
                          size={34}
                        />
                        <div>
                          <strong>{user.nickname || user.username}</strong>
                          <span>@{user.username} · UID {user.id}</span>
                        </div>
                      </div>
                    </td>
                    <td data-label="角色">
                      <span
                        className={`${styles.badge} ${
                          user.role === 'admin'
                            ? styles.badgeAdmin
                            : styles.badgeUser
                        }`}
                      >
                        {ROLE_LABELS[user.role]}
                      </span>
                    </td>
                    <td data-label="状态">
                      <span
                        className={`${styles.badge} ${
                          user.status === 'active'
                            ? styles.badgeActive
                            : styles.badgeDisabled
                        }`}
                      >
                        {STATUS_LABELS[user.status]}
                      </span>
                    </td>
                    <td data-label="邀请码">
                      <code className={styles.code}>{user.inviteCode || '—'}</code>
                    </td>
                    <td data-label="云端数据">
                      <span className={styles.muted}>
                        收藏{' '}
                        {(user.counts.anime_favorites ?? 0) +
                          (user.counts.drama_favorites ?? 0) +
                          (user.counts.manga_favorites ?? 0)}{' '}
                        · 书架 {user.counts.shelf ?? 0} · 历史{' '}
                        {(user.counts.anime_history ?? 0) +
                          (user.counts.novel_progress ?? 0) +
                          (user.counts.lightnovel_progress ?? 0) +
                          (user.counts.audio_progress ?? 0) +
                          (user.counts.drama_history ?? 0) +
                          (user.counts.manga_history ?? 0)}
                      </span>
                    </td>
                    <td data-label="登录设备">{user.sessionCount}</td>
                    <td data-label="最近登录">
                      <span className={styles.muted}>
                        {formatAdminTime(user.lastLoginAt)}
                        <br />
                        {user.lastLoginIp || '—'}
                      </span>
                    </td>
                    <td data-label="注册时间">{formatAdminTime(user.createdAt)}</td>
                    <td data-label="操作">
                      <Link
                        to={`/admin/users/${user.id}`}
                        className={styles.inlineLink}
                      >
                        查看
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <Pagination
            page={page}
            pageSize={pageSize}
            total={total}
            pageSizeOptions={[10, 20, 50]}
            onPageChange={(next) => apply({ page: next })}
            onPageSizeChange={(size) => apply({ pageSize: size, page: 1 })}
            unit="人"
            className={styles.pager}
          />
        </>
      )}

      <Modal
        open={createOpen}
        onClose={() => {
          if (!creating) setCreateOpen(false);
        }}
        title="新增用户"
        eyebrow="NEW MEMBER"
        size="md"
      >
        <form className={styles.modalForm} onSubmit={handleCreate}>
          <label className={styles.modalField}>
            <span>用户名</span>
            <input
              value={createUsername}
              onChange={(event) => setCreateUsername(event.target.value)}
              placeholder="2–24 位字母、数字或下划线"
              autoComplete="off"
              required
              disabled={creating}
            />
          </label>
          <label className={styles.modalField}>
            <span>昵称（可选）</span>
            <input
              value={createNickname}
              onChange={(event) => setCreateNickname(event.target.value)}
              maxLength={24}
              placeholder="留空就用用户名"
              disabled={creating}
            />
          </label>
          <label className={styles.modalField}>
            <span>初始密码</span>
            <input
              type="password"
              value={createPassword}
              onChange={(event) => setCreatePassword(event.target.value)}
              placeholder="留空自动生成一次性密码"
              autoComplete="new-password"
              disabled={creating}
            />
          </label>
          <label className={styles.modalField}>
            <span>角色</span>
            <select
              value={createRole}
              onChange={(event) =>
                setCreateRole(event.target.value === 'admin' ? 'admin' : 'user')
              }
              disabled={creating}
            >
              <option value="user">普通用户</option>
              <option value="admin">管理员</option>
            </select>
          </label>
          <p className={styles.muted}>
            新用户首次登录会要求修改密码；自动生成的密码只显示一次。
          </p>
          {createError && <p className={styles.error}>{createError}</p>}
          <div className={styles.confirmActions}>
            <Button
              type="button"
              variant="secondary"
              disabled={creating}
              onClick={() => setCreateOpen(false)}
            >
              取消
            </Button>
            <Button type="submit" variant="primary" disabled={creating}>
              {creating ? '创建中…' : '创建用户'}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(createdPassword)}
        onClose={() => {
          setCreatedPassword('');
          setCopiedPassword(false);
        }}
        title="初始密码只显示一次"
        eyebrow="TEMPORARY PASSWORD"
        size="sm"
      >
        <div className={styles.confirmBody}>
          <code className={styles.tempPassword}>{createdPassword}</code>
          <p className={styles.muted}>
            请通过可信渠道发给用户，并提醒登录后立即修改。
          </p>
          <div className={styles.confirmActions}>
            <Button variant="secondary" onClick={() => void copyPassword()}>
              <Copy size={13} />
              {copiedPassword ? '已复制' : '复制密码'}
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                setCreatedPassword('');
                setCopiedPassword(false);
              }}
            >
              我记下了
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
