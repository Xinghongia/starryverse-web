import clsx from 'clsx';
import type { CSSProperties } from 'react';
import type { LucideIcon } from 'lucide-react';
import { Sparkle } from '../brand/Sparkle';
import styles from './MediaTypeSwitcher.module.css';

export interface MediaTypeOption {
  id: string;
  label: string;
  sublabel?: string;
  icon: LucideIcon;
  count?: number;
}

const TILTS = [-1.4, 0.9, -0.7, 1.2];

export function MediaTypeSwitcher({
  items,
  value,
  onChange,
  ariaLabel = '内容类型',
  size = 'lg',
  className,
}: {
  items: MediaTypeOption[];
  value: string;
  onChange: (id: string) => void;
  ariaLabel?: string;
  size?: 'md' | 'lg';
  className?: string;
}) {
  return (
    <div className={clsx(styles.wrap, size === 'md' && styles.md, className)}>
      <div className={styles.head}>
        <span className={styles.eyebrow}>CHANNEL / 频道</span>
        <span className={styles.hint}>
          <Sparkle size={10} />
          换个频道逛逛
        </span>
      </div>
      <div className={styles.track} role="tablist" aria-label={ariaLabel}>
        {items.map((item, index) => {
          const active = item.id === value;
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              className={clsx(styles.ticket, active && styles.active)}
              style={
                {
                  '--tilt': `${TILTS[index % TILTS.length]}deg`,
                } as CSSProperties
              }
              onClick={() => onChange(item.id)}
            >
              <span className={styles.icon}>
                <Icon size={18} aria-hidden="true" />
              </span>
              <span className={styles.text}>
                <span className={styles.label}>
                  {item.label}
                  {typeof item.count === 'number' && (
                    <span className={styles.count}>{item.count}</span>
                  )}
                </span>
                {item.sublabel && (
                  <span className={styles.sublabel}>{item.sublabel}</span>
                )}
              </span>
              {active && <Sparkle size={13} className={styles.star} />}
            </button>
          );
        })}
      </div>
    </div>
  );
}
