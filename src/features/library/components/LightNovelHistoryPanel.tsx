import { RefreshCw, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { EmptyState } from '../../../components/feedback/EmptyState';
import { Button } from '../../../components/ui/Button';
import { buttonClassName } from '../../../components/ui/buttonStyles';
import {
  LIGHTNOVEL_PROGRESS_EVENT,
  LIGHTNOVEL_PROGRESS_PREFIX,
  clearLightNovelProgress,
  listLightNovelProgress,
  removeLightNovelProgress,
  type LightNovelProgressEntry,
} from '../../lightnovel/progress';
import { LightNovelHistoryList } from './LightNovelHistoryList';
import styles from '../MyPages.module.css';

export function LightNovelHistoryPanel() {
  const [items, setItems] = useState<LightNovelProgressEntry[]>(
    listLightNovelProgress,
  );
  const [notice, setNotice] = useState('');
  const [clearConfirm, setClearConfirm] = useState(false);

  const refresh = useCallback(() => {
    setItems(listLightNovelProgress());
  }, []);

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (
        event.key === null ||
        event.key.startsWith(LIGHTNOVEL_PROGRESS_PREFIX)
      ) {
        refresh();
      }
    };
    window.addEventListener(LIGHTNOVEL_PROGRESS_EVENT, refresh);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(LIGHTNOVEL_PROGRESS_EVENT, refresh);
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

  const handleRemove = (item: LightNovelProgressEntry) => {
    removeLightNovelProgress(item.aid);
    setNotice(`已删除《${item.bookTitle || '未命名轻小说'}》的阅读记录`);
  };

  const handleClear = () => {
    if (!clearConfirm) {
      setClearConfirm(true);
      return;
    }
    const count = items.length;
    clearLightNovelProgress();
    setClearConfirm(false);
    setNotice(`已清空 ${count} 本轻小说阅读记录`);
  };

  return (
    <>
      {notice && <p className={styles.notice}>{notice}</p>}

      {items.length === 0 ? (
        <EmptyState
          title="还没有轻小说阅读记录"
          description="打开任意一本轻小说，读到哪一章都会记在这里；登录后自动同步云端。"
          action={
            <Link
              to="/browse?type=lightnovel"
              className={buttonClassName('primary', 'md')}
            >
              去轻小说文库找书
            </Link>
          }
        />
      ) : (
        <>
          <div className={styles.resultsHead}>
            <span>共 {items.length} 本 · 按最近阅读排序</span>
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
                {clearConfirm
                  ? `再点一次清空 ${items.length} 本`
                  : '清空阅读记录'}
              </Button>
            </div>
          </div>
          <LightNovelHistoryList items={items} onRemove={handleRemove} />
        </>
      )}
    </>
  );
}
