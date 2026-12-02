import { RefreshCw, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../../app/providers/auth-context';
import { EmptyState } from '../../../components/feedback/EmptyState';
import { ErrorState } from '../../../components/feedback/ErrorState';
import { Button } from '../../../components/ui/Button';
import { buttonClassName } from '../../../components/ui/buttonStyles';
import { Skeleton } from '../../../components/ui/Skeleton';
import {
  LOCAL_HISTORY_EVENT,
  clearLocalHistory,
  localRecordToItem,
  mergePlayHistory,
  readLocalHistory,
  removeLocalHistory,
} from '../../../lib/history/local-history';
import { HistoryList } from './HistoryList';
import { useHistory } from '../hooks/useHistory';
import styles from '../MyPages.module.css';

export function AnimeHistoryPanel() {
  const { loggedIn } = useAuth();
  const history = useHistory(loggedIn);
  const [localItems, setLocalItems] = useState(() =>
    readLocalHistory().map(localRecordToItem),
  );
  const [clearConfirm, setClearConfirm] = useState(false);
  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [notice, setNotice] = useState('');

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

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(''), 3600);
    return () => window.clearTimeout(timer);
  }, [notice]);

  // 播放页/另一个标签页写本机历史时，这里立即刷新进度。
  useEffect(() => {
    const refresh = () =>
      setLocalItems(readLocalHistory().map(localRecordToItem));
    const onStorage = (event: StorageEvent) => {
      if (event.key === 'anime-republic:local-history') refresh();
    };
    window.addEventListener(LOCAL_HISTORY_EVENT, refresh);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(LOCAL_HISTORY_EVENT, refresh);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  // 登录后把本机记录和云端记录合并，避免游客时看过的作品在登录后消失。
  const mergedItems = useMemo(
    () => (loggedIn ? mergePlayHistory(localItems, history.items) : localItems),
    [loggedIn, localItems, history.items],
  );
  const localOnlyCount = useMemo(
    () =>
      loggedIn
        ? localItems.filter(
            (item) => !history.items.some((cloud) => cloud.videoId === item.videoId),
          ).length
        : 0,
    [loggedIn, localItems, history.items],
  );
  const allSelected =
    mergedItems.length > 0 &&
    mergedItems.every((item) => selected.has(item.videoId));

  const refreshLocal = () => {
    setLocalItems(readLocalHistory().map(localRecordToItem));
  };

  const refreshAll = () => {
    refreshLocal();
    if (loggedIn) history.reload();
  };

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
      setSelected(new Set(mergedItems.map((item) => item.videoId)));
    }
    setDeleteConfirm(false);
  };

  const toggleSelected = (videoId: string) => {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(videoId)) next.delete(videoId);
      else next.add(videoId);
      return next;
    });
    setDeleteConfirm(false);
  };

  const handleClearLocal = () => {
    if (!clearConfirm) {
      setClearConfirm(true);
      return;
    }
    clearLocalHistory();
    setLocalItems([]);
    setSelected(new Set());
    setClearConfirm(false);
  };

  const handleDeleteSelected = async () => {
    if (selected.size === 0 || deleting) return;
    if (!deleteConfirm) {
      setDeleteConfirm(true);
      return;
    }
    setDeleteConfirm(false);
    setDeleting(true);
    setNotice('');
    const ids = [...selected];
    const cloudIds = loggedIn
      ? ids.filter((id) => history.items.some((item) => item.videoId === id))
      : [];
    for (const id of ids) removeLocalHistory(id);
    setLocalItems((current) =>
      current.filter((item) => !selected.has(item.videoId)),
    );

    let cloudFailed = false;
    if (cloudIds.length > 0) {
      try {
        const { myukoApi } = await import('../../../lib/myuko/browser');
        await myukoApi.deletePlayHistory(cloudIds);
        history.removeItems(cloudIds);
        history.reload();
      } catch (error) {
        cloudFailed = true;
        setNotice(error instanceof Error ? error.message : '云端删除失败');
      }
    }

    setSelected(new Set());
    setSelectMode(false);
    setDeleting(false);
    if (!cloudFailed) {
      setNotice(
        cloudIds.length > 0
          ? `已删除 ${ids.length} 部观看记录`
          : `已删除 ${ids.length} 部本机记录`,
      );
    }
  };

  const cloudFailedWithLocal =
    loggedIn && history.status === 'error' && localItems.length > 0;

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
        className={styles.dangerAction}
        icon={<Trash2 size={13} />}
        disabled={selected.size === 0 || deleting}
        onClick={() => void handleDeleteSelected()}
      >
        {deleteConfirm
          ? `再点一次删除 ${selected.size} 部`
          : loggedIn
            ? `删除历史 (${selected.size})`
            : `删除本机记录 (${selected.size})`}
      </Button>
    </>
  );

  return (
    <>
      {notice && <p className={styles.notice}>{notice}</p>}

      {!loggedIn ? (
        <>
          <div className={styles.localNote}>
            <span>
              {selectMode
                ? `已选 ${selected.size} 部`
                : `本机记录 · ${localItems.length} 部${
                    localItems.length > 0
                      ? '；登录后会与云端记录合并。'
                      : '；播放一集后会自动保存。'
                  }`}
            </span>
            <div className={styles.localActions}>
              {selectMode ? (
                selectionActions
              ) : (
                <>
                  <Button
                    variant="ghost"
                    size="sm"
                    icon={<RefreshCw size={13} />}
                    onClick={refreshLocal}
                  >
                    刷新
                  </Button>
                  {localItems.length > 0 && (
                    <Button
                      variant="ghost"
                      size="sm"
                      icon={<Trash2 size={13} />}
                      onClick={handleClearLocal}
                    >
                      {clearConfirm ? '再点一次清空' : '清空本机记录'}
                    </Button>
                  )}
                  {localItems.length > 0 && (
                    <Button variant="secondary" size="sm" onClick={enterSelect}>
                      多选
                    </Button>
                  )}
                </>
              )}
            </div>
          </div>

          {localItems.length === 0 ? (
            <EmptyState
              title="还没有观看记录"
              description="播放任意一集后，记录会保存在本机浏览器；登录后会与云端记录合并。"
              action={
                <Link to="/" className={buttonClassName('primary', 'md')}>
                  去首页看看
                </Link>
              }
            />
          ) : (
            <HistoryList
              items={localItems}
              selectionMode={selectMode}
              selectedIds={selected}
              onToggleSelect={toggleSelected}
            />
          )}
        </>
      ) : history.status === 'loading' ? (
        <HistorySkeleton />
      ) : history.status === 'error' && localItems.length === 0 ? (
        <ErrorState
          title="观看记录没加载出来"
          message={history.error?.message}
          onRetry={history.reload}
        />
      ) : mergedItems.length === 0 ? (
        <EmptyState
          title="还没有观看记录"
          description="播放任意一集后，进度会自动同步到这里；本机记录也会合并显示。"
          action={
            <Link to="/" className={buttonClassName('primary', 'md')}>
              去首页看看
            </Link>
          }
        />
      ) : (
        <>
          {cloudFailedWithLocal && (
            <div className={styles.localNote}>
              <span>云端历史加载失败，先显示本机记录。</span>
              <Button
                variant="ghost"
                size="sm"
                icon={<RefreshCw size={13} />}
                onClick={refreshAll}
              >
                重试
              </Button>
            </div>
          )}
          <div className={styles.resultsHead}>
            <span>
              {selectMode ? (
                `已选 ${selected.size} 部`
              ) : (
                <>
                  共 {mergedItems.length} 部作品
                  {localOnlyCount > 0 && ` · 含本机 ${localOnlyCount} 部`}
                </>
              )}
            </span>
            <div className={styles.localActions}>
              {selectMode ? (
                selectionActions
              ) : (
                <>
                  {localItems.length > 0 && (
                    <Button
                      variant="ghost"
                      size="sm"
                      icon={<Trash2 size={13} />}
                      onClick={handleClearLocal}
                    >
                      {clearConfirm ? '再点一次清空本机' : '清空本机记录'}
                    </Button>
                  )}
                  <Button variant="secondary" size="sm" onClick={enterSelect}>
                    多选
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    icon={<RefreshCw size={13} />}
                    onClick={refreshAll}
                  >
                    刷新
                  </Button>
                </>
              )}
            </div>
          </div>
          <HistoryList
            items={mergedItems}
            selectionMode={selectMode}
            selectedIds={selected}
            onToggleSelect={toggleSelected}
          />
          {history.status !== 'error' &&
            (history.page < history.pages || history.moreError) && (
              <div className={styles.loadMore}>
                {history.moreError && (
                  <p className={styles.moreError}>加载更多失败：{history.moreError}</p>
                )}
                <Button
                  variant="secondary"
                  onClick={history.loadMore}
                  disabled={history.loadingMore}
                >
                  {history.loadingMore ? '加载中…' : '加载更多'}
                </Button>
              </div>
            )}
        </>
      )}
    </>
  );
}

function HistorySkeleton() {
  return (
    <div className={styles.skeletonRows}>
      {Array.from({ length: 5 }, (_, index) => (
        <div key={index} className={styles.skeletonRow}>
          <Skeleton className={styles.skeletonCover} />
          <div className={styles.skeletonText}>
            <Skeleton className={styles.skeletonTitle} />
            <Skeleton className={styles.skeletonMeta} />
          </div>
        </div>
      ))}
    </div>
  );
}
