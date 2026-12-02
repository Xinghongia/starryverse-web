import {
  Download,
  RefreshCw,
  ScrollText,
  Search,
  Trash2,
} from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ErrorState } from '../../components/feedback/ErrorState';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { Pagination } from '../../components/ui/Pagination';
import { Skeleton } from '../../components/ui/Skeleton';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import {
  cleanupAdminLogs,
  exportAdminLogs,
  listAdminLogs,
  type AdminAuditLog,
} from '../../lib/site/admin-api';
import {
  actionLabel,
  ACTION_LABELS,
  formatAdminTime,
} from './labels';
import styles from './admin.module.css';

export function AdminLogsPage() {
  useDocumentTitle('操作日志');
  const [action, setAction] = useState('');
  const [actor, setActor] = useState('');
  const [query, setQuery] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [items, setItems] = useState<AdminAuditLog[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [selected, setSelected] = useState<AdminAuditLog | null>(null);
  const [exporting, setExporting] = useState(false);
  const [cleanupOpen, setCleanupOpen] = useState(false);
  const [cleanupDays, setCleanupDays] = useState(180);
  const [cleanupBusy, setCleanupBusy] = useState(false);
  const [cleanupError, setCleanupError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await listAdminLogs({
        action,
        actor,
        q: query,
        from: from ? `${from}T00:00:00` : '',
        to: to ? `${to}T23:59:59` : '',
        page,
        pageSize,
      });
      setItems(data.items);
      setTotal(data.total);
    } catch (err) {
      setError(err instanceof Error ? err.message : '日志加载失败');
    } finally {
      setLoading(false);
    }
  }, [action, actor, query, from, to, page, pageSize]);

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect
    void load();
  }, [load]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(''), 3600);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setPage(1);
    void load();
  };

  const handleExport = async () => {
    if (exporting) return;
    setExporting(true);
    setError('');
    try {
      const blob = await exportAdminLogs({
        action,
        actor,
        q: query,
        from: from ? `${from}T00:00:00` : '',
        to: to ? `${to}T23:59:59` : '',
      });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `audit-logs-${new Date()
        .toISOString()
        .slice(0, 10)}.csv`;
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1200);
      setNotice('日志已导出');
    } catch (err) {
      setError(err instanceof Error ? err.message : '日志导出失败');
    } finally {
      setExporting(false);
    }
  };

  const handleCleanup = async () => {
    if (cleanupBusy) return;
    setCleanupBusy(true);
    setCleanupError('');
    try {
      const result = await cleanupAdminLogs(cleanupDays);
      setCleanupOpen(false);
      setNotice(`已清理 ${result.deleted} 条日志`);
      await load();
    } catch (err) {
      setCleanupError(err instanceof Error ? err.message : '清理日志失败');
    } finally {
      setCleanupBusy(false);
    }
  };

  return (
    <div className={styles.page}>
      <header className={styles.pageHead}>
        <div>
          <span className={styles.eyebrow}>LEDGER / 日志</span>
          <h2>操作日志</h2>
          <p>注册、登录、邀请码、后台动作和云端数据查看都在这里；日志只读，可导出 CSV 或清理记录。</p>
        </div>
        <div className={styles.headActions}>
          <Button
            variant="secondary"
            size="sm"
            icon={<Download size={13} />}
            disabled={exporting}
            onClick={() => void handleExport()}
          >
            {exporting ? '导出中…' : '导出 CSV'}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            icon={<Trash2 size={13} />}
            onClick={() => {
              setCleanupError('');
              setCleanupOpen(true);
            }}
          >
            清理日志
          </Button>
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

      {notice && <p className={styles.notice}>{notice}</p>}

      <form className={styles.filters} onSubmit={submit}>
        <select
          value={action}
          onChange={(event) => setAction(event.target.value)}
          aria-label="操作类型"
        >
          <option value="">全部操作</option>
          {Object.entries(ACTION_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <input
          value={actor}
          onChange={(event) => setActor(event.target.value)}
          placeholder="操作者"
          aria-label="操作者"
        />
        <label className={styles.searchField}>
          <Search size={15} />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="对象、IP 或详情关键词"
            aria-label="日志关键词"
          />
        </label>
        <input
          type="date"
          value={from}
          onChange={(event) => setFrom(event.target.value)}
          aria-label="开始日期"
        />
        <input
          type="date"
          value={to}
          onChange={(event) => setTo(event.target.value)}
          aria-label="结束日期"
        />
        <Button type="submit" variant="primary" size="sm">
          筛选
        </Button>
      </form>

      {loading && items.length === 0 ? (
        <div className={styles.skeletonList}>
          {Array.from({ length: 8 }, (_, index) => (
            <Skeleton key={index} className={styles.skeletonRow} />
          ))}
        </div>
      ) : error ? (
        <ErrorState title="日志没加载出来" message={error} onRetry={load} />
      ) : items.length === 0 ? (
        <p className={styles.empty}>没有符合条件的日志。</p>
      ) : (
        <>
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>时间</th>
                  <th>操作</th>
                  <th>操作者</th>
                  <th>对象</th>
                  <th>IP</th>
                  <th>详情</th>
                </tr>
              </thead>
              <tbody>
                {items.map((log) => (
                  <tr key={log.id}>
                    <td data-label="时间">{formatAdminTime(log.createdAt)}</td>
                    <td data-label="操作">
                      <span className={styles.actionCell}>
                        <ScrollText size={13} />
                        {actionLabel(log.action)}
                      </span>
                    </td>
                    <td data-label="操作者">{log.actorUsername || '系统'}</td>
                    <td data-label="对象">
                      <span className={styles.muted}>
                        {log.targetType || '—'} {log.targetId || ''}
                      </span>
                    </td>
                    <td data-label="IP">{log.ip || '—'}</td>
                    <td data-label="详情">
                      <button
                        type="button"
                        className={styles.linkButton}
                        onClick={() => setSelected(log)}
                      >
                        查看
                      </button>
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
            onPageChange={setPage}
            onPageSizeChange={(size) => {
              setPageSize(size);
              setPage(1);
            }}
            unit="条"
            className={styles.pager}
          />
        </>
      )}

      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected ? actionLabel(selected.action) : '日志详情'}
        eyebrow="AUDIT DETAIL"
        size="md"
      >
        {selected && (
          <div className={styles.logDetail}>
            <dl className={styles.infoList}>
              <div>
                <dt>时间</dt>
                <dd>{formatAdminTime(selected.createdAt)}</dd>
              </div>
              <div>
                <dt>操作者</dt>
                <dd>
                  {selected.actorUsername || '系统'}
                  {selected.actorUserId ? ` · UID ${selected.actorUserId}` : ''}
                </dd>
              </div>
              <div>
                <dt>对象</dt>
                <dd>
                  {selected.targetType || '—'} {selected.targetId || ''}
                </dd>
              </div>
              <div>
                <dt>IP</dt>
                <dd>{selected.ip || '—'}</dd>
              </div>
              <div>
                <dt>设备</dt>
                <dd>{selected.userAgent || '—'}</dd>
              </div>
            </dl>
            <pre>{JSON.stringify(selected.metadata, null, 2)}</pre>
          </div>
        )}
      </Modal>

      <Modal
        open={cleanupOpen}
        onClose={() => {
          if (!cleanupBusy) setCleanupOpen(false);
        }}
        title="清理日志"
        eyebrow="LOG RETENTION"
        size="sm"
      >
        <div className={styles.confirmBody}>
          <p>
            日志本身只读，不能单条修改或删除。这里会删除指定天数之前的记录，填 0
            表示删除当前全部日志；清理动作本身会再写一条审计日志，所以清理记录会保留。
          </p>
          <label className={styles.modalField}>
            <span>删除多少天前的日志</span>
            <input
              type="number"
              min={0}
              max={3650}
              step={1}
              value={cleanupDays}
              onChange={(event) => {
                const next = Number.parseInt(event.target.value, 10);
                setCleanupDays(
                  Number.isFinite(next) ? Math.min(3650, Math.max(0, next)) : 0,
                );
              }}
              disabled={cleanupBusy}
            />
          </label>
          <p className={styles.muted}>
            0 = 删除全部；30 = 只保留最近 30 天；最大 3650 天。
          </p>
          {cleanupDays === 0 && (
            <p className={styles.error}>
              填 0 会删除当前所有日志，只留下这次清理的审计记录。
            </p>
          )}
          {cleanupError && <p className={styles.error}>{cleanupError}</p>}
          <div className={styles.confirmActions}>
            <Button
              variant="secondary"
              disabled={cleanupBusy}
              onClick={() => setCleanupOpen(false)}
            >
              取消
            </Button>
            <Button
              variant="primary"
              disabled={cleanupBusy}
              onClick={() => void handleCleanup()}
            >
              {cleanupBusy ? '清理中…' : '确认清理'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
