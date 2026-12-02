import clsx from 'clsx';
import { NavLink } from 'react-router-dom';
import type { NavItem } from './nav-items';
import styles from './MobileTabBar.module.css';

/** 前台和后台共用的底部导航，动画和选中样式保持一致。 */
export function BottomTabBar({
  items,
  ariaLabel,
  columns,
  className,
}: {
  items: NavItem[];
  ariaLabel: string;
  columns?: number;
  className?: string;
}) {
  return (
    <nav
      className={clsx(styles.bar, className)}
      aria-label={ariaLabel}
      style={{
        gridTemplateColumns: `repeat(${columns ?? items.length}, minmax(0, 1fr))`,
      }}
    >
      {items.map((item) => {
        const Icon = item.icon;
        return (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            className={({ isActive }) =>
              clsx(styles.item, isActive && styles.active)
            }
          >
            <Icon size={19} strokeWidth={2.2} />
            <span className={styles.label}>{item.label}</span>
          </NavLink>
        );
      })}
    </nav>
  );
}
