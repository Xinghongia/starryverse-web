import { RefreshCw, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { EmptyState } from '../../../components/feedback/EmptyState';
import { Button } from '../../../components/ui/Button';
import { buttonClassName } from '../../../components/ui/buttonStyles';
import {
  SHELF_EVENT,
  SHELF_STORAGE_KEY,
  clearShelf,
  readShelf,
  removeFromShelf,
  type ShelfItem,
} from '../../../lib/shelf/shelf';
import { readAudioProgress } from '../../audio/progress';
import { NovelShelfGrid, type ShelfEntry } from './NovelShelfGrid';
import styles from '../MyPages.module.css';

function readAudioShelf(): ShelfItem[] {
  return readShelf().filter((item) => item.mediaType === 'audio');
}

export function AudioShelfPanel() {
  const [items, setItems] = useState<ShelfItem[]>(readAudioShelf);
  const [notice, setNotice] = useState('');
  const [clearConfirm, setClearConfirm] = useState(false);

  const refresh = useCallback(() => {
    setItems(readAudioShelf());
  }, []);

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === SHELF_STORAGE_KEY || event.key === null) refresh();
    };
    window.addEventListener(SHELF_EVENT, refresh);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(SHELF_EVENT, refresh);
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

  const entries = useMemo<ShelfEntry[]>(
    () =>
      items
        .map((item) => ({ item, progress: readAudioProgress(item.id) }))
        .sort((a, b) => {
          const aTime = Math.max(a.item.addedAt, a.progress?.updatedAt ?? 0);
          const bTime = Math.max(b.item.addedAt, b.progress?.updatedAt ?? 0);
          return bTime - aTime;
        }),
    [items],
  );

  const handleRemove = (item: ShelfItem) => {
    removeFromShelf('audio', item.id);
    setNotice(`已把《${item.title}》移出听书书架`);
  };

  const handleClear = () => {
    if (!clearConfirm) {
      setClearConfirm(true);
      return;
    }
    const count = items.length;
    clearShelf('audio');
    setClearConfirm(false);
    setNotice(`已清空 ${count} 本听书`);
  };

  return (
    <>
      {notice && <p className={styles.notice}>{notice}</p>}

      {items.length === 0 ? (
        <EmptyState
          title="听书书架还是空的"
          description="在听书页或听书详情里点「加入书架」；普通小说的智能朗读版留在小说书架。"
          action={
            <Link
              to="/browse?type=audio"
              className={buttonClassName('primary', 'md')}
            >
              去听书书库
            </Link>
          }
        />
      ) : (
        <>
          <div className={styles.resultsHead}>
            <span>共 {items.length} 本 · 按最近收听排序</span>
            <div className={styles.localActions}>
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
                className={styles.dangerAction}
                icon={<Trash2 size={13} />}
                onClick={handleClear}
              >
                {clearConfirm ? `再点一次清空 ${items.length} 本` : '清空书架'}
              </Button>
            </div>
          </div>
          <NovelShelfGrid
            entries={entries}
            onRemove={handleRemove}
            mode="listen"
          />
        </>
      )}
    </>
  );
}
