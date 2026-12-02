import { AlertTriangle, Loader2, RefreshCw, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useCloudSync } from '../../app/providers/cloud-sync-context';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { SiteApiError } from '../../lib/site/api';
import {
  deleteJmCloudFavorite,
  deleteJmCloudHistory,
  getJmCloudFavorites,
  getJmCloudHistory,
} from './api';
import type { MangaFavoriteItem, MangaHistoryItem } from './types';
import styles from './JmCloudPanel.module.css';

function errorText(reason: unknown): string {
  if (reason instanceof SiteApiError) return reason.message;
  return reason instanceof Error ? reason.message : '操作失败，请稍后再试';
}

type Tab = 'favorites' | 'history';

export function JmCloudPanel({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const cloud = useCloudSync();
  const [tab, setTab] = useState<Tab>('favorites');
  const [favorites, setFavorites] = useState<MangaFavoriteItem[]>([]);
  const [favoritePage, setFavoritePage] = useState(1);
  const [favoriteMore, setFavoriteMore] = useState(false);
  const [history, setHistory] = useState<MangaHistoryItem[]>([]);
  const [historyPage, setHistoryPage] = useState(1);
  const [historyMore, setHistoryMore] = useState(false);
  const [status, setStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busyId, setBusyId] = useState('');
  const [confirmId, setConfirmId] = useState('');

  const load = useCallback(
    async (nextTab: Tab, page: number, append: boolean) => {
      setStatus('loading');
      setError('');
      try {
        if (nextTab === 'favorites') {
          const result = await getJmCloudFavorites(page);
          setFavorites((current) =>
            append ? [...current, ...result.items] : result.items,
          );
          setFavoritePage(page);
          setFavoriteMore(result.hasMore);
        } else {
          const result = await getJmCloudHistory(page);
          setHistory((current) =>
            append ? [...current, ...result.items] : result.items,
          );
          setHistoryPage(page);
          setHistoryMore(result.hasMore);
        }
        setStatus('success');
      } catch (reason) {
        setError(errorText(reason));
        setStatus('error');
      }
    },
    [],
  );

  useEffect(() => {
    if (!open) return;
    // oxlint-disable-next-line react/set-state-in-effect
    setNotice('');
    // oxlint-disable-next-line react/set-state-in-effect
    setConfirmId('');
    void load(tab, 1, false);
  }, [open, tab, load]);

  const remove = async (id: string) => {
    if (confirmId !== id) {
      setConfirmId(id);
      return;
    }
    setBusyId(id);
    setError('');
    setNotice('');
    try {
      const result =
        tab === 'favorites'
          ? await deleteJmCloudFavorite(id)
          : await deleteJmCloudHistory(id);
      await cloud.syncNow();
      setNotice(
        result.warning
          ? `本站云端已删除；JM 官方删除失败：${result.warning}`
          : `已删除 JM 官方记录，本站云端同步删除${result.officialRemoved ? '' : '（官方原本没有这条记录）'}`,
      );
      setConfirmId('');
      await load(tab, 1, false);
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusyId('');
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="JM 官方云端"
      eyebrow="会直接修改 JM 账号数据"
      size="lg"
    >
      <div className={styles.wrap}>
        <p className={styles.warning}>
          <AlertTriangle size={15} />
          这里列出的是 JM 官方账号里的收藏和历史。删除会直接改官方云端；
          本站云端会同步删除并保留墓碑，导入时不会复活。
        </p>

        <div className={styles.tabs} role="tablist" aria-label="JM 云端数据">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'favorites'}
            className={`${styles.tab} ${tab === 'favorites' ? styles.tabActive : ''}`}
            onClick={() => setTab('favorites')}
          >
            官方收藏
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'history'}
            className={`${styles.tab} ${tab === 'history' ? styles.tabActive : ''}`}
            onClick={() => setTab('history')}
          >
            官方历史
          </button>
          <Button
            variant="ghost"
            size="sm"
            icon={<RefreshCw size={13} />}
            disabled={status === 'loading'}
            onClick={() => void load(tab, 1, false)}
          >
            刷新
          </Button>
        </div>

        {notice && <p className={styles.notice}>{notice}</p>}
        {error && <p className={styles.error}>{error}</p>}

        {status === 'loading' && !favorites.length && !history.length ? (
          <div className={styles.loading}>
            <Loader2 size={18} className={styles.spin} />
            正在读取 JM 官方云端…
          </div>
        ) : tab === 'favorites' ? (
          favorites.length ? (
            <div className={styles.list}>
              {favorites.map((item) => (
                <article key={item.id} className={styles.row}>
                  <div className={styles.cover}>
                    {item.cover ? <img src={item.cover} alt="" loading="lazy" /> : null}
                  </div>
                  <div className={styles.info}>
                    <strong>{item.title}</strong>
                    <span>
                      JM{item.id}
                      {item.author ? ` · ${item.author}` : ''}
                    </span>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    className={styles.danger}
                    icon={
                      busyId === item.id ? (
                        <Loader2 size={13} className={styles.spin} />
                      ) : (
                        <Trash2 size={13} />
                      )
                    }
                    disabled={Boolean(busyId)}
                    onClick={() => void remove(item.id)}
                  >
                    {confirmId === item.id ? '再点一次删除' : '删除官方收藏'}
                  </Button>
                </article>
              ))}
              {favoriteMore && (
                <div className={styles.more}>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={status === 'loading'}
                    onClick={() => void load('favorites', favoritePage + 1, true)}
                  >
                    加载更多官方收藏
                  </Button>
                </div>
              )}
            </div>
          ) : (
            <p className={styles.empty}>JM 官方账号暂时没有收藏。</p>
          )
        ) : history.length ? (
          <div className={styles.list}>
            {history.map((item) => (
              <article key={item.albumId} className={styles.row}>
                <div className={styles.cover}>
                  {item.cover ? <img src={item.cover} alt="" loading="lazy" /> : null}
                </div>
                <div className={styles.info}>
                  <strong>{item.title}</strong>
                  <span>
                    JM{item.albumId}
                    {item.total > 0
                      ? ` · 第 ${item.page + 1}/${item.total} 页`
                      : ''}
                  </span>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  className={styles.danger}
                  icon={
                    busyId === item.albumId ? (
                      <Loader2 size={13} className={styles.spin} />
                    ) : (
                      <Trash2 size={13} />
                    )
                  }
                  disabled={Boolean(busyId)}
                  onClick={() => void remove(item.albumId)}
                >
                  {confirmId === item.albumId ? '再点一次删除' : '删除官方历史'}
                </Button>
              </article>
            ))}
            {historyMore && (
              <div className={styles.more}>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={status === 'loading'}
                  onClick={() => void load('history', historyPage + 1, true)}
                >
                  加载更多官方历史
                </Button>
              </div>
            )}
          </div>
        ) : (
          <p className={styles.empty}>JM 官方账号暂时没有阅读历史。</p>
        )}
      </div>
    </Modal>
  );
}
