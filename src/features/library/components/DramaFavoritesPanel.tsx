import { RefreshCw, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { EmptyState } from '../../../components/feedback/EmptyState';
import { Button } from '../../../components/ui/Button';
import { buttonClassName } from '../../../components/ui/buttonStyles';
import {
  DRAMA_FAVORITES_EVENT,
  DRAMA_FAVORITES_KEY,
  readDramaFavorites,
  removeDramaFavorite,
  type DramaFavorite,
} from '../../../lib/drama/favorites';
import type { FavoriteItem } from '../../../lib/myuko';
import { FavoriteGrid } from './FavoriteGrid';
import pageStyles from '../MyPages.module.css';

function toFavoriteItem(item: DramaFavorite): FavoriteItem {
  return {
    id: item.seriesId,
    targetId: item.seriesId,
    videoName: item.title,
    coverUrl: item.cover,
    watchProgress: '',
    episodeNum: item.episodeCount > 0 ? `共 ${item.episodeCount} 集` : '',
    typeItemName: item.kind === 'manju' ? '漫剧' : '短剧',
    updateSchedule: '',
    totalEpisodes: item.episodeCount,
    currentEpisodes: item.episodeCount,
    watchEpisodeNum: 0,
    watchProgressMs: 0,
    watchStatus: 0,
    createdAt: item.createdAt,
  };
}

export function DramaFavoritesPanel() {
  const [items, setItems] = useState<DramaFavorite[]>(readDramaFavorites);
  const [notice, setNotice] = useState('');
  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [batchConfirm, setBatchConfirm] = useState(false);

  const refresh = useCallback(() => {
    setItems(readDramaFavorites());
  }, []);

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === DRAMA_FAVORITES_KEY) refresh();
    };
    window.addEventListener(DRAMA_FAVORITES_EVENT, refresh);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(DRAMA_FAVORITES_EVENT, refresh);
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
    items.length > 0 &&
    items.every((item) => selected.has(item.seriesId));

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
      setSelected(new Set(items.map((item) => item.seriesId)));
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

  const handleRemove = (item: FavoriteItem) => {
    removeDramaFavorite(item.targetId);
    refresh();
    setNotice(`已取消收藏《${item.videoName}》`);
  };

  const handleBatchRemove = () => {
    if (selected.size === 0) return;
    if (!batchConfirm) {
      setBatchConfirm(true);
      return;
    }
    const count = selected.size;
    for (const seriesId of selected) removeDramaFavorite(seriesId);
    setSelected(new Set());
    setSelectMode(false);
    setBatchConfirm(false);
    refresh();
    setNotice(`已取消 ${count} 部收藏`);
  };

  return (
    <>
      {notice && <p className={pageStyles.notice}>{notice}</p>}

      {items.length === 0 ? (
        <EmptyState
          title="还没有收藏短剧"
          description="在短剧详情页或竖屏刷剧里点收藏，剧会出现在这里；登录后会同步到账号云端。"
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
              {selectMode ? `已选 ${selected.size} 部` : `共 ${items.length} 部`}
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
                    disabled={selected.size === 0}
                    onClick={handleBatchRemove}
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
            hrefOf={(item) => `/drama/${encodeURIComponent(item.targetId)}`}
          />
        </>
      )}
    </>
  );
}
