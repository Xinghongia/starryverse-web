import { useSyncExternalStore } from 'react';

function subscribeResize(callback: () => void): () => void {
  window.addEventListener('resize', callback);
  return () => window.removeEventListener('resize', callback);
}

/** 与 CSS 断点保持一致：>1100 五列，>860 四列，>560 三列，其余两列。 */
function currentColumns(): number {
  if (typeof window === 'undefined') return 5;
  const width = window.innerWidth;
  if (width > 1100) return 5;
  if (width > 860) return 4;
  if (width > 560) return 3;
  return 2;
}

function serverColumns(): number {
  return 5;
}

export function useGridColumns(): number {
  return useSyncExternalStore(
    subscribeResize,
    currentColumns,
    serverColumns,
  );
}
