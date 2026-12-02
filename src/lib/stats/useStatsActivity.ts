import { useEffect, useId, useRef } from 'react';
import { setActivity, type StatsActivityMode } from './tracker';
import type { StatsTarget } from './types';

/**
 * 给页面挂一个计时活动。
 * - media：播放中计时（听书后台播放也计）。
 * - reading：页面可见且最近 5 分钟有交互才计时。
 */
export function useStatsActivity({
  target,
  active = true,
  mode,
}: {
  target: StatsTarget | null;
  active?: boolean;
  mode: StatsActivityMode;
}): void {
  const id = useId();
  const targetRef = useRef(target);
  const key = target ? `${target.module}:${target.workId}` : '';
  const title = target?.title ?? '';
  const cover = target?.cover ?? '';

  // target 每次渲染都是新对象；先同步到 ref，注册 effect 只按关键字段触发。
  useEffect(() => {
    targetRef.current = target;
  }, [target]);

  useEffect(() => {
    setActivity(id, targetRef.current, mode, active);
    return () => setActivity(id, null, mode, false);
  }, [id, key, mode, active, title, cover]);
}
