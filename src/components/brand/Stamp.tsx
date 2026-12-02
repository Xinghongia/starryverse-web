import clsx from 'clsx';
import type { CSSProperties, ReactNode } from 'react';
import styles from './Stamp.module.css';

type StampTone = 'accent' | 'sakura' | 'ink';

export function Stamp({
  children,
  tone = 'accent',
  rotate = -3,
  className,
}: {
  children: ReactNode;
  tone?: StampTone;
  rotate?: number;
  className?: string;
}) {
  return (
    <span
      className={clsx(styles.stamp, styles[tone], className)}
      style={{ '--rotate': `${rotate}deg` } as CSSProperties}
    >
      {children}
    </span>
  );
}
