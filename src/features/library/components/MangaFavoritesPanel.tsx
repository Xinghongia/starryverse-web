import { RefreshCw, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useCloudSync } from '../../../app/providers/cloud-sync-context';
import { useSiteAuth } from '../../../app/providers/site-auth-context';
import { EmptyState } from '../../../components/feedback/EmptyState';
import { Button } from '../../../components/ui/Button';
import { buttonClassName } from '../../../components/ui/buttonStyles';
import { deleteJmCloudFavorite } from '../../manga/api';
import {
  MANGA_FAVORITES_EVENT,
  MANGA_FAVORITES_KEY,
  readMangaFavorites,
  removeMangaFavorite,
} from '../../../lib/manga/favorites';
import type { MangaFavoriteRecord } from '../../manga/types';
import type { FavoriteItem } from '../../../lib/myuko';
import { FavoriteGrid } from './FavoriteGrid';
import pageStyles from '../MyPages.module.css';

function toFavoriteItem(item: MangaFavoriteRecord): FavoriteItem {
  return {
    id: item.albumId,
    targetId: item.albumId,
    videoName: item.title,
    coverUrl: item.cover,
    watchProgress: '',
    episodeNum: '',
    typeItemName: item.categorySub || item.category || '漫画',
    updateSchedule: '',
    totalEpisodes: 0,
    currentEpisodes: 0,
    watchEpisodeNum: 0,
    watchProgressMs: 0,
    watchStatus: 0,
    createdAt: item.createdAt,
  };
}

export function MangaFavoritesPanel() {
  const { manga } = useSiteAuth();
  const cloud = useCloudSync();
  const [items, setItems] = useState<MangaFavoriteRecord[]>(readMangaFavorites);
  const [notice, setNotice] = useState('');
  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [batchConfirm, setBatchConfirm] = useState(false);
  const [syncOfficial, setSyncOfficial] = useState(false);
  const [syncBusy, setSyncBusy] = useState(false);
  const canSyncOfficial = manga.jm.status === 'linked';

  const refresh = useCallback(() => {
    setItems(readMangaFavorites());
  }, []);

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === MANGA_FAVORITES_KEY) refresh();
    };
    window.addEventListener(MANGA_FAVORITES_EVENT, refresh);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(MANGA_FAVORITES_EVENT, refresh);
      window.removeEventListener('storage', onStorage);
    };
  }, [refresh]);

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

  const favoriteItems = useMemo(() => items.map(toFavoriteItem), [items]);
  const allSelected =
    items.length > 0 && items.every((item) => selected.has(item.albumId));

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
    setSelected(
      allSelected ? new Set() : new Set(items.map((item) => item.albumId)),
    );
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

  const removeOfficial = async (albumId: string): Promise<string> => {
    if (!syncOfficial || !canSyncOfficial) return '';
    try {
      const result = await deleteJmCloudFavorite(albumId);
      return result.warning;
    } catch (reason) {
      return reason instanceof Error ? reason.message : 'JM 官方删除失败';
    }
  };

  const handleRemove = async (item: FavoriteItem) => {
    removeMangaFavorite(item.targetId);
    refresh();
    setSyncBusy(true);
    const warning = await removeOfficial(item.targetId);
    if (warning) {
      setNotice(`已取消本站收藏《${item.videoName}》；JM 官方删除失败：${warning}`);
    } else {
      setNotice(
        syncOfficial && canSyncOfficial
          ? `已取消收藏《${item.videoName}》，并同步删除 JM 官方收藏`
          : `已取消收藏《${item.videoName}》`,
      );
    }
    await cloud.syncNow();
    setSyncBusy(false);
  };

  const handleBatchRemove = async () => {
    if (selected.size === 0 || syncBusy) return;
    if (!batchConfirm) {
      setBatchConfirm(true);
      return;
    }
    const ids = [...selected];
    const count = ids.length;
    for (const albumId of ids) removeMangaFavorite(albumId);
    setSelected(new Set());
    setSelectMode(false);
    setBatchConfirm(false);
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
        ? `已取消 ${count} 部收藏；JM 官方有 ${failed} 部删除失败`
        : syncOfficial && canSyncOfficial
          ? `已取消 ${count} 部收藏，并同步删除 JM 官方收藏`
          : `已取消 ${count} 部漫画收藏`,
    );
  };

  return (
    <>
      {notice && <p className={pageStyles.notice}>{notice}</p>}

      {items.length === 0 ? (
        <EmptyState
          title="还没有收藏漫画"
          description="在漫画详情页点收藏，漫画会出现在这里；登录后会同步到本站账号云端。"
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
                    onClick={refresh}
                  >
                    刷新
                  </Button>
                </>
              )}
            </div>
          </div>
          <FavoriteGrid
            items={favoriteItems}
            busyId={null}
            selectionMode={selectMode}
            selectedIds={selected}
            onToggleSelect={toggleSelected}
            onRemove={handleRemove}
            hrefOf={(item) => `/manga/${encodeURIComponent(item.targetId)}`}
          />
        </>
      )}
    </>
  );
}
