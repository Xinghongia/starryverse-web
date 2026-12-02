import { useCallback, useEffect, useRef } from 'react';

interface ScrollGuard {
  element: HTMLElement;
  previousMinHeight: string;
  oldHeight: number;
}

/**
 * 首页/分类/搜索切换内容类型时，旧内容被卸载、新内容还没撑开，
 * 浏览器会把 scrollY 夹到 0。切换前给 main 加一个临时最小高度，
 * 等新内容长回来再撤掉，这样滚动位置不会先掉到顶部。
 */
export function useKeepScrollOnSwitch(key: string): () => void {
  const target = useRef<number | null>(null);
  const guard = useRef<ScrollGuard | null>(null);
  const previous = useRef(key);

  const remember = useCallback(() => {
    const y = window.scrollY;
    target.current = y;
    if (y <= 0) return;
    const element = document.querySelector<HTMLElement>('#main');
    if (!element) return;
    guard.current = {
      element,
      previousMinHeight: element.style.minHeight,
      oldHeight: element.getBoundingClientRect().height,
    };
    element.style.minHeight = `${Math.max(
      document.documentElement.scrollHeight,
      window.innerHeight,
    )}px`;
  }, []);

  useEffect(() => {
    if (previous.current === key) return;
    previous.current = key;
    const goal = target.current;
    target.current = null;
    const info = guard.current;
    guard.current = null;
    if (goal == null) return;

    let released = false;
    let stopped = false;
    let raf = 0;
    let timer = 0;
    let observer: ResizeObserver | null = null;

    function release() {
      if (released) return;
      released = true;
      if (timer) window.clearTimeout(timer);
      observer?.disconnect();
      if (info) info.element.style.minHeight = info.previousMinHeight;
    }

    function cleanup() {
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener('wheel', cancel);
      window.removeEventListener('touchstart', cancel);
      window.removeEventListener('keydown', cancel);
      release();
    }

    function cancel() {
      stopped = true;
      cleanup();
    }

    if (goal > 0) {
      // main 的临时高度保证这里不会被浏览器夹到 0。
      window.scrollTo({ top: goal, behavior: 'instant' });
      const child = info?.element.firstElementChild;
      if (info && child) {
        observer = new ResizeObserver(() => {
          if (
            child.getBoundingClientRect().height >=
            info.oldHeight - 40
          ) {
            cleanup();
          }
        });
        observer.observe(child);
      }
      timer = window.setTimeout(cleanup, 2500);
      raf = requestAnimationFrame(() => {
        if (!stopped) {
          window.scrollTo({ top: goal, behavior: 'instant' });
        }
      });
      window.addEventListener('wheel', cancel, { passive: true });
      window.addEventListener('touchstart', cancel, { passive: true });
      window.addEventListener('keydown', cancel);
    }

    return cleanup;
  }, [key]);

  return remember;
}
