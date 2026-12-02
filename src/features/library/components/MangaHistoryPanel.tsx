import clsx from 'clsx';
import { BookOpen, Check, RefreshCw, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useCloudSync } from '../../../app/providers/cloud-sync-context';
import { useSiteAuth } from '../../../app/providers/site-auth-context';
import { EmptyState } from '../../../components/feedback/EmptyState';
import { Button } from '../../../components/ui/Button';
import { buttonClassName } from '../../../components/ui/buttonStyles';
import { deleteJmCloudHistory } from '../../manga/api';
import { formatDateTime } from '../../../lib/format/date';
import {
  clearMangaHistory,
  MANGA_HISTORY_EVENT,
  MANGA_HISTORY_KEY,
  readMangaHistory,
  removeMangaHistory,
} from '../../../lib/manga/history';
import type { MangaHistoryRecord } from '../../manga/types';
import listStyles from './HistoryList.module.css';
import pageStyles from '../MyPages.module.css';

function progressOf(record: MangaHistoryRecord): number {
  if (record.total <= 0) return 0;
  return Math.min(100, Math.max(2, Math.round(((record.page + 1) / record.total) * 100)));
}

export function MangaHistoryPanel() {
  const { manga } = useSiteAuth();
  const cloud = useCloudSync();
  const [items, setItems] = useState<MangaHistoryRecord[]>(readMangaHistory);
  const [notice, setNotice] = useState('');
  const [clearConfirm, setClearConfirm] = useState(false);
  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const [syncOfficial, setSyncOfficial] = useState(false);
  const [syncBusy, setSyncBusy] = useState(false);
  const canSyncOfficial = manga.jm.status === 'linked';

  const refresh = useCallback(() => {
    setItems(readMangaHistory());
  }, []);

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === MANGA_HISTORY_KEY) refresh();
    };
    window.addEventListener(MANGA_HISTORY_EVENT, refresh);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(MANGA_HISTORY_EVENT, refresh);
      window.removeEventListener('storage', onStorage);
    };
  }, [refresh]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(''), 3600);
    return () => window.clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    if (!clearConfirm) return;
    const timer = window.setTimeout(() => setClearConfirm(false), 3200);
    return () => window.clearTimeout(timer);
  }, [clearConfirm]);

  useEffect(() => {
    if (!deleteConfirm) return;
    const timer = window.setTimeout(() => setDeleteConfirm(false), 3200);
    return () => window.clearTimeout(timer);
  }, [deleteConfirm]);

  const allSelected =
    items.length > 0 && items.every((item) => selected.has(item.albumId));

  const enterSelect = () => {
    setSelectMode(true);
    setSelected(new Set());
    setDeleteConfirm(false);
  };

  const exitSelect = () => {
    setSelectMode(false);
    setSelected(new Set());
    setDeleteConfirm(false);
  };

  const toggleSelectAll = () => {
    setSelected(
      allSelected ? new Set() : new Set(items.map((item) => item.albumId)),
    );
    setDeleteConfirm(false);
  };

  const toggleSelected = (albumId: string) => {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(albumId)) next.delete(albumId);
      else next.add(albumId);
      return next;
    });
    setDeleteConfirm(false);
  };

  const removeOfficial = async (albumId: string): Promise<boolean> => {
    if (!syncOfficial || !canSyncOfficial) return false;
    try {
      const result = await deleteJmCloudHistory(albumId);
      return Boolean(result.warning);
    } catch {
      return true;
    }
  };

  const handleClear = async () => {
    if (syncBusy) return;
    if (!clearConfirm) {
      setClearConfirm(true);
      return;
    }
    const ids = items.map((item) => item.albumId);
    const count = ids.length;
    clearMangaHistory();
    setItems([]);
    setSelected(new Set());
    setSelectMode(false);
    setClearConfirm(false);
    setSyncBusy(true);
    let failed = 0;
    for (const albumId of ids) {
      if (await removeOfficial(albumId)) failed += 1;
    }
    await cloud.syncNow();
    setSyncBusy(false);
    setNotice(
      syncOfficial && canSyncOfficial && failed > 0
        ? `已清空 ${count} 条记录；JM 官方有 ${failed} 条删除失败`
        : syncOfficial && canSyncOfficial
          ? `已清空 ${count} 条记录，并同步删除 JM 官方历史`
          : `已清空 ${count} 条漫画记录`,
    );
  };

  const handleDeleteSelected = async () => {
    if (selected.size === 0 || syncBusy) return;
    if (!deleteConfirm) {
      setDeleteConfirm(true);
      return;
    }
    const ids = [...selected];
    const count = ids.length;
    for (const albumId of ids) removeMangaHistory(albumId);
    setSelected(new Set());
    setSelectMode(false);
    setDeleteConfirm(false);
    refresh();
    setSyncBusy(true);
    let failed = 0;
    for (const albumId of ids) {
      if (await removeOfficial(albumId)) failed += 1;
    }
    await cloud.syncNow();
    setSyncBusy(false);
    setNotice(
      syncOfficial && canSyncOfficial && failed > 0
        ? `已删除 ${count} 条记录；JM 官方有 ${failed} 条删除失败`
        : syncOfficial && canSyncOfficial
          ? `已删除 ${count} 条记录，并同步删除 JM 官方历史`
          : `已删除 ${count} 条漫画记录`,
    );
  };

  return (
    <>
      {notice && <p className={pageStyles.notice}>{notice}</p>}

      {items.length === 0 ? (
        <EmptyState
          title="还没有漫画记录"
          description="打开漫画并翻几页，就会记在这里；登录后会同步到本站账号云端。"
          action={
            <Link to="/browse?type=manga" className={buttonClassName('primary', 'md')}>
              去逛漫画库
            </Link>
          }
        />
      ) : (
        <>
          <div className={pageStyles.resultsHead}>
            <span>
              {selectMode ? `已选 ${selected.size} 部` : `共 ${items.length} 部`}
            </span>
            <div className={pageStyles.localActions}>
              {canSyncOfficial && (
                <label
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    color: 'var(--ink-soft)',
                    fontSize: 12,
                  }}
                >
                  <input
                    type="checkbox"
                    checked={syncOfficial}
                    disabled={syncBusy}
                    onChange={(event) => setSyncOfficial(event.target.checked)}
                  />
                  同时从 JM 云端删除
                </label>
              )}
              {selectMode ? (
                <>
                  <Button variant="ghost" size="sm" onClick={toggleSelectAll}>
                    {allSelected ? '取消全选' : '全选'}
                  </Button>
                  <Button variant="ghost" size="sm" onClick={exitSelect}>
                    退出多选
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    className={pageStyles.dangerAction}
                    icon={<Trash2 size={13} />}
                    disabled={selected.size === 0 || syncBusy}
                    onClick={() => void handleDeleteSelected()}
                  >
                    {deleteConfirm
                      ? `再点一次删除 ${selected.size} 部`
                      : `删除记录 (${selected.size})`}
                  </Button>
                </>
              ) : (
                <>
                  <Button variant="secondary" size="sm" onClick={enterSelect}>
                    多选
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    icon={<RefreshCw size={13} />}
                    onClick={refresh}
                  >
                    刷新
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className={pageStyles.dangerAction}
                    icon={<Trash2 size={13} />}
                    disabled={syncBusy}
                    onClick={() => void handleClear()}
                  >
                    {clearConfirm ? '再点一次清空' : '清空记录'}
                  </Button>
                </>
              )}
            </div>
          </div>

          <div className={listStyles.list}>
            {items.map((item) => {
              const selectedRow = selected.has(item.albumId);
              const href = item.chapterId
                ? `/manga/${item.albumId}/read/${item.chapterId}`
                : `/manga/${item.albumId}`;
              const fraction = progressOf(item) / 100;
              return (
                <article
                  key={item.albumId}
                  className={clsx(listStyles.row, selectedRow && listStyles.rowSelected)}
                >
                  {selectMode && (
                    <button
                      type="button"
                      className={clsx(
                        listStyles.select,
                        selectedRow && listStyles.selectActive,
                      )}
                      aria-pressed={selectedRow}
                      aria-label={
                        selectedRow
                          ? `取消选择 ${item.title}`
                          : `选择 ${item.title}`
                      }
                      onClick={() => toggleSelected(item.albumId)}
                    >
                      {selectedRow && <Check size={13} strokeWidth={3} />}
                    </button>
                  )}
                  <Link to={`/manga/${item.albumId}`} className={listStyles.cover}>
                    {item.cover ? (
                      <img src={item.cover} alt="" loading="lazy" decoding="async" />
                    ) : (
                      <span>{item.title.slice(0, 1)}</span>
                    )}
                  </Link>
                  <div className={listStyles.info}>
                    <div className={listStyles.head}>
                      <Link to={`/manga/${item.albumId}`} className={listStyles.name}>
                        {item.title}
                      </Link>
                      <span className={listStyles.time}>
                        {formatDateTime(item.updatedAt)}
                      </span>
                    </div>
                    <p className={listStyles.meta}>
                      {item.chapterName || '上次阅读'}
                      {item.total > 0
                        ? ` · 第 ${item.page + 1}/${item.total} 页`
                        : ''}
                      {item.author ? ` · ${item.author}` : ''}
                    </p>
                    <div className={listStyles.bar} aria-hidden="true">
                      <span
                        style={{
                          width: `${Math.max(2, Math.round(fraction * 100))}%`,
                        }}
                      />
                    </div>
                  </div>
                  <Link
                    to={href}
                    className={listStyles.continue}
                    aria-label={`继续阅读 ${item.title}`}
                  >
                    <BookOpen size={15} />
                    <span>继续看</span>
                  </Link>
                </article>
              );
            })}
          </div>
        </>
      )}
    </>
  );
}
