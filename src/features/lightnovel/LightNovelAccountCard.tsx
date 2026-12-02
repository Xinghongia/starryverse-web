import {
  BookMarked,
  Cloud,
  Download,
  Link2,
  Loader2,
  RefreshCw,
  Unlink,
  UserRound,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useCloudSync } from '../../app/providers/cloud-sync-context';
import { useSiteAuth } from '../../app/providers/site-auth-context';
import { Avatar } from '../../components/ui/Avatar';
import { Button } from '../../components/ui/Button';
import { buttonClassName } from '../../components/ui/buttonStyles';
import { SiteApiError } from '../../lib/site/api';
import {
  getLightNovelShelf,
  importLightNovelShelf,
  refreshLightNovelShelf,
  unlinkLightNovel,
  updateLightNovelSettings,
} from './api';
import { LightNovelAccountPanel } from './LightNovelAccountPanel';
import { LightNovelCloudPanel } from './LightNovelCloudPanel';
import styles from '../manga/MangaAccountCard.module.css';

function errorText(reason: unknown): string {
  if (reason instanceof SiteApiError) return reason.message;
  return reason instanceof Error ? reason.message : '操作失败，请稍后再试';
}

export function LightNovelAccountCard() {
  const { user, wenku8, refresh } = useSiteAuth();
  const cloud = useCloudSync();
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [confirmUnlink, setConfirmUnlink] = useState(false);
  const [shelfCount, setShelfCount] = useState<number | null>(null);
  const [accountOpen, setAccountOpen] = useState(false);
  const [cloudOpen, setCloudOpen] = useState(false);
  const handleShelfCount = useCallback((count: number) => {
    setShelfCount(count);
  }, []);

  useEffect(() => {
    if (!user || wenku8.status !== 'linked') {
      // oxlint-disable-next-line react/set-state-in-effect
      setShelfCount(null);
      return;
    }
    let cancelled = false;
    getLightNovelShelf()
      .then((result) => {
        if (!cancelled) setShelfCount(result.items.length);
      })
      .catch(() => {
        if (!cancelled) setShelfCount(null);
      });
    return () => {
      cancelled = true;
    };
  }, [user, wenku8.status]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(''), 4200);
    return () => window.clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    if (!confirmUnlink) return;
    const timer = window.setTimeout(() => setConfirmUnlink(false), 3200);
    return () => window.clearTimeout(timer);
  }, [confirmUnlink]);

  if (!user) return null;

  const linked = wenku8.status === 'linked';
  const needsRelogin = wenku8.status === 'needs_relogin';

  const toggleWriteback = async () => {
    if (!linked || busy) return;
    setBusy('writeback');
    setError('');
    try {
      const next = !wenku8.writeback;
      await updateLightNovelSettings({ writeback: next });
      await refresh();
      setNotice(
        next
          ? '已开启写回：加书架、删书架和章级书签会同步到文库8 官方书架'
          : '已关闭写回：只保存到本站云端书架',
      );
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy('');
    }
  };

  const refreshShelf = async () => {
    if (!linked || busy) return;
    setBusy('refresh');
    setError('');
    try {
      const result = await refreshLightNovelShelf();
      setShelfCount(result.items.length);
      setNotice(`官方书架已刷新，共 ${result.items.length} 本`);
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy('');
    }
  };

  const importShelf = async () => {
    if (!linked || busy) return;
    setBusy('import');
    setError('');
    setNotice('');
    try {
      const result = await importLightNovelShelf();
      await cloud.syncNow();
      await refresh();
      setShelfCount(result.items.length);
      setNotice(
        `导入完成：新增 ${result.imported} 本，跳过 ${result.skipped} 本；本站云端书架已更新`,
      );
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy('');
    }
  };

  const unlink = async () => {
    if (!confirmUnlink) {
      setConfirmUnlink(true);
      return;
    }
    setBusy('unlink');
    setError('');
    try {
      await unlinkLightNovel();
      await refresh();
      setConfirmUnlink(false);
      setShelfCount(null);
      setNotice('已解绑文库8 账号；本站书架和阅读进度会保留');
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy('');
    }
  };

  return (
    <section className={styles.card}>
      <div className={styles.head}>
        <div>
          <h2>
            <BookMarked size={18} />
            轻小说文库8
          </h2>
          <p>
            绑定后可以导入官方书架、管理官方云端；不绑定也能看轻小说、用本站云端书架。
          </p>
        </div>
        <div className={styles.rowActions}>
          {linked ? (
            <span className={`${styles.status} ${styles.statusOn}`}>已绑定</span>
          ) : needsRelogin ? (
            <span className={styles.status}>需要重新登录</span>
          ) : (
            <span className={styles.status}>未绑定</span>
          )}
          <Link
            to="/account/link-wenku8?redirect=/account"
            className={buttonClassName('secondary', 'sm')}
          >
            {linked || needsRelogin ? '重新绑定' : '绑定文库8账号'}
          </Link>
        </div>
      </div>

      {notice && <p className={styles.notice}>{notice}</p>}
      {error && <p className={styles.error}>{error}</p>}

      <div className={styles.row}>
        <div className={styles.bindInfo}>
          <Avatar
            src={undefined}
            name={wenku8.username || '文'}
            size={44}
          />
          <div>
            <strong>
              {linked
                ? `文库8：${wenku8.username || wenku8.upstreamUserId}`
                : needsRelogin
                  ? '文库8 登录已失效'
                  : '还没有绑定文库8 账号'}
            </strong>
            <span>
              {linked
                ? `账号密码${wenku8.credentialsSaved ? '已加密保存' : '未保存'}；官方书架${
                    shelfCount === null ? '数量待刷新' : ` ${shelfCount} 本`
                  }；${wenku8.writeback ? '写回已开启' : '写回已关闭'}。`
                : '绑定后可以读取官方书架；登录需要文库8 的图形验证码，所以每次重新登录都要重新输入。'}
            </span>
          </div>
        </div>
        <div className={styles.rowActions}>
          {linked && (
            <Button
              variant="secondary"
              size="sm"
              icon={<UserRound size={13} />}
              disabled={Boolean(busy)}
              onClick={() => {
                setError('');
                setAccountOpen(true);
              }}
            >
              个人中心
            </Button>
          )}
          <Link
            to="/account/link-wenku8?redirect=/account"
            className={buttonClassName('secondary', 'sm')}
          >
            <Link2 size={13} />
            {linked ? '重新登录' : '登录文库8'}
          </Link>
          {linked && (
            <Button
              variant="ghost"
              size="sm"
              icon={<Unlink size={13} />}
              disabled={Boolean(busy)}
              onClick={() => void unlink()}
            >
              {confirmUnlink ? '再点一次解绑' : '解绑'}
            </Button>
          )}
        </div>
      </div>

      {linked && (
        <>
          <div className={styles.options}>
            <label className={styles.option}>
              <input
                type="checkbox"
                checked={wenku8.writeback}
                disabled={Boolean(busy)}
                onChange={() => void toggleWriteback()}
              />
              <span>
                <strong>加书架时同步官方书架</strong>
                <em>
                  默认关闭。开启后，加书架、删书架和章级书签会尝试同步到文库8；
                  失败不会回滚本站书架。
                </em>
              </span>
            </label>
          </div>

          <div className={styles.importRow}>
            <Button
              variant="secondary"
              size="sm"
              icon={
                busy === 'import' ? (
                  <Loader2 size={13} className={styles.spin} />
                ) : (
                  <Download size={13} />
                )
              }
              disabled={Boolean(busy)}
              onClick={() => void importShelf()}
            >
              {busy === 'import' ? '导入中…' : '导入官方书架'}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              icon={<RefreshCw size={13} />}
              disabled={Boolean(busy)}
              onClick={() => void refreshShelf()}
            >
              刷新官方书架
            </Button>
            <Button
              variant="ghost"
              size="sm"
              icon={<Cloud size={13} />}
              disabled={Boolean(busy)}
              onClick={() => setCloudOpen(true)}
            >
              管理官方云端
            </Button>
          </div>
        </>
      )}

      <p className={styles.hint}>
        文库8 没有官方阅读历史，所以不做官方历史同步/导入；本站阅读历史会自动同步到项目云端。
        服务账号：{wenku8.service.configured
          ? wenku8.service.status === 'linked'
            ? '已配置，公开首页和榜单可用'
            : '已配置但登录失效，需要管理员重新登录'
          : '未配置；首页、列表和排行榜暂不可用，书页和阅读不受影响'}。
      </p>

      {accountOpen && (
        <LightNovelAccountPanel
          open={accountOpen}
          onClose={() => setAccountOpen(false)}
          onOpenCloud={() => {
            setAccountOpen(false);
            setCloudOpen(true);
          }}
          onChanged={handleShelfCount}
        />
      )}
      {cloudOpen && (
        <LightNovelCloudPanel
          open={cloudOpen}
          onClose={() => setCloudOpen(false)}
          onChanged={handleShelfCount}
        />
      )}
    </section>
  );
}
