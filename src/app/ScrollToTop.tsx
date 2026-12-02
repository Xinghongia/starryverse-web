import { useEffect, useLayoutEffect, useRef } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';

/** 每个历史记录项离开时的滚动位置，用于返回时恢复。 */
const positions = new Map<string, number>();

export function ScrollToTop() {
  const { pathname, key } = useLocation();
  const navigationType = useNavigationType();
  const lastPathname = useRef('');
  const restoring = useRef(false);

  useLayoutEffect(() => {
    if ('scrollRestoration' in history) {
      history.scrollRestoration = 'manual';
    }
  }, []);

  useEffect(() => {
    const save = () => {
      if (!restoring.current) positions.set(key, window.scrollY);
    };
    save();
    window.addEventListener('scroll', save, { passive: true });
    return () => {
      window.removeEventListener('scroll', save);
    };
  }, [key]);

  useLayoutEffect(() => {
    if (lastPathname.current === pathname) return;
    lastPathname.current = pathname;

    const target =
      navigationType === 'POP' ? (positions.get(key) ?? 0) : 0;

    // 切页时先暂停保存滚动位置，避免这次回顶/恢复触发的 scroll
    // 把上一页真正的位置覆盖成 0。
    restoring.current = true;
    let cancelled = false;
    let timer = 0;

    if (target <= 0) {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
      timer = window.setTimeout(() => {
        restoring.current = false;
      }, 120);
      return () => {
        window.clearTimeout(timer);
        restoring.current = false;
      };
    }

    // 返回列表时页面数据可能还没回来，高度不够就先停在能到的位置，
    // 等内容长高后继续恢复到原来的滚动位置。
    const startedAt = performance.now();
    const cancel = () => {
      cancelled = true;
      restoring.current = false;
    };
    const attempt = () => {
      if (cancelled) return;
      const maxTop = Math.max(
        0,
        document.documentElement.scrollHeight - window.innerHeight,
      );
      const top = Math.min(target, maxTop);
      window.scrollTo({ top, left: 0, behavior: 'instant' });
      if (top >= target || performance.now() - startedAt > 5000) {
        restoring.current = false;
        return;
      }
      timer = window.setTimeout(attempt, 50);
    };
    attempt();
    window.addEventListener('wheel', cancel, { once: true, passive: true });
    window.addEventListener('touchstart', cancel, {
      once: true,
      passive: true,
    });

    return () => {
      cancelled = true;
      restoring.current = false;
      window.clearTimeout(timer);
      window.removeEventListener('wheel', cancel);
      window.removeEventListener('touchstart', cancel);
    };
  }, [key, navigationType, pathname]);

  return null;
}
