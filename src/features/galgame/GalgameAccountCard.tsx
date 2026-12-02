import { Gamepad2, ShieldAlert } from 'lucide-react';
import { useState } from 'react';
import { useSiteAuth } from '../../app/providers/site-auth-context';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { SiteApiError } from '../../lib/site/api';
import { updateGalgameSettings } from '../../lib/galgame/api';
import styles from '../manga/MangaAccountCard.module.css';

function errorText(reason: unknown): string {
  if (reason instanceof SiteApiError) return reason.message;
  return reason instanceof Error ? reason.message : '操作失败，请稍后再试';
}

export function GalgameAccountCard() {
  const { galgame, user, refresh } = useSiteAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [ageOpen, setAgeOpen] = useState(false);
  const [ageChecked, setAgeChecked] = useState(false);

  if (!user) return null;

  const enable = async () => {
    if (!ageChecked) {
      setError('请先勾选确认已满 18 岁');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await updateGalgameSettings({ enabled: true, ageConfirmed: true });
      await refresh();
      setAgeOpen(false);
      setAgeChecked(false);
      setNotice('Galgame 18+ 内容已开启；成人作品和原封面会直接显示');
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
      await updateGalgameSettings({ enabled: false });
      await refresh();
      setNotice('Galgame 18+ 内容已关闭，成人作品和资源会重新隐藏');
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className={styles.card}>
      <div className={styles.head}>
        <div>
          <h2>
            <Gamepad2 size={18} />
            Galgame 18+ 内容
          </h2>
          <p>
            频道默认显示，只展示 SFW 内容；开启后成人作品和原封面直接显示。
          </p>
        </div>
        <div className={styles.rowActions}>
          {galgame.enabled ? (
            <span className={`${styles.status} ${styles.statusOn}`}>
              已开启
            </span>
          ) : (
            <span className={styles.status}>未开启</span>
          )}
          {galgame.enabled ? (
            <Button
              variant="secondary"
              size="sm"
              disabled={busy}
              onClick={() => void disable()}
            >
              {busy ? '处理中…' : '关闭 18+'}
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
              开启 18+
            </Button>
          )}
        </div>
      </div>

      {notice && <p className={styles.notice}>{notice}</p>}
      {error && <p className={styles.error}>{error}</p>}

      <div className={styles.row}>
        <div className={styles.rowInfo}>
          <strong>
            {galgame.enabled ? '成人内容已显示' : '成人内容默认隐藏'}
          </strong>
          <span>
            {galgame.enabled
              ? 'Galgame 列表、作品详情、资源和下载会按 18+ 状态放行；关闭后立即恢复隐藏。'
              : '游客始终只看 SFW 内容；登录并确认年龄后才能开启。'}
          </span>
        </div>
      </div>

      <Modal
        open={ageOpen}
        onClose={() => setAgeOpen(false)}
        title="确认年龄"
        eyebrow="GALGAME / 18+"
        size="sm"
      >
        <div className={styles.ageBody}>
          <p>
            Galgame 频道包含成人向作品。请确认你已满 18
            岁，并了解所在地的相关法律；开启后封面和作品信息会直接显示。
          </p>
          <label className={styles.ageCheck}>
            <input
              type="checkbox"
              checked={ageChecked}
              onChange={(event) => setAgeChecked(event.target.checked)}
            />
            我已满 18 岁
          </label>
          <div className={styles.rowActions}>
            <Button
              variant="secondary"
              onClick={() => setAgeOpen(false)}
            >
              取消
            </Button>
            <Button
              variant="primary"
              disabled={busy}
              onClick={() => void enable()}
            >
              {busy ? '处理中…' : '确认开启'}
            </Button>
          </div>
        </div>
      </Modal>
    </section>
  );
}
