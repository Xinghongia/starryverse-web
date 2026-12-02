import { Check, Images, ShieldAlert } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useSiteAuth } from '../../app/providers/site-auth-context';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { buttonClassName } from '../../components/ui/buttonStyles';
import { SiteApiError } from '../../lib/site/api';
import { updateGallerySettings } from './api';
import styles from '../manga/MangaAccountCard.module.css';

function errorText(reason: unknown): string {
  if (reason instanceof SiteApiError) return reason.message;
  return reason instanceof Error ? reason.message : '操作失败，请稍后再试';
}

export function GalleryAccountCard() {
  const { gallery, user, refresh } = useSiteAuth();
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
      await updateGallerySettings({ enabled: true, ageConfirmed: true });
      await refresh();
      setAgeOpen(false);
      setAgeChecked(false);
      setNotice('美图频道已开启；首页、分类、搜索、收藏和历史会出现「美图」');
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
      await updateGallerySettings({ enabled: false });
      await refresh();
      setNotice('美图频道已关闭，相关频道入口已隐藏');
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
            <Images size={18} />
            美图频道
          </h2>
          <p>
            cosplay 写真和视频，来源为公开站点；不需要额外绑定或登录上游账号。
          </p>
        </div>
        <div className={styles.rowActions}>
          {gallery.enabled ? (
            <span className={`${styles.status} ${styles.statusOn}`}>已开启</span>
          ) : (
            <span className={styles.status}>未开启</span>
          )}
          {gallery.enabled ? (
            <Button
              variant="secondary"
              size="sm"
              disabled={busy}
              onClick={() => void disable()}
            >
              {busy ? '处理中…' : '关闭美图频道'}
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
              开启美图频道
            </Button>
          )}
        </div>
      </div>

      {notice && <p className={styles.notice}>{notice}</p>}
      {error && <p className={styles.error}>{error}</p>}

      <div className={styles.row}>
        <div className={styles.rowInfo}>
          <strong>
            {gallery.enabled ? '频道已开启' : '频道默认隐藏'}
          </strong>
          <span>
            {gallery.enabled
              ? '首页、分类、搜索、收藏和历史会显示「美图」；关闭后立即隐藏，已保存的本机收藏和历史不会被删除。'
              : '确认年龄后即可开启；不需要登录 cosplaytele，也不需要绑定 JM。'}
          </span>
        </div>
        {gallery.enabled && (
          <div className={styles.rowActions}>
            <Link
              to="/browse?type=gallery"
              className={buttonClassName('secondary', 'sm')}
            >
              去美图分类
            </Link>
          </div>
        )}
      </div>

      <p className={styles.hint}>
        美图内容来自第三方站点，可能会改版或失效；图片和视频经本站服务器代理加载。
      </p>

      <Modal
        open={ageOpen}
        onClose={() => setAgeOpen(false)}
        title="确认已满 18 岁"
        eyebrow="NSFW / 美图频道"
        size="sm"
      >
        <div className={styles.ageBody}>
          <p>
            美图频道包含成人向 cosplay 写真和视频。开启后，首页、分类、搜索、
            收藏和历史会出现「美图」频道；关闭后会立即隐藏。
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
            <span>我已满 18 岁，自愿开启美图频道</span>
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
    </section>
  );
}
