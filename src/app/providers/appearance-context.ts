import { createContext } from 'react';
import type {
  AppearanceSettings,
} from '../../features/appearance/settings';
import type {
  BackgroundItem,
  BackgroundPool,
  ViewportOrientation,
} from '../../features/appearance/types';

export type BackgroundLoadStatus = 'idle' | 'loading' | 'ready' | 'error';

export interface BackgroundState {
  status: BackgroundLoadStatus;
  data: BackgroundPool | null;
  error: string | null;
}

export interface AppearanceContextValue {
  settings: AppearanceSettings;
  updateBackground: (
    patch: Partial<AppearanceSettings['background']>,
  ) => void;
  updateCursor: (patch: Partial<AppearanceSettings['cursor']>) => void;
  updateLayout: (patch: Partial<AppearanceSettings['layout']>) => void;
  updateFont: (font: AppearanceSettings['font']) => void;
  resetSettings: () => void;
  background: BackgroundState;
  current: BackgroundItem | null;
  orientation: ViewportOrientation;
  nextBackground: () => void;
  refreshBackgrounds: () => void;
}

export const AppearanceContext = createContext<AppearanceContextValue | null>(
  null,
);
