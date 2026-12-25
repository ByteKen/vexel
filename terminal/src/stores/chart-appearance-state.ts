import { create } from 'zustand';

export type ChartBgType = 'gradient' | 'solid';
export type ChartGridMode = 'both' | 'vertical' | 'horizontal' | 'none';
export type ChartLineStyleKind = 'solid' | 'dashed' | 'dotted';
export type ChartTimezoneId =
  | 'local'
  | 'broker'
  | 'utc'
  | 'america_ny'
  | 'europe_london'
  | 'asia_manila'
  | 'asia_tokyo';

export interface ChartAppearanceConfig {
  // Candles (TradingView Symbol tab)
  showBody: boolean;
  bullBody: string;
  bearBody: string;
  showBorders: boolean;
  bullBorder: string;
  bearBorder: string;
  showWicks: boolean;
  bullWick: string;
  bearWick: string;
  showPriceLine: boolean;

  // Canvas & Scales
  bgType: ChartBgType;
  bgTop: string;
  bgBottom: string;
  gridMode: ChartGridMode;
  gridColor: string;
  crosshairColor: string;
  crosshairStyle: ChartLineStyleKind;
  scaleTextColor: string;
  scaleFontSize: 11 | 12 | 13;
  showWatermark: boolean;
  watermarkColor: string;

  // Status line & Timezone
  showOhlc: boolean;
  showOhlcVolume: boolean;
  showIndicatorValues: boolean;
  timezone: ChartTimezoneId;
}

export interface ChartAppearancePreset {
  id: string;
  label: string;
  patch: Partial<ChartAppearanceConfig>;
}

const STORAGE_KEY = 'tavi.chart.appearance.v1';

export const DEFAULT_CHART_APPEARANCE: ChartAppearanceConfig = {
  showBody: true,
  bullBody: '#089981',
  bearBody: '#f23645',
  showBorders: true,
  bullBorder: '#089981',
  bearBorder: '#f23645',
  showWicks: true,
  bullWick: '#089981',
  bearWick: '#f23645',
  showPriceLine: true,

  bgType: 'gradient',
  bgTop: '#151517',
  bgBottom: '#111113',
  gridMode: 'both',
  gridColor: '#222226',
  crosshairColor: '#7a7a84',
  crosshairStyle: 'dashed',
  scaleTextColor: '#9898a2',
  scaleFontSize: 12,
  showWatermark: true,
  watermarkColor: '#252529',

  showOhlc: true,
  showOhlcVolume: true,
  showIndicatorValues: true,
  timezone: 'local',
};

export const CHART_APPEARANCE_PRESETS: ChartAppearancePreset[] = [
  {
    id: 'tavi-darkroom',
    label: 'Tavi Soft Dark',
    patch: { ...DEFAULT_CHART_APPEARANCE },
  },
  {
    id: 'tv-classic',
    label: 'Classic Slate',
    patch: {
      showBody: true, bullBody: '#089981', bearBody: '#f23645',
      showBorders: true, bullBorder: '#089981', bearBorder: '#f23645',
      showWicks: true, bullWick: '#089981', bearWick: '#f23645',
      bgType: 'solid', bgTop: '#131722', bgBottom: '#131722',
      gridMode: 'both', gridColor: '#1e222d', crosshairColor: '#758696',
      scaleTextColor: '#b2b5be', watermarkColor: '#242938',
    },
  },
  {
    id: 'monochrome-pro',
    label: 'Monochrome Pro',
    patch: {
      showBody: true, bullBody: '#e8e8e8', bearBody: '#383838',
      showBorders: true, bullBorder: '#f5f5f5', bearBorder: '#737373',
      showWicks: true, bullWick: '#d4d4d4', bearWick: '#737373',
      bgType: 'solid', bgTop: '#0a0a0a', bgBottom: '#0a0a0a',
      gridMode: 'both', gridColor: '#1a1a1a', crosshairColor: '#666666',
      scaleTextColor: '#8e8e8e', watermarkColor: '#1f1f1f',
    },
  },
  {
    id: 'ict-ocean',
    label: 'ICT Blue / Gray',
    patch: {
      showBody: true, bullBody: '#2962ff', bearBody: '#787b86',
      showBorders: true, bullBorder: '#2962ff', bearBorder: '#787b86',
      showWicks: true, bullWick: '#5b8cff', bearWick: '#9598a1',
      bgType: 'gradient', bgTop: '#131824', bgBottom: '#0b0e14',
      gridMode: 'both', gridColor: '#1c2333', crosshairColor: '#6b7a99',
      scaleTextColor: '#9aa4b8', watermarkColor: '#1e2638',
    },
  },
  {
    id: 'hollow-noir',
    label: 'Hollow Noir',
    patch: {
      showBody: false, bullBody: '#26a69a', bearBody: '#ef5350',
      showBorders: true, bullBorder: '#26a69a', bearBorder: '#ef5350',
      showWicks: true, bullWick: '#26a69a', bearWick: '#ef5350',
      bgType: 'solid', bgTop: '#0f0f0f', bgBottom: '#0f0f0f',
      gridMode: 'horizontal', gridColor: '#1f1f1f', crosshairColor: '#707070',
      scaleTextColor: '#969696', watermarkColor: '#222222',
    },
  },
];

