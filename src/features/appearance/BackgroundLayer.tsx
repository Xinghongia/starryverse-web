import clsx from 'clsx';
import { useEffect, useState } from 'react';
import { useAppearance } from '../../hooks/useAppearance';
import styles from './BackgroundLayer.module.css';

interface LayerState {
  previous: string | null;
  current: string | null;
}

export function BackgroundLayer() {
  const { settings, current } = useAppearance();
  const [layers, setLayers] = useState<LayerState>({
    previous: null,
    current: null,
  });

  useEffect(() => {
    if (!current) {
      // oxlint-disable-next-line react/set-state-in-effect
      setLayers({ previous: null, current: null });
      return;
    }
    // 背景切换要和 CSS 交叉淡入配合，属于外部视觉状态同步。
    // oxlint-disable-next-line react/set-state-in-effect
    setLayers((previous) =>
      previous.current === current.url
        ? previous
        : { previous: previous.current, current: current.url },
    );
    const timer = window.setTimeout(() => {
      setLayers((previous) =>
        previous.current === current.url
          ? { previous: null, current: previous.current }
          : previous,
      );
    }, 900);
    return () => window.clearTimeout(timer);
  }, [current]);

  if (!settings.background.enabled || !layers.current) return null;

  return (
    <div
      className={styles.layer}
      style={{ opacity: settings.background.opacity / 100 }}
      data-background-layer
      aria-hidden="true"
    >
      {layers.previous && (
        <div
          key={`previous-${layers.previous}`}
          className={clsx(styles.image, styles.previous)}
          style={{ backgroundImage: `url("${layers.previous}")` }}
        />
      )}
      <div
        key={`current-${layers.current}`}
        className={clsx(styles.image, styles.current)}
        style={{ backgroundImage: `url("${layers.current}")` }}
      />
    </div>
  );
}
