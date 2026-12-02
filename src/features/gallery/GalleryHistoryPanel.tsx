import clsx from 'clsx';
import { Check, Play, RefreshCw, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useCloudSync } from '../../app/providers/cloud-sync-context';
import { EmptyState } from '../../components/feedback/EmptyState';
import { Button } from '../../components/ui/Button';
import { buttonClassName } from '../../components/ui/buttonStyles';
import { formatDateTime } from '../../lib/format/date';
import {
  clearGalleryHistory,
  GALLERY_HISTORY_EVENT,
  GALLERY_HISTORY_KEY,
  readGalleryHistory,
  removeGalleryHistory,
} from '../../lib/gallery/history';
import listStyles from '../library/components/HistoryList.module.css';
import pageStyles from '../library/MyPages.module.css';
import { galleryImage } from './api';
import type { GalleryHistoryRecord } from './types';

export function GalleryHistoryPanel() {
  const cloud = useCloudSync();
  const [items, setItems] = useState<GalleryHistoryRecord[]>(() =>
    readGalleryHistory(),
  );
  const [notice, setNotice] = useState('');
  const [clearConfirm, setClearConfirm] = useState(false);
  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(() => {
    setItems(readGalleryHistory());
  }, []);

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === GALLERY_HISTORY_KEY) refresh();
    };
    window.addEventListener(GALLERY_HISTORY_EVENT, refresh);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(GALLERY_HISTORY_EVENT, refresh);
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
    items.length > 0 && items.every((item) => selected.has(item.id));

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
      allSelected ? new Set() : new Set(items.map((item) => item.id)),
    );
    setDeleteConfirm(false);
  };

  const toggleSelected = (id: string) => {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    setDeleteConfirm(false);
  };

  const handleClear = async () => {
    if (busy) return;
    if (!clearConfirm) {
      setClearConfirm(true);
      return;
    }
    const count = items.length;
    clearGalleryHistory();
    setItems([]);
    setSelected(new Set());
    setSelectMode(false);
    setClearConfirm(false);
    setBusy(true);
    await cloud.syncNow();
    setBusy(false);
    setNotice(`已清空 ${count} 条美图记录`);
  };

  const handleDeleteSelected = async () => {
    if (!selected.size || busy) return;
    if (!deleteConfirm) {
      setDeleteConfirm(true);
      return;
    }
    const ids = [...selected];
    for (const id of ids) removeGalleryHistory(id);
    setSelected(new Set());
    setSelectMode(false);
    setDeleteConfirm(false);
    refresh();
    setBusy(true);
    await cloud.syncNow();
    setBusy(false);
    setNotice(`已删除 ${ids.length} 条美图记录`);
  };

  return (
    <>
      {notice && <p className={pageStyles.notice}>{notice}</p>}

      {items.length === 0 ? (
        <EmptyState
          title="还没有美图记录"
          description="打开过的美图会记在这里；登录后会同步到本站账号云端。"
          action={
            <Link
              to="/browse?type=gallery"
              className={buttonClassName('primary', 'md')}
            >
              去逛美图库
            </Link>
          }
        />
      ) : (
        <>
          <div className={pageStyles.resultsHead}>
            <span>
              {selectMode ? `已选 ${selected.size} 篇` : `共 ${items.length} 篇`}
            </span>
            <div className={pageStyles.localActions}>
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
                    disabled={!selected.size || busy}
                    onClick={() => void handleDeleteSelected()}
                  >
                    {deleteConfirm
                      ? `再点一次删除 ${selected.size} 篇`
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
                    disabled={busy}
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
              const selectedRow = selected.has(item.id);
              const href = `/gallery/${item.id}`;
              return (
                <article
                  key={item.id}
                  className={clsx(
                    listStyles.row,
                    selectedRow && listStyles.rowSelected,
                  )}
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
                      onClick={() => toggleSelected(item.id)}
                    >
                      {selectedRow && <Check size={13} strokeWidth={3} />}
                    </button>
                  )}
                  <Link to={href} className={listStyles.cover}>
                    {item.cover ? (
                      <img
                        src={galleryImage(item.cover, 'full')}
                        alt=""
                        loading="lazy"
                        decoding="async"
                      />
                    ) : (
                      <span>{item.title.slice(0, 1)}</span>
                    )}
                  </Link>
                  <div className={listStyles.info}>
                    <div className={listStyles.head}>
                      <Link to={href} className={listStyles.name}>
                        {item.title}
                      </Link>
                      <span className={listStyles.time}>
                        {formatDateTime(item.viewedAt)}
                      </span>
                    </div>
                    <p className={listStyles.meta}>
                      上次打开 · 点继续看回到详情
                    </p>
                  </div>
                  <Link
                    to={href}
                    className={listStyles.continue}
                    aria-label={`继续看 ${item.title}`}
                  >
                    <Play size={15} fill="currentColor" />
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