export const CHART_TIMEZONE_OPTIONS: { id: ChartTimezoneId; label: string; offsetMin: number | null }[] = [
  { id: 'local', label: 'Local System Time', offsetMin: null },
  { id: 'utc', label: '(UTC+0) UTC', offsetMin: 0 },
  { id: 'america_ny', label: '(UTC-5) New York', offsetMin: -300 },
  { id: 'europe_london', label: '(UTC+0) London', offsetMin: 0 },
  { id: 'asia_manila', label: '(UTC+8) Manila / Singapore', offsetMin: 480 },
  { id: 'asia_tokyo', label: '(UTC+9) Tokyo', offsetMin: 540 },
  { id: 'broker', label: 'MT5 Broker Server Time', offsetMin: null },
];

export function resolveTimezoneOffsetMin(tz: ChartTimezoneId): number | 'broker' | null {
  if (tz === 'broker') return 'broker';
  return CHART_TIMEZONE_OPTIONS.find((o) => o.id === tz)?.offsetMin ?? null;
}

export function resolveActiveChartTimezone(brokerOffsetSec: number | null): { offsetMin: number; label: string } {
  const tzId = useChartAppearanceStore.getState().appearance.timezone;
  const raw = resolveTimezoneOffsetMin(tzId);
  const offsetMin = typeof raw === 'number'
    ? raw
    : raw === 'broker'
      ? Math.round((brokerOffsetSec ?? 0) / 60)
      : -new Date().getTimezoneOffset();
  const label = CHART_TIMEZONE_OPTIONS.find((o) => o.id === tzId)?.label ?? `UTC${offsetMin >= 0 ? '+' : ''}${Math.round(offsetMin / 60)}`;
  return { offsetMin, label };
}

export function loadChartAppearance(): ChartAppearanceConfig {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return DEFAULT_CHART_APPEARANCE;
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_CHART_APPEARANCE;
    const parsed = JSON.parse(raw) as Partial<ChartAppearanceConfig>;
    const merged = { ...DEFAULT_CHART_APPEARANCE, ...parsed };
    // Migrate unmodified legacy #202020->#121212 default gradient into the softer recessed charcoal pair
    if (
      merged.bgType === 'gradient' &&
      merged.bgTop === '#202020' &&
      merged.bgBottom === '#121212' &&
      merged.gridColor === '#262626'
    ) {
      return {
        ...merged,
        bgTop: DEFAULT_CHART_APPEARANCE.bgTop,
        bgBottom: DEFAULT_CHART_APPEARANCE.bgBottom,
        gridColor: DEFAULT_CHART_APPEARANCE.gridColor,
        scaleTextColor: DEFAULT_CHART_APPEARANCE.scaleTextColor,
        watermarkColor: DEFAULT_CHART_APPEARANCE.watermarkColor,
      };
    }
    return merged;
  } catch {
    return DEFAULT_CHART_APPEARANCE;
  }
}

function saveChartAppearance(cfg: ChartAppearanceConfig): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg));
  } catch {
    // Ignore storage quota errors
  }
}

interface ChartAppearanceStore {
  appearance: ChartAppearanceConfig;
  updateAppearance: (patch: Partial<ChartAppearanceConfig>) => void;
  applyPreset: (presetId: string) => void;
  resetAppearance: () => void;
}

export const useChartAppearanceStore = create<ChartAppearanceStore>((set) => ({
  appearance: loadChartAppearance(),
  updateAppearance: (patch) =>
    set((s) => {
      const next = { ...s.appearance, ...patch };
      saveChartAppearance(next);
      return { appearance: next };
    }),
  applyPreset: (presetId) =>
    set((s) => {
      const preset = CHART_APPEARANCE_PRESETS.find((p) => p.id === presetId);
      if (!preset) return s;
      const next = { ...s.appearance, ...preset.patch };
      saveChartAppearance(next);
      return { appearance: next };
    }),
  resetAppearance: () => {
    saveChartAppearance(DEFAULT_CHART_APPEARANCE);
    set({ appearance: DEFAULT_CHART_APPEARANCE });
  },
}));
