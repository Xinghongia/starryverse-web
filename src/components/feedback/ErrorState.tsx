import { RotateCcw } from 'lucide-react';
import { Mascot } from '../brand/Mascot';
import { Button } from '../ui/Button';
import styles from './ErrorState.module.css';

export function ErrorState({
  title = '放映机卡住了',
  message,
  onRetry,
}: {
  title?: string;
  message?: string;
  onRetry?: () => void;
}) {
  return (
    <div className={styles.error}>
      <Mascot size={104} className={styles.mascot} />
      <span className={styles.kicker}>SIGNAL LOST</span>
      <h2 className={styles.title}>{title}</h2>
      <p className={styles.message}>{message ?? '接口暂时没有响应，稍后再试一次。'}</p>
      {onRetry && (
        <Button
          variant="primary"
          size="md"
          icon={<RotateCcw size={15} />}
          onClick={onRetry}
        >
          重新加载
        </Button>
      )}
    </div>
  );
}
