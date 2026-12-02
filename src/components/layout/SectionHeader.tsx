import type { ReactNode } from 'react';
import styles from './SectionHeader.module.css';

export function SectionHeader({
  index,
  title,
  eyebrow,
  action,
}: {
  index: string;
  title: string;
  eyebrow: string;
  action?: ReactNode;
}) {
  return (
    <header className={styles.header}>
      <span className={styles.index} aria-hidden="true">
        {index}
      </span>
      <div className={styles.text}>
        <span className={styles.eyebrow}>{eyebrow}</span>
        <h2 className={styles.title}>{title}</h2>
      </div>
      <span className={styles.rule} aria-hidden="true" />
      {action && <div className={styles.action}>{action}</div>}
    </header>
  );
}
