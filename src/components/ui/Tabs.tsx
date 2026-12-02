import clsx from 'clsx';
import { motion, useIsPresent } from 'motion/react';
import styles from './Tabs.module.css';

export interface TabItem {
  id: string;
  label: string;
  count?: number;
}

export function Tabs({
  items,
  activeId,
  onChange,
  groupId,
  className,
}: {
  items: TabItem[];
  activeId: string;
  onChange: (id: string) => void;
  groupId: string;
  className?: string;
}) {
  // 退场中的页面不要再挂载 layoutId 指示条。布局动画会注册到退场上下文，
  // 中途挂载时可能永远不回调完成，把 AnimatePresence 卡住，新页面就不挂载。
  const isPresent = useIsPresent();

  return (
    <div role="tablist" className={clsx(styles.tabs, className)}>
      {items.map((item) => {
        const active = item.id === activeId;
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={active}
            className={clsx(styles.tab, active && styles.active)}
            onClick={() => onChange(item.id)}
          >
            <span>{item.label}</span>
            {typeof item.count === 'number' && (
              <span className={styles.count}>{item.count}</span>
            )}
            {active && isPresent && (
              <motion.span
                layoutId={`${groupId}-indicator`}
                className={styles.indicator}
                transition={{ type: 'spring', stiffness: 380, damping: 32 }}
              />
            )}
          </button>
        );
      })}
    </div>
  );
}
