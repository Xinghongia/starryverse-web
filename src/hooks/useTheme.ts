import { useContext } from 'react';
import { ThemeContext } from '../app/providers/theme-context';

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) throw new Error('useTheme 必须在 ThemeProvider 内使用');
  return context;
}
