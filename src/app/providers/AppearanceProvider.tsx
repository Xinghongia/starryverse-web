import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import {
  APPEARANCE_STORAGE_KEY,
  DEFAULT_SETTINGS,
  normalizeSettings,
  parseStoredSettings,
  pickIndex,
  readStoredSettings,
  saveStoredSettings,
  type AppearanceSettings,
} from '../../features/appearance/settings';
import type {
  BackgroundItem,
  BackgroundPool,
  ViewportOrientation,
} from '../../features/appearance/types';
import {
  AppearanceContext,
  type BackgroundState,
} from './appearance-context';

function poolForOrientation(
  pool: BackgroundPool,
  orientation: ViewportOrientation,
): BackgroundItem[] {
  const primary = orientation === 'portrait' ? pool.portrait : pool.landscape;
  const secondary = orientation === 'portrait' ? pool.landscape : pool.portrait;
  if (primary.length) return primary;
  if (secondary.length) return secondary;
  if (pool.square.length) return pool.square;
  return pool.unknown;
}

export function AppearanceProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<AppearanceSettings>(readStoredSettings);
  const [background, setBackground] = useState<BackgroundState>({
    status: 'idle',
    data: null,
    error: null,
  });
  const [current, setCurrent] = useState<BackgroundItem | null>(null);
  const [timerNonce, setTimerNonce] = useState(0);
  const portrait = useMediaQuery('(orientation: portrait)');
  const orientation: ViewportOrientation = portrait ? 'portrait' : 'landscape';

  const indexRef = useRef(-1);
  const requestRef = useRef(0);
  const pickRef = useRef<() => void>(() => undefined);

  const activeItems = useMemo(() => {
    if (!background.data) return [];
    return poolForOrientation(background.data, orientation);
  }, [background.data, orientation]);

  const loadPool = useCallback(async (refresh = false) => {
    setBackground((previous) => ({
      status: 'loading',
      data: previous.data,
      error: null,
    }));
    try {
      const response = await fetch(
        `/backgrounds${refresh ? '?refresh=1' : ''}`,
        { headers: { accept: 'application/json' } },
      );
      const payload = (await response.json().catch(() => null)) as
        | BackgroundPool
        | { message?: string }
        | null;
      if (!response.ok) {
        const message =
          payload && 'message' in payload && payload.message
            ? payload.message
            : '背景图库加载失败';
        throw new Error(message);
      }
      if (
        !payload ||
        !('landscape' in payload) ||
        !Array.isArray(payload.landscape)
      ) {
        throw new Error('背景图库返回格式不对');
      }
      setBackground({ status: 'ready', data: payload, error: null });
    } catch (error) {
      setBackground((previous) => ({
        status: 'error',
        data: previous.data,
        error: error instanceof Error ? error.message : '背景图库加载失败',
      }));
    }
  }, []);

  // 第一次打开背景图时再请求图库，关闭背景不占网络。
  useEffect(() => {
    if (!settings.background.enabled) return;
    if (background.status !== 'idle') return;
    void loadPool();
  }, [settings.background.enabled, background.status, loadPool]);

  const pick = useCallback(() => {
    if (!activeItems.length) {
      setCurrent(null);
      return;
    }
    const index = pickIndex(
      activeItems.length,
      indexRef.current,
      settings.background.mode,
    );
    if (index < 0) return;
    indexRef.current = index;
    const item = activeItems[index];
    if (!item) return;

    const request = ++requestRef.current;
    const commit = () => {
      if (requestRef.current === request) setCurrent(item);
    };
    const image = new Image();
    // 图床偶尔很慢，先让当前图留着，最多等 6 秒。
    const timeout = window.setTimeout(commit, 6000);
    const finish = () => {
      window.clearTimeout(timeout);
      commit();
    };
    image.onload = finish;
    image.onerror = finish;
    image.src = item.url;
  }, [activeItems, settings.background.mode]);

  useEffect(() => {
    pickRef.current = pick;
  }, [pick]);

  // 图库、视口方向或开关变化时重新挑一张。
  useEffect(() => {
    if (!settings.background.enabled) {
      setCurrent(null);
      return;
    }
    if (!activeItems.length) {
      setCurrent(null);
      return;
    }
    indexRef.current = -1;
    pickRef.current();
  }, [settings.background.enabled, activeItems]);

  // 自动切换计时器；手动换一张会重置计时。
  useEffect(() => {
    if (!settings.background.enabled) return;
    if (!settings.background.autoSwitch) return;
    if (!activeItems.length) return;
    const interval = window.setInterval(
      () => pickRef.current(),
      settings.background.intervalMinutes * 60_000,
    );
    return () => window.clearInterval(interval);
  }, [
    settings.background.enabled,
    settings.background.autoSwitch,
    settings.background.intervalMinutes,
    activeItems.length,
    timerNonce,
  ]);

  useEffect(() => {
    saveStoredSettings(settings);
  }, [settings]);

  useEffect(() => {
    const root = document.documentElement;
    if (settings.cursor.style === 'system') {
      delete root.dataset.cursor;
    } else {
      root.dataset.cursor = settings.cursor.style;
    }
    return () => {
      delete root.dataset.cursor;
    };
  }, [settings.cursor.style]);

  // 字体在首帧前挂到 html 上，避免刷新时先闪一下默认字体。
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.siteFont = settings.font;
    return () => {
      delete root.dataset.siteFont;
    };
  }, [settings.font]);

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== APPEARANCE_STORAGE_KEY) return;
      setSettings(parseStoredSettings(event.newValue));
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const updateBackground = useCallback(
    (patch: Partial<AppearanceSettings['background']>) => {
      setSettings((previous) =>
        normalizeSettings({
          ...previous,
          background: { ...previous.background, ...patch },
        }),
      );
    },
    [],
  );

  const updateCursor = useCallback(
    (patch: Partial<AppearanceSettings['cursor']>) => {
      setSettings((previous) =>
        normalizeSettings({
          ...previous,
          cursor: { ...previous.cursor, ...patch },
        }),
      );
    },
    [],
  );

  const updateLayout = useCallback(
    (patch: Partial<AppearanceSettings['layout']>) => {
      setSettings((previous) =>
        normalizeSettings({
          ...previous,
          layout: { ...previous.layout, ...patch },
        }),
      );
    },
    [],
  );

  const updateFont = useCallback((font: AppearanceSettings['font']) => {
    setSettings((previous) => normalizeSettings({ ...previous, font }));
  }, []);

  const resetSettings = useCallback(() => {
    setSettings(DEFAULT_SETTINGS);
  }, []);

  const nextBackground = useCallback(() => {
    if (!settings.background.enabled) return;
    pickRef.current();
    setTimerNonce((value) => value + 1);
  }, [settings.background.enabled]);

  const refreshBackgrounds = useCallback(() => {
    void loadPool(true);
  }, [loadPool]);

  const value = useMemo(
    () => ({
      settings,
      updateBackground,
      updateCursor,
      updateLayout,
      updateFont,
      resetSettings,
      background,
      current,
      orientation,
      nextBackground,
      refreshBackgrounds,
    }),
    [
      settings,
      updateBackground,
      updateCursor,
      updateLayout,
      updateFont,
      resetSettings,
      background,
      current,
      orientation,
      nextBackground,
      refreshBackgrounds,
    ],
  );

  return (
    <AppearanceContext.Provider value={value}>
      {children}
    </AppearanceContext.Provider>
  );
}
