import { useCallback, useEffect, useState } from 'react';
import {
  DEFAULT_DANMAKU_SETTINGS,
  loadDanmakuSettings,
  normalizeDanmakuSettings,
  saveDanmakuSettings,
  type DanmakuSettings,
} from '../danmaku/settings';

export function useDanmakuSettings() {
  const [settings, setSettings] = useState<DanmakuSettings>(() =>
    loadDanmakuSettings(),
  );

  useEffect(() => {
    saveDanmakuSettings(settings);
  }, [settings]);

  const update = useCallback((patch: Partial<DanmakuSettings>) => {
    setSettings((current) =>
      normalizeDanmakuSettings({ ...current, ...patch }),
    );
  }, []);

  const reset = useCallback(() => {
    setSettings(DEFAULT_DANMAKU_SETTINGS);
  }, []);

  return { settings, update, reset };
}
