import clsx from 'clsx';
import { Moon, Sun, X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { NavLink } from 'react-router-dom';
import { useTheme } from '../../hooks/useTheme';
import { Logo } from '../brand/Logo';
import { mobileNav } from './nav-items';
import styles from './MobileNavDrawer.module.css';

export function MobileNavDrawer({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { theme, toggleTheme } = useTheme();
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    const onResize = () => {
      if (window.innerWidth > 900) onClose();
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, [open]);

  if (!open) return null;

  return createPortal(
    <div className={styles.root}>
      <button
        type="button"
        className={styles.overlay}
        aria-label="关闭导航"
        onClick={onClose}
      />
      <aside
        className={styles.panel}
        role="dialog"
        aria-modal="true"
        aria-label="移动端导航"
      >
        <header className={styles.head}>
          <div className={styles.brand} onClick={onClose}>
            <Logo />
          </div>
          <button
            ref={closeRef}
            type="button"
            className={styles.close}
            onClick={onClose}
            aria-label="关闭导航"
          >
            <X size={18} />
          </button>
        </header>

        <nav className={styles.nav} aria-label="移动端导航">
          {mobileNav.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={onClose}
                className={({ isActive }) =>
                  clsx(styles.link, isActive && styles.active)
                }
              >
                <span className={styles.icon}>
                  <Icon size={18} strokeWidth={2.2} aria-hidden="true" />
                </span>
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <footer className={styles.foot}>
          <button
            type="button"
            className={styles.themeButton}
            onClick={toggleTheme}
          >
            {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
            {theme === 'dark' ? '切换到浅色模式' : '切换到深色模式'}
          </button>
          <p>想换回底部栏？打开「外观设置 → 界面 → 移动端导航」。</p>
        </footer>
      </aside>
    </div>,
    document.body,
  );
}
