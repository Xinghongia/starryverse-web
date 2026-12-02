import clsx from 'clsx';
import type { ReactNode } from 'react';
import styles from './Badge.module.css';

type BadgeTone = 'default' | 'accent' | 'sakura' | 'ink' | 'gold';

export function Badge({
  children,
  tone = 'default',
  className,
}: {
  children: ReactNode;
  tone?: BadgeTone;
  className?: string;
}) {
  return <span className={clsx(styles.badge, styles[tone], className)}>{children}</span>;
}
