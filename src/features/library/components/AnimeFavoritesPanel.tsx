import { RefreshCw, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useSiteAuth } from '../../../app/providers/site-auth-context';
import { EmptyState } from '../../../components/feedback/EmptyState';
import { ErrorState } from '../../../components/feedback/ErrorState';
import { PosterGridSkeleton } from '../../../components/media/PosterGridSkeleton';
import { Button } from '../../../components/ui/Button';
import { buttonClassName } from '../../../components/ui/buttonStyles';
import type { AnimeFavorite } from '../../../lib/favorites/anime-favorites';
import type { FavoriteItem } from '../../../lib/myuko';
import { FavoriteGrid } from './FavoriteGrid';
import { LibraryGate } from './LibraryGate';
import { useAnimeFavorites } from '../hooks/useAnimeFavorites';
import styles from '../MyPages.module.css';

function toFavoriteItem(item: AnimeFavorite): FavoriteItem {
  return {
    id: item.videoId,
    targetId: item.videoId,
    videoName: item.videoName,
    coverUrl: item.coverUrl,
    watchProgress: item.watchProgress ?? '',
    episodeNum: item.episodeNum ?? '',
    typeItemName: item.typeItemName ?? '',
    updateSchedule: item.updateSchedule ?? '',
    totalEpisodes: 0,
    currentEpisodes: item.currentEpisodes ?? 0,
    watchEpisodeNum: 0,
    watchProgressMs: 0,
    watchStatus: 0,
    createdAt: item.createdAt,
  };
}

export function AnimeFavoritesPanel() {
  const { user: siteUser, myuko } = useSiteAuth();
  const favorites = useAnimeFavorites(Boolean(siteUser));
  const items = useMemo(
    () => favorites.items.map(toFavoriteItem),
    [favorites.items],
  );
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [batchBusy, setBatchBusy] = useState(false);
  const [batchConfirm, setBatchConfirm] = useState(false);
  const [syncOfficial, setSyncOfficial] = useState(false);
  const canSyncOfficial = myuko.status === 'linked';
  const loginHref = '/login?redirect=%2Ffavorites';

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(''), 3600);
    return () => window.clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    if (!batchConfirm) return;
    const timer = window.setTimeout(() => setBatchConfirm(false), 3200);
    return () => window.clearTimeout(timer);
  }, [batchConfirm]);

  const allSelected =
    items.length > 0 && items.every((item) => selected.has(item.id));

  const enterSelect = () => {
    setSelectMode(true);
    setSelected(new Set());
    setBatchConfirm(false);
  };

  const exitSelect = () => {
    setSelectMode(false);
    setSelected(new Set());
    setBatchConfirm(false);
  };

  const toggleSelectAll = () => {
    if (allSelected) {
      setSelected(new Set());
    } else {
      setSelected(new Set(items.map((item) => item.id)));
    }
    setBatchConfirm(false);
  };

  const toggleSelected = (id: string) => {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    setBatchConfirm(false);
  };

  const handleRemove = async (item: FavoriteItem) => {
    if (removingId || batchBusy) return;
    setRemovingId(item.id);
    try {
      await favorites.remove(item.targetId, syncOfficial && canSyncOfficial);
      setNotice(
        syncOfficial && canSyncOfficial
          ? `已取消收藏《${item.videoName}》，并同步删除动漫共和国收藏`
          : `已取消收藏《${item.videoName}》`,
      );
    } catch (error) {
      setNotice(error instanceof Error ? error.message : '取消收藏失败');
    } finally {
      setRemovingId(null);
    }
  };

  const handleBatchRemove = async () => {
    if (selected.size === 0 || batchBusy) return;
    if (!batchConfirm) {
      setBatchConfirm(true);
      return;
    }
    setBatchConfirm(false);
    setBatchBusy(true);
    setNotice('');
    const ids = [...selected];
    let failed = 0;
    for (const id of ids) {
      try {
        await favorites.remove(id, syncOfficial && canSyncOfficial);
      } catch {
        failed += 1;
      }
    }
    setBatchBusy(false);
    setSelected(new Set());
    setSelectMode(false);
    setNotice(
      failed > 0
        ? `已取消 ${ids.length - failed} 部收藏，${failed} 部失败`
        : syncOfficial && canSyncOfficial
          ? `已取消 ${ids.length} 部收藏，并同步删除动漫共和国收藏`
          : `已取消 ${ids.length} 部收藏`,
    );
  };

  return (
    <>
      {notice && <p className={styles.notice}>{notice}</p>}

      {!siteUser ? (
        <LibraryGate
          title="登录后查看收藏"
          description="收藏以本站账号云端为准，换设备登录也能恢复；绑定动漫共和国后可同步官方收藏。"
          loginHref={loginHref}
        />
      ) : favorites.status === 'loading' ? (
        <PosterGridSkeleton count={10} />
      ) : favorites.status === 'error' ? (
        <ErrorState
          title="收藏列表没加载出来"
          message={favorites.error?.message}
          onRetry={favorites.reload}
        />
      ) : items.length === 0 ? (
        <EmptyState
          title="收藏架还是空的"
          description="去详情页点个收藏，作品就会出现在这里。"
          action={
            <Link to="/browse" className={buttonClassName('primary', 'md')}>
              去片库看看
            </Link>
          }
        />
      ) : (
        <>
          <div className={styles.resultsHead}>
            <span>
              {selectMode ? `已选 ${selected.size} 部` : `共 ${items.length} 部`}
            </span>
            <div className={styles.localActions}>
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
                    disabled={batchBusy}
                    onChange={(event) => setSyncOfficial(event.target.checked)}
                  />
                  同时从动漫共和国云端删除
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
                    className={styles.dangerAction}
                    icon={<Trash2 size={13} />}
                    disabled={selected.size === 0 || batchBusy}
                    onClick={() => void handleBatchRemove()}
                  >
                    {batchConfirm
                      ? `再点一次取消 ${selected.size} 部`
                      : `取消收藏 (${selected.size})`}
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
                    onClick={favorites.reload}
                  >
                    刷新
                  </Button>
                </>
              )}
            </div>
          </div>
          <FavoriteGrid
            items={items}
            busyId={removingId}
            selectionMode={selectMode}
            selectedIds={selected}
            onToggleSelect={toggleSelected}
            onRemove={handleRemove}
          />
        </>
      )}
    </>
  );
}
