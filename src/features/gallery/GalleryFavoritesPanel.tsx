import { RefreshCw, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useCloudSync } from '../../app/providers/cloud-sync-context';
import { EmptyState } from '../../components/feedback/EmptyState';
import { Button } from '../../components/ui/Button';
import { buttonClassName } from '../../components/ui/buttonStyles';
import {
  GALLERY_FAVORITES_EVENT,
  GALLERY_FAVORITES_KEY,
  readGalleryFavorites,
  removeGalleryFavorite,
} from '../../lib/gallery/favorites';
import type { FavoriteItem } from '../../lib/myuko';
import { FavoriteGrid } from '../library/components/FavoriteGrid';
import pageStyles from '../library/MyPages.module.css';
import { galleryImage } from './api';
import type { GalleryFavoriteRecord } from './types';

function toFavoriteItem(record: GalleryFavoriteRecord): FavoriteItem {
  return {
    id: record.id,
    targetId: record.id,
    videoName: record.title,
    coverUrl: galleryImage(record.cover, 'full'),
    watchProgress: [
      record.photos ? `${record.photos} 张` : '',
      record.videos ? `${record.videos} 段视频` : '',
    ]
      .filter(Boolean)
      .join(' · '),
    episodeNum: '',
    typeItemName: '美图',
    updateSchedule: '',
    totalEpisodes: 0,
    currentEpisodes: 0,
    watchEpisodeNum: 0,
    watchProgressMs: 0,
    watchStatus: 0,
    createdAt: record.createdAt,
  };
}

export function GalleryFavoritesPanel() {
  const cloud = useCloudSync();
  const [items, setItems] = useState<GalleryFavoriteRecord[]>(() =>
    readGalleryFavorites(),
  );
  const [notice, setNotice] = useState('');
  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [batchConfirm, setBatchConfirm] = useState(false);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(() => {
    setItems(readGalleryFavorites());
  }, []);

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === GALLERY_FAVORITES_KEY) refresh();
    };
    window.addEventListener(GALLERY_FAVORITES_EVENT, refresh);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(GALLERY_FAVORITES_EVENT, refresh);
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
    setSelected(
      allSelected ? new Set() : new Set(items.map((item) => item.id)),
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

  const handleRemove = async (item: FavoriteItem) => {
    removeGalleryFavorite(item.targetId);
    refresh();
    setBusy(true);
    await cloud.syncNow();
    setBusy(false);
    setNotice(`已取消收藏《${item.videoName}》`);
  };

  const handleBatchRemove = async () => {
    if (!selected.size || busy) return;
    if (!batchConfirm) {
      setBatchConfirm(true);
      return;
    }
    const ids = [...selected];
    for (const id of ids) removeGalleryFavorite(id);
    setSelected(new Set());
    setSelectMode(false);
    setBatchConfirm(false);
    refresh();
    setBusy(true);
    await cloud.syncNow();
    setBusy(false);
    setNotice(`已取消 ${ids.length} 篇美图收藏`);
  };

  return (
    <>
      {notice && <p className={pageStyles.notice}>{notice}</p>}

      {items.length === 0 ? (
        <EmptyState
          title="还没有收藏美图"
          description="在美图详情页点收藏，就会出现在这里；登录后会同步到本站账号云端。"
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
                    onClick={() => void handleBatchRemove()}
                  >
                    {batchConfirm
                      ? `再点一次取消 ${selected.size} 篇`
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
            busyId={busy ? 'all' : null}
            selectionMode={selectMode}
            selectedIds={selected}
            onToggleSelect={toggleSelected}
            onRemove={handleRemove}
            hrefOf={(item) => `/gallery/${encodeURIComponent(item.targetId)}`}
          />
        </>
      )}
    </>
  );
}
