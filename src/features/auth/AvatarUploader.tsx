import { ImagePlus, RefreshCw, Trash2 } from 'lucide-react';
import { useRef, useState, type ChangeEvent } from 'react';
import { useSiteAuth } from '../../app/providers/site-auth-context';
import { Avatar } from '../../components/ui/Avatar';
import { Button } from '../../components/ui/Button';
import { prepareAvatar } from '../../lib/image/avatar';
import { siteFetch } from '../../lib/site/api';
import type { SiteUser } from '../../lib/site/types';
import styles from './AvatarUploader.module.css';

export function AvatarUploader({
  user,
  enabled,
  fallbackSrc = '',
  onNotice,
}: {
  user: SiteUser;
  enabled: boolean;
  fallbackSrc?: string;
  onNotice: (message: string) => void;
}) {
  const { refresh } = useSiteAuth();
  const inputRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const choose = () => {
    if (!enabled || busy) return;
    inputRef.current?.click();
  };

  const handleFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setError('');
    try {
      const prepared = await prepareAvatar(file);
      setPreview(prepared.dataUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : '图片处理失败');
    }
  };

  const save = async () => {
    if (!preview || busy) return;
    setBusy(true);
    setError('');
    try {
      await siteFetch<{ user: SiteUser }>('/me/avatar', {
        method: 'POST',
        body: { image: preview },
      });
      await refresh();
      setPreview('');
      onNotice('头像已更新');
    } catch (err) {
      setError(err instanceof Error ? err.message : '头像上传失败');
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (busy || (!user.avatarUrl && !preview)) return;
    setBusy(true);
    setError('');
    try {
      await siteFetch<{ user: SiteUser }>('/me/avatar', {
        method: 'DELETE',
      });
      await refresh();
      setPreview('');
      onNotice('头像已移除');
    } catch (err) {
      setError(err instanceof Error ? err.message : '移除头像失败');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={styles.wrap}>
      <input
        ref={inputRef}
        className={styles.fileInput}
        type="file"
        accept="image/*"
        onChange={(event) => void handleFile(event)}
      />
      <button
        type="button"
        className={styles.avatarButton}
        onClick={choose}
        disabled={!enabled || busy}
        aria-label={enabled ? '选择新头像' : '头像上传未配置'}
      >
        <Avatar
          src={preview || user.avatarUrl || fallbackSrc}
          name={user.nickname || user.username}
          size={76}
        />
        {enabled && (
          <span className={styles.overlay} aria-hidden="true">
            <ImagePlus size={16} />
            换头像
          </span>
        )}
      </button>
      <div className={styles.actions}>
        <div className={styles.buttons}>
          <Button
            variant="secondary"
            size="sm"
            icon={<ImagePlus size={13} />}
            disabled={!enabled || busy}
            onClick={choose}
          >
            选择图片
          </Button>
          {preview && (
            <Button
              variant="primary"
              size="sm"
              icon={<RefreshCw size={13} />}
              disabled={busy}
              onClick={() => void save()}
            >
              {busy ? '保存中…' : '保存头像'}
            </Button>
          )}
          {(user.avatarUrl || preview) && (
            <Button
              variant="ghost"
              size="sm"
              icon={<Trash2 size={13} />}
              disabled={busy}
              onClick={() => void remove()}
            >
              移除
            </Button>
          )}
        </div>
        <p className={styles.hint}>
          {enabled
            ? '会裁成正方形并压缩；支持 JPG、PNG、WebP。'
            : '管理员还没有配置头像上传，暂时不能换头像。'}
        </p>
        {error && <p className={styles.error}>{error}</p>}
      </div>
    </div>
  );
}
