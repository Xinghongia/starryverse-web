import { RefreshCw, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { EmptyState } from '../../../components/feedback/EmptyState';
import { Button } from '../../../components/ui/Button';
import { buttonClassName } from '../../../components/ui/buttonStyles';
import {
  AUDIO_PROGRESS_EVENT,
  AUDIO_PROGRESS_PREFIX,
  clearAudioProgress,
  listAudioProgress,
  removeAudioProgress,
  type AudioProgress,
} from '../../audio/progress';
import { AudioHistoryList } from './AudioHistoryList';
import styles from '../MyPages.module.css';

export function AudioHistoryPanel() {
  const [items, setItems] = useState<AudioProgress[]>(listAudioProgress);
  const [notice, setNotice] = useState('');
  const [clearConfirm, setClearConfirm] = useState(false);

  const refresh = useCallback(() => {
    setItems(listAudioProgress());
  }, []);

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key.startsWith(AUDIO_PROGRESS_PREFIX)) {
        refresh();
      }
    };
    window.addEventListener(AUDIO_PROGRESS_EVENT, refresh);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(AUDIO_PROGRESS_EVENT, refresh);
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

  const handleRemove = (item: AudioProgress) => {
    removeAudioProgress(item.bookId);
    setNotice(`已删除《${item.title || '未命名听书'}》的收听记录`);
  };

  const handleClear = () => {
    if (!clearConfirm) {
      setClearConfirm(true);
      return;
    }
    const count = items.length;
    clearAudioProgress();
    setClearConfirm(false);
    setNotice(`已清空 ${count} 条收听记录`);
  };

  return (
    <>
      {notice && <p className={styles.notice}>{notice}</p>}

      {items.length === 0 ? (
        <EmptyState
          title="还没有收听记录"
          description="打开任意一本听书或小说的智能朗读，听到哪一章都会记在这里；登录后会同步到账号云端。"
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
                {clearConfirm
                  ? `再点一次清空 ${items.length} 本`
                  : '清空收听记录'}
              </Button>
            </div>
          </div>
          <AudioHistoryList items={items} onRemove={handleRemove} />
        </>
      )}
    </>
  );
}
