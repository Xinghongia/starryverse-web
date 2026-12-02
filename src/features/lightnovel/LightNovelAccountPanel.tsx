import {
  BookMarked,
  Cloud,
  Download,
  Loader2,
  RefreshCw,
  Server,
  Sparkles,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useCloudSync } from '../../app/providers/cloud-sync-context';
import { useSiteAuth } from '../../app/providers/site-auth-context';
import { Avatar } from '../../components/ui/Avatar';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { SiteApiError } from '../../lib/site/api';
import {
  importLightNovelShelf,
  refreshLightNovelShelf,
} from './api';
import type { LightNovelShelfItem } from './types';
import jmStyles from '../manga/JmAccountPanel.module.css';
import styles from './LightNovelAccountPanel.module.css';

function errorText(reason: unknown): string {
  if (reason instanceof SiteApiError) return reason.message;
  return reason instanceof Error ? reason.message : '操作失败，请稍后再试';
}

export function LightNovelAccountPanel({
  open,
  onClose,
  onOpenCloud,
  onChanged,
}: {
  open: boolean;
  onClose: () => void;
  onOpenCloud: () => void;
  onChanged?: (count: number) => void;
}) {
  const { wenku8, refresh } = useSiteAuth();
  const cloud = useCloudSync();
  const [items, setItems] = useState<LightNovelShelfItem[]>([]);
  const [status, setStatus] = useState<'idle' | 'loading' | 'success' | 'error'>(
    'idle',
  );
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  const load = useCallback(async () => {
    setStatus('loading');
    setError('');
    try {
      const result = await refreshLightNovelShelf();
      setItems(result.items);
      onChanged?.(result.items.length);
      setStatus('success');
    } catch (reason) {
      setError(errorText(reason));
      setStatus('error');
    }
  }, [onChanged]);

  useEffect(() => {
    if (!open) return;
    // oxlint-disable-next-line react/set-state-in-effect
    setNotice('');
    void load();
  }, [open, load, reloadKey]);

  const importShelf = async () => {
    setBusy('import');
    setError('');
    setNotice('');
    try {
      const result = await importLightNovelShelf();
      await cloud.syncNow();
      await refresh();
      setItems(result.items);
      onChanged?.(result.items.length);
      setNotice(
        `导入完成：新增 ${result.imported} 本，跳过 ${result.skipped} 本；本站云端书架已更新`,
      );
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy('');
    }
  };

  const groupCounts = new Map<number, number>();
  for (const item of items) {
    groupCounts.set(item.classId, (groupCounts.get(item.classId) ?? 0) + 1);
  }
  const groups = [...groupCounts.entries()].sort((a, b) => a[0] - b[0]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="文库8 个人中心"
      eyebrow="WENKU8 / ACCOUNT"
      size="lg"
    >
      <div className={jmStyles.panel}>
        {notice && <p className={jmStyles.notice}>{notice}</p>}
        {error && <p className={jmStyles.error}>{error}</p>}

        {status === 'loading' && !items.length ? (
          <div className={jmStyles.profileSkeleton} aria-hidden="true">
            <div className={jmStyles.avatar} />
            <div>
              <span className={jmStyles.kicker}>WENKU8 MEMBER</span>
              <h3>正在读取文库8 资料…</h3>
            </div>
          </div>
        ) : (
          <section className={jmStyles.profileCard}>
            <Avatar
              name={wenku8.username || '文'}
              size={64}
              className={jmStyles.avatar}
            />
            <div className={jmStyles.profileMain}>
              <span className={jmStyles.kicker}>
                <Sparkles size={12} />
                WENKU8 MEMBER
              </span>
              <h3>{wenku8.username || '文库8 用户'}</h3>
              <div className={jmStyles.levelRow}>
                <span className={jmStyles.level}>已绑定</span>
                <span className={jmStyles.coin}>
                  <Server size={13} />
                  UID {wenku8.upstreamUserId || '—'}
                </span>
                <span className={jmStyles.favorite}>
                  <BookMarked size={13} />
                  {items.length} 本官方书架
                </span>
              </div>
              <span className={jmStyles.expText}>
                账号密码{wenku8.credentialsSaved ? '已加密保存' : '未保存'} ·
                写回{wenku8.writeback ? '已开启' : '已关闭'}
              </span>
            </div>
          </section>
        )}

        <section className={jmStyles.section}>
          <header className={jmStyles.sectionHead}>
            <div>
              <span className={jmStyles.kicker}>OFFICIAL SHELF</span>
              <h3>
                <BookMarked size={16} />
                官方书架
              </h3>
            </div>
            <Button
              variant="ghost"
              size="sm"
              icon={<RefreshCw size={13} />}
              disabled={busy === 'refresh'}
              onClick={() => {
                setBusy('refresh');
                void load().finally(() => setBusy(''));
              }}
            >
              刷新
            </Button>
          </header>

          {status === 'error' ? (
            <div className={jmStyles.loadError}>
              <p>{error || '官方书架加载失败'}</p>
              <Button
                variant="secondary"
                size="sm"
                icon={<RefreshCw size={13} />}
                onClick={() => setReloadKey((value) => value + 1)}
              >
                重试
              </Button>
            </div>
          ) : (
            <>
              <div className={styles.stats}>
                <div className={styles.stat}>
                  <strong>{items.length}</strong>
                  <span>全部</span>
                </div>
                {groups.map(([classId, count]) => (
                  <div key={classId} className={styles.stat}>
                    <strong>{count}</strong>
                    <span>分组 {classId + 1}</span>
                  </div>
                ))}
              </div>
              <div className={styles.actions}>
                <Button
                  variant="secondary"
                  size="sm"
                  icon={
                    busy === 'import' ? (
                      <Loader2 size={13} className={jmStyles.spin} />
                    ) : (
                      <Download size={13} />
                    )
                  }
                  disabled={Boolean(busy) || !items.length}
                  onClick={() => void importShelf()}
                >
                  {busy === 'import' ? '导入中…' : '导入到本站书架'}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  icon={<Cloud size={13} />}
                  disabled={!items.length}
                  onClick={onOpenCloud}
                >
                  管理官方云端
                </Button>
              </div>
            </>
          )}

          <p className={styles.note}>
            文库8 没有官方阅读历史，所以这里只管理官方书架；本站阅读历史会自动同步到项目云端。
          </p>
        </section>

        <section className={jmStyles.section}>
          <header className={jmStyles.sectionHead}>
            <div>
              <span className={jmStyles.kicker}>CLOUD RULES</span>
              <h3>
                <Cloud size={16} />
                云端关系
              </h3>
            </div>
          </header>
          <p className={styles.note}>
            项目云端书架是主数据；官方书架默认只读。只有打开写回开关，或在这里手动导入/删除时，
            才会改动文库8 官方数据。删除官方条目会同时删除本站云端并保留墓碑，之后导入不会复活。
          </p>
        </section>
      </div>
    </Modal>
  );
}
