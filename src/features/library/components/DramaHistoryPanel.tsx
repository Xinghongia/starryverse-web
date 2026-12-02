import clsx from 'clsx';
import { Check, Play, RefreshCw, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { EmptyState } from '../../../components/feedback/EmptyState';
import { Button } from '../../../components/ui/Button';
import { buttonClassName } from '../../../components/ui/buttonStyles';
import { formatDateTime } from '../../../lib/format/date';
import {
  clearDramaHistory,
  DRAMA_HISTORY_EVENT,
  DRAMA_HISTORY_KEY,
  readDramaHistory,
  removeDramaHistory,
  type DramaHistoryRecord,
} from '../../../lib/drama/history';
import listStyles from './HistoryList.module.css';
import pageStyles from '../MyPages.module.css';

function percentOf(record: DramaHistoryRecord): number {
  if (record.episodeCount <= 0) return 0;
  const within =
    record.duration > 0
      ? Math.min(1, Math.max(0, record.position / record.duration))
      : 0;
  return Math.min(
    100,
    ((record.episodeIndex + within) / record.episodeCount) * 100,
  );
}

export function DramaHistoryPanel() {
  const [items, setItems] = useState<DramaHistoryRecord[]>(readDramaHistory);
  const [notice, setNotice] = useState('');
  const [clearConfirm, setClearConfirm] = useState(false);
  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [deleteConfirm, setDeleteConfirm] = useState(false);

  const refresh = useCallback(() => {
    setItems(readDramaHistory());
  }, []);

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === DRAMA_HISTORY_KEY) refresh();
    };
    window.addEventListener(DRAMA_HISTORY_EVENT, refresh);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(DRAMA_HISTORY_EVENT, refresh);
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
    items.length > 0 &&
    items.every((item) => selected.has(item.seriesId));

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
    if (allSelected) {
      setSelected(new Set());
    } else {
      setSelected(new Set(items.map((item) => item.seriesId)));
    }
    setDeleteConfirm(false);
  };

  const toggleSelected = (seriesId: string) => {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(seriesId)) next.delete(seriesId);
      else next.add(seriesId);
      return next;
    });
    setDeleteConfirm(false);
  };

  const handleClear = () => {
    if (!clearConfirm) {
      setClearConfirm(true);
      return;
    }
    const count = items.length;
    clearDramaHistory();
    setItems([]);
    setSelected(new Set());
    setSelectMode(false);
    setClearConfirm(false);
    setNotice(`已清空 ${count} 条短剧记录`);
  };

  const handleDeleteSelected = () => {
    if (selected.size === 0) return;
    if (!deleteConfirm) {
      setDeleteConfirm(true);
      return;
    }
    const count = selected.size;
    for (const seriesId of selected) removeDramaHistory(seriesId);
    setSelected(new Set());
    setSelectMode(false);
    setDeleteConfirm(false);
    refresh();
    setNotice(`已删除 ${count} 条短剧记录`);
  };

  const selectionActions = (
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
        disabled={selected.size === 0}
        onClick={handleDeleteSelected}
      >
        {deleteConfirm
          ? `再点一次删除 ${selected.size} 部`
          : `删除记录 (${selected.size})`}
      </Button>
    </>
  );

  return (
    <>
      {notice && <p className={pageStyles.notice}>{notice}</p>}

      {items.length === 0 ? (
        <EmptyState
          title="还没有短剧记录"
          description="在短剧频道或竖屏刷剧里看过的剧都会记在这里；登录后会同步到账号云端。"
          action={
            <Link to="/drama/feed" className={buttonClassName('primary', 'md')}>
              去刷短剧
            </Link>
          }
        />
      ) : (
        <>
          <div className={pageStyles.resultsHead}>
            <span>
              {selectMode
                ? `已选 ${selected.size} 部`
                : `共 ${items.length} 部 · 按最近观看排序`}
            </span>
            <div className={pageStyles.localActions}>
              {selectMode ? (
                selectionActions
              ) : (
                <>
                  <Button
                    variant="ghost"
                    size="sm"
                    icon={<Trash2 size={13} />}
                    onClick={handleClear}
                  >
                    {clearConfirm ? '再点一次清空' : '清空记录'}
                  </Button>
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
                </>
              )}
            </div>
          </div>

          <div className={listStyles.list}>
            {items.map((item) => {
              const selectedItem = selected.has(item.seriesId);
              const percent = percentOf(item);
              return (
                <article
                  key={item.seriesId}
                  className={clsx(
                    listStyles.row,
                    selectedItem && listStyles.rowSelected,
                  )}
                >
                  {selectMode && (
                    <button
                      type="button"
                      className={clsx(
                        listStyles.select,
                        selectedItem && listStyles.selectActive,
                      )}
                      aria-pressed={selectedItem}
                      aria-label={
                        selectedItem
                          ? `取消选择 ${item.title}`
                          : `选择 ${item.title}`
                      }
                      onClick={() => toggleSelected(item.seriesId)}
                    >
                      {selectedItem && <Check size={13} strokeWidth={3} />}
                    </button>
                  )}

                  <Link
                    to={`/drama/${encodeURIComponent(item.seriesId)}`}
                    className={listStyles.cover}
                    title={`查看《${item.title}》详情`}
                  >
                    {item.cover ? (
                      <img
                        src={item.cover}
                        alt=""
                        loading="lazy"
                        decoding="async"
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <span>{item.title.slice(0, 1)}</span>
                    )}
                  </Link>

                  <div className={listStyles.info}>
                    <div className={listStyles.head}>
                      <Link
                        to={`/drama/${encodeURIComponent(item.seriesId)}`}
                        className={listStyles.name}
                        title={`查看《${item.title}》详情`}
                      >
                        {item.title}
                      </Link>
                      <span className={listStyles.time}>
                        {formatDateTime(item.updatedAt)}
                      </span>
                    </div>
                    <p className={listStyles.meta}>
                      {item.kind === 'manju' ? '漫剧' : '短剧'} · 看到第{' '}
                      {item.episodeIndex + 1} 集
                      {item.episodeCount > 0
                        ? ` / 共 ${item.episodeCount} 集`
                        : ''}
                      {item.duration > 0
                        ? ` · ${Math.round(item.position)} / ${Math.round(item.duration)} 秒`
                        : ''}
                    </p>
                    {percent > 0 && (
                      <div className={listStyles.bar} aria-hidden="true">
                        <span
                          style={{
                            width: `${Math.max(2, Math.round(percent))}%`,
                          }}
                        />
                      </div>
                    )}
                  </div>

                  <Link
                    to={`/drama/${encodeURIComponent(item.seriesId)}/play/${item.episodeIndex + 1}`}
                    className={listStyles.continue}
                    aria-label={`继续观看 ${item.title}`}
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
