import type { ReactNode } from 'react';
import { Mascot } from '../brand/Mascot';
import styles from './EmptyState.module.css';

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className={styles.empty}>
      <Mascot size={104} className={styles.mascot} />
      <span className={styles.kicker}>NO SIGNAL</span>
      <h2 className={styles.title}>{title}</h2>
      {description && <p className={styles.description}>{description}</p>}
      {action && <div className={styles.action}>{action}</div>}
    </div>
  );
}
