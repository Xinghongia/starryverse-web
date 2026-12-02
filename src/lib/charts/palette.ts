import { useEffect, useState } from 'react';
import { useTheme } from '../../hooks/useTheme';
import type { StatsModule } from '../stats/types';

export interface ChartPalette {
  ink: string;
  inkSoft: string;
  line: string;
  surface: string;
  surface2: string;
  accent: string;
  gold: string;
  indigo: string;
  sakura: string;
  success: string;
  modules: Record<StatsModule, string>;
}

const FALLBACK: ChartPalette = {
  ink: '#1c1914',
  inkSoft: '#6b6254',
  line: 'rgba(28, 25, 20, 0.14)',
  surface: '#fffdf7',
  surface2: '#eae1d0',
  accent: '#e2452c',
  gold: '#a9740f',
  indigo: '#2c4a72',
  sakura: '#f2a6b7',
  success: '#2e6b4f',
  modules: {
    anime: '#e2452c',
    drama: '#a9740f',
    novel: '#2c4a72',
    lightnovel: '#f2a6b7',
    audio: '#2e6b4f',
    manga: '#7c5cbf',
    gallery: '#2f8f7a',
  },
};

function readVar(name: string, fallback: string): string {
  if (typeof window === 'undefined') return fallback;
  const value = getComputedStyle(document.documentElement)
    .getPropertyValue(name)
    .trim();
  return value || fallback;
}

/** 图表颜色跟随站点主题；在 effect 里读 CSS 变量，主题切换时重建。 */
export function useChartPalette(): ChartPalette {
  const { theme } = useTheme();
  const [palette, setPalette] = useState<ChartPalette>(FALLBACK);

  useEffect(() => {
    const next: ChartPalette = {
      ink: readVar('--ink', FALLBACK.ink),
      inkSoft: readVar('--ink-soft', FALLBACK.inkSoft),
      line: readVar('--line-soft', FALLBACK.line),
      surface: readVar('--surface', FALLBACK.surface),
      surface2: readVar('--surface-2', FALLBACK.surface2),
      accent: readVar('--accent', FALLBACK.accent),
      gold: readVar('--gold', FALLBACK.gold),
      indigo: readVar('--indigo', FALLBACK.indigo),
      sakura: readVar('--sakura', FALLBACK.sakura),
      success: readVar('--success', FALLBACK.success),
      modules: {
        anime: readVar('--accent', FALLBACK.modules.anime),
        drama: readVar('--gold', FALLBACK.modules.drama),
        novel: readVar('--indigo', FALLBACK.modules.novel),
        lightnovel: readVar('--sakura', FALLBACK.modules.lightnovel),
        audio: readVar('--success', FALLBACK.modules.audio),
        manga: theme === 'dark' ? '#b79cf0' : '#7c5cbf',
        gallery: theme === 'dark' ? '#7fd6c2' : '#2f8f7a',
      },
    };
    // oxlint-disable-next-line react/set-state-in-effect
    setPalette(next);
  }, [theme]);

  return palette;
}
