import { Moon, Sun } from 'lucide-react';
import { IconButton } from '../ui/IconButton';
import { useTheme } from '../../hooks/useTheme';
import styles from './ThemeToggle.module.css';

export function ThemeToggle() {
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === 'dark';

  return (
    <IconButton
      label={isDark ? '切换到浅色模式' : '切换到深色模式'}
      onClick={toggleTheme}
    >
      <span key={theme} className={styles.icon}>
        {isDark ? <Sun size={17} /> : <Moon size={17} />}
      </span>
    </IconButton>
  );
}
