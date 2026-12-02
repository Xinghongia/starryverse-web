import { useTheme } from '../../hooks/useTheme';
import type { StatsModule } from '../stats/types';

export interface StatsChartPalette {
  ink: string;
  muted: string;
  line: string;
  sheet: string;
  accent: string;
  gold: string;
  modules: Record<StatsModule, string>;
  heat: string[];
  heatEmpty: string;
}

const LIGHT: StatsChartPalette = {
  ink: '#202833',
  muted: '#6f6b62',
  line: 'rgba(32, 40, 51, 0.14)',
  sheet: '#fbf9f3',
  accent: '#3f5b78',
  gold: '#b8894a',
  modules: {
    anime: '#5b6f8f',
    drama: '#a07a4f',
    novel: '#3f5b78',
    lightnovel: '#a8737e',
    audio: '#6f8f8b',
    manga: '#7d7396',
    gallery: '#8a8378',
  },
  heat: ['#eef0f4', '#d8dfe9', '#b3c2d6', '#7f9ab8', '#3f5b78'],
  heatEmpty: '#f0ece3',
};

const DARK: StatsChartPalette = {
  ink: '#e9e4d8',
  muted: '#9a958b',
  line: 'rgba(233, 228, 216, 0.12)',
  sheet: '#171a1f',
  accent: '#8fb0d4',
  gold: '#d8b06a',
  modules: {
    anime: '#8fa6c9',
    drama: '#c9a46b',
    novel: '#8fb0d4',
    lightnovel: '#c99aa4',
    audio: '#94b5ae',
    manga: '#a99fc4',
    gallery: '#a8a196',
  },
  heat: ['#1c2027', '#28313e', '#3a4a5f', '#5a7390', '#93b0d0'],
  heatEmpty: '#22252b',
};

/** 统计页专用的克制配色，与 StatsPage.module.css 的 --st-* 保持一致。 */
export function useStatsChartPalette(): StatsChartPalette {
  const { theme } = useTheme();
  return theme === 'dark' ? DARK : LIGHT;
}
