import {
  Ban,
  Copy,
  Gift,
  Link2,
  Pencil,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { Pagination } from '../../components/ui/Pagination';
import { Skeleton } from '../../components/ui/Skeleton';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import {
  batchAdminInvites,
  createAdminInvites,
  deleteAdminInvite,
  listAdminInvites,
  revokeAdminInvite,
  updateAdminInvite,
  type AdminInvite,
} from '../../lib/site/admin-api';
import {
  formatAdminTime,
  INVITE_STATUS_LABELS,
} from './labels';
import styles from './admin.module.css';

function numberParam(value: string | null, fallback: number): number {
  const parsed = Number.parseInt(value ?? '', 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function statusClass(status: AdminInvite['status']): string {
  if (status === 'unused') return styles.badgeActive;
  if (status === 'used') return styles.badgeAdmin;
  if (status === 'expired') return styles.badgeExpired;
  return styles.badgeDisabled;
}

export function AdminInvitesPage() {
  useDocumentTitle('邀请码');
  const [params, setParams] = useSearchParams();
  const status = params.get('status') ?? 'all';
  const q = params.get('q') ?? '';
  const page = numberParam(params.get('page'), 1);
  const pageSize = numberParam(params.get('pageSize'), 20);

  const [search, setSearch] = useState(q);
  const [items, setItems] = useState<AdminInvite[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [count, setCount] = useState(1);
  const [days, setDays] = useState(7);
  const [note, setNote] = useState('');
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState<AdminInvite[]>([]);
  const [copiedCode, setCopiedCode] = useState('');
  const [editing, setEditing] = useState<AdminInvite | null>(null);
  const [editNote, setEditNote] = useState('');
  const [editDays, setEditDays] = useState(0);
  const [editBusy, setEditBusy] = useState(false);
  const [editError, setEditError] = useState('');
  const [deleting, setDeleting] = useState<AdminInvite | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState('');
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
      const data = await listAdminInvites({ status, q, page, pageSize });
      setItems(data.items);
      setTotal(data.total);
    } catch (err) {
      setError(err instanceof Error ? err.message : '邀请码列表加载失败');
    } finally {
      setLoading(false);
    }
  }, [status, q, page, pageSize]);

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect
    void load();
  }, [load]);

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect
    setSelectedIds(new Set());
  }, [status, q, page, pageSize]);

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

  const submitSearch = (event: FormEvent) => {
    event.preventDefault();
    apply({ q: search.trim(), page: 1 });
  };

  const handleCreate = async (event: FormEvent) => {
    event.preventDefault();
    if (creating) return;
    setCreating(true);
    setError('');
    try {
      const result = await createAdminInvites({
        count: Math.min(20, Math.max(1, count)),
        expiresInDays: Math.min(365, Math.max(0, days)),
        note: note.trim(),
      });
      setCreated(result.items);
      setNotice(`已生成 ${result.items.length} 个邀请码`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : '邀请码生成失败');
    } finally {
      setCreating(false);
    }
  };

  const copy = async (value: string, code: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedCode(code);
      window.setTimeout(() => setCopiedCode(''), 1800);
    } catch {
      setNotice('复制失败，请手动选中');
    }
  };

  const handleRevoke = async (invite: AdminInvite) => {
    try {
      await revokeAdminInvite(invite.id);
      setNotice(`已撤销 ${invite.code}`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : '撤销失败');
    }
  };

  const openEdit = (invite: AdminInvite) => {
    setEditing(invite);
    setEditNote(invite.note);
    setEditDays(
      invite.expiresAt
        ? Math.max(
            0,
            Math.ceil((invite.expiresAt - Date.now()) / (24 * 60 * 60 * 1000)),
          )
        : 0,
    );
    setEditError('');
  };

  const handleEdit = async (event: FormEvent) => {
    event.preventDefault();
    if (!editing || editBusy) return;
    setEditBusy(true);
    setEditError('');
    try {
      await updateAdminInvite(editing.id, {
        note: editNote.trim(),
        expiresInDays: editDays,
      });
      setEditing(null);
      setNotice(`已更新 ${editing.code}`);
      await load();
    } catch (err) {
      setEditError(err instanceof Error ? err.message : '邀请码更新失败');
    } finally {
      setEditBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!deleting || deleteBusy) return;
    setDeleteBusy(true);
    setDeleteError('');
    try {
      await deleteAdminInvite(deleting.id);
      setCreated((items) => items.filter((item) => item.id !== deleting.id));
      setDeleting(null);
      setNotice(`已删除 ${deleting.code}`);
      await load();
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : '邀请码删除失败');
    } finally {
      setDeleteBusy(false);
    }
  };

  const selectableInvites = items.filter(
    (invite) => invite.status !== 'used',
  );
  const allSelected =
    selectableInvites.length > 0 &&
    selectableInvites.every((invite) => selectedIds.has(invite.id));

  const toggleInvite = (id: number) => {
    setSelectedIds((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAll = () => {
    setSelectedIds(
      allSelected
        ? new Set()
        : new Set(selectableInvites.map((invite) => invite.id)),
    );
  };

  const runBatch = async (action: 'revoke' | 'delete') => {
    if (selectedIds.size === 0 || batchBusy) return;
    setBatchBusy(true);
    setError('');
    try {
      const result = await batchAdminInvites(action, [...selectedIds]);
      setNotice(
        `已处理 ${result.updated} 个邀请码${
          result.skipped.length > 0
            ? `，跳过 ${result.skipped.length} 个`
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
          <span className={styles.eyebrow}>TICKETS / 邀请码</span>
          <h2>邀请码</h2>
          <p>单次使用，可设过期时间；使用后能看到是谁、什么时候、从哪个 IP 注册的。</p>
        </div>
        <div className={styles.headActions}>
          <Button
            variant="ghost"
            size="sm"
            icon={<RefreshCw size={13} />}
            disabled={loading}
            onClick={() => void load()}
          >
            刷新
          </Button>
        </div>
      </header>

      <section className={styles.card}>
        <header className={styles.cardHead}>
          <div>
            <h3>生成邀请码</h3>
            <p>默认 7 天有效；填 0 天表示永不过期。</p>
          </div>
          <Gift size={18} />
        </header>
        <form className={styles.inviteForm} onSubmit={handleCreate}>
          <label>
            <span>数量</span>
            <input
              type="number"
              min={1}
              max={20}
              value={count}
              onChange={(event) => setCount(Number(event.target.value))}
            />
          </label>
          <label>
            <span>有效天数</span>
            <input
              type="number"
              min={0}
              max={365}
              value={days}
              onChange={(event) => setDays(Number(event.target.value))}
            />
          </label>
          <label className={styles.noteField}>
            <span>备注</span>
            <input
              value={note}
              maxLength={100}
              onChange={(event) => setNote(event.target.value)}
              placeholder="例如：给群友 / 活动发放"
            />
          </label>
          <Button type="submit" variant="primary" disabled={creating}>
            {creating ? '生成中…' : '生成'}
          </Button>
        </form>

        {created.length > 0 && (
          <div className={styles.createdBox}>
            <strong>刚生成的邀请码</strong>
            <div className={styles.createdGrid}>
              {created.map((invite) => (
                <div key={invite.id} className={styles.createdCode}>
                  <code>{invite.code}</code>
                  <div>
                    <Button
                      variant="ghost"
                      size="sm"
                      icon={<Copy size={12} />}
                      onClick={() => void copy(invite.code, invite.code)}
                    >
                      {copiedCode === invite.code ? '已复制' : '复制'}
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() =>
                        void copy(
                          `${window.location.origin}/register?invite=${invite.code}`,
                          `link-${invite.code}`,
                        )
                      }
                    >
                      {copiedCode === `link-${invite.code}` ? '已复制链接' : '复制注册链接'}
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {notice && <p className={styles.notice}>{notice}</p>}
      {error && <p className={styles.error}>{error}</p>}

      {selectedIds.size > 0 && (
        <div className={styles.batchBar}>
          <strong>已选 {selectedIds.size} 个邀请码</strong>
          <Button
            variant="secondary"
            size="sm"
            icon={<Ban size={12} />}
            disabled={batchBusy}
            onClick={() => void runBatch('revoke')}
          >
            撤销
          </Button>
          <Button
            variant="ghost"
            size="sm"
            icon={<Trash2 size={12} />}
            disabled={batchBusy}
            onClick={() => void runBatch('delete')}
          >
            删除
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

      <form className={styles.filters} onSubmit={submitSearch}>
        <label className={styles.searchField}>
          <Search size={15} />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="搜索邀请码或备注"
            aria-label="搜索邀请码"
          />
        </label>
        <select
          value={status}
          onChange={(event) => apply({ status: event.target.value, page: 1 })}
          aria-label="邀请码状态"
        >
          <option value="all">全部状态</option>
          <option value="unused">未使用</option>
          <option value="used">已使用</option>
          <option value="expired">已过期</option>
          <option value="revoked">已撤销</option>
        </select>
        <Button type="submit" variant="primary" size="sm">
          搜索
        </Button>
      </form>

      {loading && items.length === 0 ? (
        <div className={styles.skeletonList}>
          {Array.from({ length: 5 }, (_, index) => (
            <Skeleton key={index} className={styles.skeletonRow} />
          ))}
        </div>
      ) : items.length === 0 ? (
        <p className={styles.empty}>还没有邀请码，先在上面生成几个。</p>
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
                      disabled={selectableInvites.length === 0}
                      aria-label="全选当前页可操作的邀请码"
                    />
                  </th>
                  <th>邀请码</th>
                  <th>状态</th>
                  <th>备注</th>
                  <th>创建</th>
                  <th>使用</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                {items.map((invite) => (
                  <tr key={invite.id}>
                    <td data-label="选择" className={styles.checkCell}>
                      <input
                        type="checkbox"
                        checked={selectedIds.has(invite.id)}
                        onChange={() => toggleInvite(invite.id)}
                        disabled={invite.status === 'used'}
                        aria-label={`选择邀请码 ${invite.code}`}
                        title={
                          invite.status === 'used'
                            ? '已使用的邀请码保留记录，不能批量操作'
                            : undefined
                        }
                      />
                    </td>
                    <td data-label="邀请码">
                      <div className={styles.inviteCodeCell}>
                        <code className={styles.code}>{invite.code}</code>
                        <button
                          type="button"
                          className={styles.iconButton}
                          aria-label="复制邀请码"
                          onClick={() => void copy(invite.code, invite.code)}
                        >
                          <Copy size={12} />
                        </button>
                        <button
                          type="button"
                          className={styles.iconButton}
                          aria-label="复制注册链接"
                          onClick={() =>
                            void copy(
                              `${window.location.origin}/register?invite=${invite.code}`,
                              `link-${invite.code}`,
                            )
                          }
                        >
                          <Link2 size={12} />
                        </button>
                      </div>
                    </td>
                    <td data-label="状态">
                      <span className={`${styles.badge} ${statusClass(invite.status)}`}>
                        {INVITE_STATUS_LABELS[invite.status]}
                      </span>
                    </td>
                    <td data-label="备注">{invite.note || '—'}</td>
                    <td data-label="创建">
                      <span className={styles.muted}>
                        {invite.createdBy?.nickname || invite.createdBy?.username || '—'}
                        <br />
                        {formatAdminTime(invite.createdAt)}
                        <br />
                        到期 {formatAdminTime(invite.expiresAt)}
                      </span>
                    </td>
                    <td data-label="使用">
                      {invite.usedBy ? (
                        <span className={styles.muted}>
                          {invite.usedBy.nickname || invite.usedBy.username}
                          <br />
                          {formatAdminTime(invite.usedAt)}
                          <br />
                          {invite.usedIp || '未知 IP'}
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td data-label="操作">
                      <div className={styles.rowActions}>
                        {invite.status === 'unused' && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => void handleRevoke(invite)}
                          >
                            撤销
                          </Button>
                        )}
                        {(invite.status === 'unused' ||
                          invite.status === 'expired') && (
                          <Button
                            variant="ghost"
                            size="sm"
                            icon={<Pencil size={12} />}
                            onClick={() => openEdit(invite)}
                          >
                            编辑
                          </Button>
                        )}
                        {invite.status !== 'used' && (
                          <Button
                            variant="ghost"
                            size="sm"
                            icon={<Trash2 size={12} />}
                            onClick={() => {
                              setDeleteError('');
                              setDeleting(invite);
                            }}
                          >
                            删除
                          </Button>
                        )}
                        {invite.status === 'used' && (
                          <span className={styles.muted}>保留记录</span>
                        )}
                      </div>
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
            unit="个"
            className={styles.pager}
          />
        </>
      )}

      <Modal
        open={Boolean(editing)}
        onClose={() => {
          if (!editBusy) setEditing(null);
        }}
        title={editing ? `编辑 ${editing.code}` : '编辑邀请码'}
        eyebrow="EDIT TICKET"
        size="sm"
      >
        <form className={styles.modalForm} onSubmit={handleEdit}>
          <label className={styles.modalField}>
            <span>备注</span>
            <input
              value={editNote}
              maxLength={100}
              onChange={(event) => setEditNote(event.target.value)}
              placeholder="例如：给群友 / 活动发放"
              disabled={editBusy}
            />
          </label>
          <label className={styles.modalField}>
            <span>有效天数（0 = 永不过期）</span>
            <input
              type="number"
              min={0}
              max={365}
              value={editDays}
              onChange={(event) => setEditDays(Number(event.target.value))}
              disabled={editBusy}
            />
          </label>
          <p className={styles.muted}>
            已使用的邀请码不能修改；修改后新的到期时间从现在开始计算。
          </p>
          {editError && <p className={styles.error}>{editError}</p>}
          <div className={styles.confirmActions}>
            <Button
              type="button"
              variant="secondary"
              disabled={editBusy}
              onClick={() => setEditing(null)}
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
        open={Boolean(deleting)}
        onClose={() => {
          if (!deleteBusy) setDeleting(null);
        }}
        title="删除邀请码？"
        eyebrow="DELETE TICKET"
        size="sm"
      >
        <div className={styles.confirmBody}>
          <p>
            会删除邀请码 <code className={styles.code}>{deleting?.code}</code>
            ；已使用的邀请码不能删除，会保留作注册记录。
          </p>
          {deleteError && <p className={styles.error}>{deleteError}</p>}
          <div className={styles.confirmActions}>
            <Button
              variant="secondary"
              disabled={deleteBusy}
              onClick={() => setDeleting(null)}
            >
              取消
            </Button>
            <Button
              variant="primary"
              disabled={deleteBusy}
              onClick={() => void handleDelete()}
            >
              {deleteBusy ? '删除中…' : '确认删除'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
