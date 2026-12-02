import {
  AlertTriangle,
  Download,
  Loader2,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useCloudSync } from '../../app/providers/cloud-sync-context';
import { useSiteAuth } from '../../app/providers/site-auth-context';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { SiteApiError } from '../../lib/site/api';
import {
  importLightNovelShelf,
  refreshLightNovelShelf,
  removeLightNovelOfficialShelfItem,
} from './api';
import type { LightNovelShelfItem } from './types';
import jmStyles from '../manga/JmCloudPanel.module.css';

function errorText(reason: unknown): string {
  if (reason instanceof SiteApiError) return reason.message;
  return reason instanceof Error ? reason.message : '操作失败，请稍后再试';
}

export function LightNovelCloudPanel({
  open,
  onClose,
  onChanged,
}: {
  open: boolean;
  onClose: () => void;
  onChanged?: (count: number) => void;
}) {
  const cloud = useCloudSync();
  const { refresh } = useSiteAuth();
  const [items, setItems] = useState<LightNovelShelfItem[]>([]);
  const [status, setStatus] = useState<'idle' | 'loading' | 'success' | 'error'>(
    'idle',
  );
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState('');
  const [busyId, setBusyId] = useState('');
  const [confirmId, setConfirmId] = useState('');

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
    // oxlint-disable-next-line react/set-state-in-effect
    setConfirmId('');
    void load();
  }, [open, load]);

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

  const remove = async (aid: number) => {
    if (confirmId !== String(aid)) {
      setConfirmId(String(aid));
      return;
    }
    setBusyId(String(aid));
    setError('');
    setNotice('');
    try {
      await removeLightNovelOfficialShelfItem(aid);
      await cloud.syncNow();
      await refresh();
      setNotice('已删除官方书架条目，本站云端书架同步删除并保留墓碑');
      setConfirmId('');
      await load();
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
      title="文库8 官方云端"
      eyebrow="会直接修改文库8 账号数据"
      size="lg"
    >
      <div className={jmStyles.wrap}>
        <p className={jmStyles.warning}>
          <AlertTriangle size={15} />
          这里列出的是文库8 官方书架。删除会直接改官方书架，同时删除本站云端书架并保留墓碑；
          之后再次导入也不会复活。文库8 没有官方阅读历史，所以这里只管理书架。
        </p>

        <div className={jmStyles.tabs}>
          <Button
            variant="ghost"
            size="sm"
            icon={<RefreshCw size={13} />}
            disabled={status === 'loading'}
            onClick={() => void load()}
          >
            刷新
          </Button>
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
        </div>

        {notice && <p className={jmStyles.notice}>{notice}</p>}
        {error && <p className={jmStyles.error}>{error}</p>}

        {status === 'loading' && !items.length ? (
          <div className={jmStyles.loading}>
            <Loader2 size={18} className={jmStyles.spin} />
            正在读取文库8 官方书架…
          </div>
        ) : status === 'error' ? (
          <div className={jmStyles.loading}>
            <p>{error || '官方书架加载失败'}</p>
            <Button
              variant="secondary"
              size="sm"
              icon={<RefreshCw size={13} />}
              onClick={() => void load()}
            >
              重试
            </Button>
          </div>
        ) : items.length ? (
          <div className={jmStyles.list}>
            {items.map((item) => (
              <article key={item.aid} className={jmStyles.row}>
                <div className={jmStyles.cover}>
                  {item.cover ? (
                    <img src={item.cover} alt="" loading="lazy" />
                  ) : null}
                </div>
                <div className={jmStyles.info}>
                  <strong>{item.title}</strong>
                  <span>
                    {item.author || '佚名'} · 分组 {item.classId + 1}
                    {item.chapterTitle ? ` · ${item.chapterTitle}` : ''}
                  </span>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  className={jmStyles.danger}
                  icon={
                    busyId === String(item.aid) ? (
                      <Loader2 size={13} className={jmStyles.spin} />
                    ) : (
                      <Trash2 size={13} />
                    )
                  }
                  disabled={Boolean(busyId)}
                  onClick={() => void remove(item.aid)}
                >
                  {confirmId === String(item.aid)
                    ? '再点一次删除'
                    : '删除官方书架'}
                </Button>
              </article>
            ))}
          </div>
        ) : (
          <p className={jmStyles.empty}>文库8 官方书架暂时是空的。</p>
        )}
      </div>
    </Modal>
  );
}
