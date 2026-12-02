import {
  Check,
  Cloud,
  Download,
  Image as ImageIcon,
  Link2,
  Loader2,
  Lock,
  ShieldAlert,
  Unlink,
  UserRound,
} from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useCloudSync } from '../../app/providers/cloud-sync-context';
import { useSiteAuth } from '../../app/providers/site-auth-context';
import { Avatar } from '../../components/ui/Avatar';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { SiteApiError } from '../../lib/site/api';
import {
  importJmFavorites,
  importJmHistory,
  unbindJmAccount,
  updateJmSettings,
} from './api';
import { JmAccountPanel } from './JmAccountPanel';
import { JmCloudPanel } from './JmCloudPanel';
import styles from './MangaAccountCard.module.css';

function errorText(reason: unknown): string {
  if (reason instanceof SiteApiError) return reason.message;
  return reason instanceof Error ? reason.message : '操作失败，请稍后再试';
}

export function MangaAccountCard() {
  const { manga, user, refresh } = useSiteAuth();
  const cloud = useCloudSync();
  const navigate = useNavigate();
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [ageOpen, setAgeOpen] = useState(false);
  const [ageChecked, setAgeChecked] = useState(false);
  const [importBusy, setImportBusy] = useState('');
  const [cloudOpen, setCloudOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);

  if (!user) return null;

  const setSettings = async (input: {
    enabled?: boolean;
    ageConfirmed?: boolean;
    writeback?: boolean;
    historySync?: boolean;
  }) => {
    setBusy(true);
    setError('');
    try {
      await updateJmSettings(input);
      await refresh();
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  };

  const enable = async () => {
    if (!ageChecked) {
      setError('请先勾选确认已满 18 岁');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await updateJmSettings({ enabled: true, ageConfirmed: true });
      await refresh();
      setAgeOpen(false);
      setAgeChecked(false);
      setNotice('漫画频道已开启；首页、分类、搜索、收藏和历史会出现「漫画」');
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  };

  const disable = async () => {
    setBusy(true);
    setError('');
    try {
      await updateJmSettings({ enabled: false });
      await refresh();
      setNotice('漫画频道已关闭，相关频道入口已隐藏');
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  };

  const unbind = async () => {
    setBusy(true);
    setError('');
    try {
      await unbindJmAccount();
      await refresh();
      setNotice('已解除 JM 绑定；本站收藏和历史不受影响');
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  };

  const importFavorites = async () => {
    setImportBusy('favorites');
    setError('');
    try {
      const result = await importJmFavorites();
      await cloud.syncNow();
      await refresh();
      setNotice(
        `JM 收藏导入完成：新增 ${result.imported} 部，跳过 ${result.skipped} 部`,
      );
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setImportBusy('');
    }
  };

  const importHistory = async () => {
    setImportBusy('history');
    setError('');
    try {
      const result = await importJmHistory();
      await cloud.syncNow();
      await refresh();
      setNotice(
        `JM 历史导入完成：新增 ${result.imported} 部，跳过 ${result.skipped} 部`,
      );
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setImportBusy('');
    }
  };

  const toggleHistorySync = async (checked: boolean) => {
    setBusy(true);
    setError('');
    try {
      await updateJmSettings({ historySync: checked });
      if (checked) {
        const result = await importJmHistory();
        await cloud.syncNow();
        setNotice(
          `已开启 JM 云端历史同步：导入 ${result.imported} 部，跳过 ${result.skipped} 部`,
        );
      } else {
        setNotice('已关闭 JM 云端历史同步；本站历史不受影响');
      }
      await refresh();
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  };

  const linked = manga.jm.status === 'linked';
  const needsRelogin = manga.jm.status === 'needs_relogin';

  return (
    <section className={styles.card}>
      <header className={styles.head}>
        <div>
          <h2>
            <ImageIcon size={18} />
            漫画（JM）
          </h2>
          <p>18+ 漫画源，默认关闭；开启后才会出现在各频道。</p>
        </div>
        <span className={`${styles.status} ${manga.enabled ? styles.statusOn : ''}`}>
          {manga.enabled ? '已开启' : '未开启'}
        </span>
      </header>

      {notice && <p className={styles.notice}>{notice}</p>}
      {error && <p className={styles.error}>{error}</p>}

      <div className={styles.row}>
        <div className={styles.rowInfo}>
          <strong>NSFW 漫画频道</strong>
          <span>
            需要登录并确认已满 18 岁；关闭后首页、分类、搜索、收藏、历史都不再显示漫画。
          </span>
        </div>
        <div className={styles.rowActions}>
          {manga.enabled ? (
            <Button
              variant="secondary"
              size="sm"
              disabled={busy}
              onClick={() => void disable()}
            >
              {busy ? '处理中…' : '关闭漫画频道'}
            </Button>
          ) : (
            <Button
              variant="primary"
              size="sm"
              icon={<ShieldAlert size={14} />}
              disabled={busy}
              onClick={() => {
                setError('');
                setAgeOpen(true);
              }}
            >
              开启漫画频道
            </Button>
          )}
        </div>
      </div>

      <div className={styles.row}>
        <div className={styles.bindInfo}>
          <Avatar
            src={manga.jm.avatar}
            name={manga.jm.username || 'JM'}
            size={44}
          />
          <div>
            <strong>
              {linked
                ? `JM：${manga.jm.username || manga.jm.upstreamUserId}`
                : needsRelogin
                  ? 'JM 会话已失效'
                  : '还没有绑定 JM 账号'}
            </strong>
            <span>
              {linked
                ? manga.jm.profile
                  ? `${manga.jm.profile.levelName || 'JM 会员'} Lv.${manga.jm.profile.level} · ${manga.jm.profile.coin} 金币 · ${
                      manga.jm.credentialsSaved
                        ? '账号密码已加密保存。'
                        : '未保存账号密码，可在登录页勾选保存。'
                    }`
                  : manga.jm.credentialsSaved
                    ? '账号密码已加密保存。'
                    : '未保存账号密码，可在登录页勾选保存。'
                : '登录后才能导入/删除 JM 官方收藏和历史；浏览漫画不强制绑定。'}
            </span>
          </div>
        </div>
        <div className={styles.rowActions}>
          {linked && (
            <Button
              variant="secondary"
              size="sm"
              icon={<UserRound size={13} />}
              onClick={() => {
                setNotice('');
                setError('');
                setAccountOpen(true);
              }}
            >
              个人中心
            </Button>
          )}
          <Button
            variant="secondary"
            size="sm"
            icon={<Link2 size={13} />}
            disabled={busy}
            onClick={() => {
              setError('');
              navigate('/account/link-jm?redirect=/account');
            }}
          >
            {linked ? '重新登录' : '登录 JM 账号'}
          </Button>
          {linked && (
            <Button
              variant="ghost"
              size="sm"
              icon={<Unlink size={13} />}
              disabled={busy}
              onClick={() => void unbind()}
            >
              解绑
            </Button>
          )}
        </div>
      </div>

      <div className={styles.options}>
        <label className={styles.option}>
          <input
            type="checkbox"
            checked={manga.writeback}
            disabled={busy || !manga.enabled || !linked}
            onChange={(event) =>
              void setSettings({ writeback: event.target.checked })
            }
          />
          <span>
            <strong>收藏时同时写入 JM 云端</strong>
            <em>默认关闭。关闭时收藏只进本站账号云端，JM 官方收藏不会被改动。</em>
          </span>
        </label>
        <label className={styles.option}>
          <input
            type="checkbox"
            checked={manga.historySync}
            disabled={busy || !manga.enabled || !linked}
            onChange={(event) => void toggleHistorySync(event.target.checked)}
          />
          <span>
            <strong>同步 JM 云端历史</strong>
            <em>默认关闭。开启后只读导入合并，不会把本站进度写回 JM。</em>
          </span>
        </label>
      </div>

      <div className={styles.importRow}>
        <Button
          variant="secondary"
          size="sm"
          icon={
            importBusy === 'favorites' ? (
              <Loader2 size={13} className={styles.spin} />
            ) : (
              <Download size={13} />
            )
          }
          disabled={!linked || Boolean(importBusy) || busy}
          onClick={() => void importFavorites()}
        >
          {importBusy === 'favorites' ? '导入中…' : '导入 JM 收藏'}
        </Button>
        <Button
          variant="secondary"
          size="sm"
          icon={
            importBusy === 'history' ? (
              <Loader2 size={13} className={styles.spin} />
            ) : (
              <Download size={13} />
            )
          }
          disabled={!linked || Boolean(importBusy) || busy}
          onClick={() => void importHistory()}
        >
          {importBusy === 'history' ? '导入中…' : '导入 JM 历史'}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          icon={<Cloud size={13} />}
          disabled={!linked}
          onClick={() => setCloudOpen(true)}
        >
          管理 JM 官方云端
        </Button>
      </div>

      <p className={styles.hint}>
        <Lock size={12} />
        JM 官方云端默认只读；只有在这里手动导入、删除或打开写回开关时才会改动。
      </p>

      <Modal
        open={ageOpen}
        onClose={() => setAgeOpen(false)}
        title="确认已满 18 岁"
        eyebrow="NSFW / 漫画频道"
        size="sm"
      >
        <div className={styles.ageBody}>
          <p>
            漫画源包含成人内容。开启后，首页、分类、搜索、收藏和历史会出现「漫画」频道；
            关闭后会立即隐藏。
          </p>
          <p className={styles.ageWarning}>
            请确认你已年满 18 岁，并遵守所在地法律法规。
          </p>
          <label className={styles.ageCheck}>
            <input
              type="checkbox"
              checked={ageChecked}
              onChange={(event) => setAgeChecked(event.target.checked)}
            />
            <span>我已满 18 岁，自愿开启漫画频道</span>
          </label>
          <div className={styles.modalActions}>
            <Button variant="ghost" onClick={() => setAgeOpen(false)}>
              取消
            </Button>
            <Button
              variant="primary"
              icon={<Check size={14} />}
              disabled={busy || !ageChecked}
              onClick={() => void enable()}
            >
              {busy ? '开启中…' : '确认开启'}
            </Button>
          </div>
        </div>
      </Modal>

      <JmCloudPanel open={cloudOpen} onClose={() => setCloudOpen(false)} />
      <JmAccountPanel open={accountOpen} onClose={() => setAccountOpen(false)} />
    </section>
  );
}
