import clsx from 'clsx';
import { useState } from 'react';
import styles from './Avatar.module.css';

export function Avatar({
  src,
  name,
  size = 36,
  className,
}: {
  src?: string;
  name?: string;
  size?: number;
  className?: string;
}) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const initial = (name?.trim()[0] ?? 'U').toUpperCase();
  const showImage = Boolean(src) && failedSrc !== src;

  return (
    <span
      className={clsx(styles.avatar, className)}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.42) }}
      aria-label={name ? `${name} 的头像` : '用户头像'}
    >
      {/* 首字母垫在图片下面：图片透明、加载慢或失败时都不会显示成空白。 */}
      <span className={styles.initial} aria-hidden="true">
        {initial}
      </span>
      {showImage && (
        <img
          src={src}
          alt=""
          referrerPolicy="no-referrer"
          onError={() => setFailedSrc(src ?? null)}
        />
      )}
    </span>
  );
}
