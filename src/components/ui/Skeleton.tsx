import clsx from 'clsx';
import type { HTMLAttributes } from 'react';
import styles from './Skeleton.module.css';

export function Skeleton({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div aria-hidden="true" className={clsx(styles.skeleton, className)} {...rest} />;
}
