import { useContext } from 'react';
import { AppearanceContext } from '../app/providers/appearance-context';

export function useAppearance() {
  const context = useContext(AppearanceContext);
  if (!context) throw new Error('useAppearance 必须在 AppearanceProvider 内使用');
  return context;
}
