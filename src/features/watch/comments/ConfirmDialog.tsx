import { Button } from '../../../components/ui/Button';
import { Modal } from '../../../components/ui/Modal';
import styles from './comments.module.css';

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = '删除',
  loading = false,
  error,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  loading?: boolean;
  error?: string | null;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <Modal
      open={open}
      onClose={onCancel}
      title={title}
      eyebrow="CONFIRM"
      size="sm"
      closeOnBackdrop={!loading}
    >
      <p className={styles.confirmText}>{message}</p>
      {error && <p className={styles.errorText}>{error}</p>}
      <div className={styles.dialogActions}>
        <Button variant="secondary" size="md" onClick={onCancel} disabled={loading}>
          取消
        </Button>
        <Button variant="primary" size="md" onClick={onConfirm} disabled={loading}>
          {loading ? '处理中…' : confirmLabel}
        </Button>
      </div>
    </Modal>
  );
}
