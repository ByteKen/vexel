import type { DrawingItem, DrawingKind } from './drawing.types';
import type { FibConfig, FibLevelConfig, FibTemplate } from './fib.types';
import type { Timeframe } from '@/lib/market/market.types';

export const ALL_TIMEFRAMES: readonly Timeframe[] = ['1m', '5m', '15m', '1H', '4H', '1D', '1W'];

const FIB_GANN_KINDS = new Set<DrawingKind>([
  'fib', 'fib-extension', 'fib-channel', 'fib-time-zone', 'fib-speed-fan',
  'fib-trend-time', 'fib-circles', 'fib-spiral', 'fib-arcs', 'fib-wedge',
  'pitchfan', 'gann-box', 'gann-square-fixed', 'gann-square', 'gann-fan',
]);

const FIB_THREE_CLICK_KINDS = new Set<DrawingKind>([
  'fib-extension', 'fib-channel', 'fib-trend-time', 'fib-wedge', 'pitchfan',
]);

const EXTENDABLE_FIB_KINDS = new Set<DrawingKind>([
  'fib', 'fib-extension', 'fib-channel',
]);

export function isFibOrGannKind(kind: DrawingKind): boolean {
  return FIB_GANN_KINDS.has(kind);
}

export function isFibThreeClickKind(kind: DrawingKind): boolean {
  return FIB_THREE_CLICK_KINDS.has(kind);
}

export function supportsFibExtend(kind: DrawingKind): boolean {
  return EXTENDABLE_FIB_KINDS.has(kind);
}

export function supportsFibPrices(kind: DrawingKind): boolean {
  return kind === 'fib' || kind === 'fib-extension';
}

export function isDrawingVisibleOnTimeframe(drawing: DrawingItem, tf: Timeframe): boolean {
  if (!drawing.visibleTimeframes || drawing.visibleTimeframes.length === 0) return true;
  return drawing.visibleTimeframes.includes(tf);
}

function lv(ratio: number, color: string, enabled = true): FibLevelConfig {
  return { ratio, color, enabled };
}

function baseConfig(levels: FibLevelConfig[], overrides: Partial<FibConfig> = {}): FibConfig {
  return {
    showTrendLine: false,
    trendLineColor: '#787b86',
    trendLineStyle: 'dashed',
    levelsLineStyle: 'solid',
    levelsLineWidth: 1,
    extendMode: 'none',
    levels,
    showBackground: true,
    backgroundOpacity: 0.06,
    reverse: false,
    showPrices: true,
    labelFormat: 'values',
    labelAlign: 'left',
    showLabels: true,
    ...overrides,
  };
}

function classicRetracementLevels(enableExtensions = false): FibLevelConfig[] {
  return [
    lv(0, '#787b86', true),
    lv(0.236, '#f23645', true),
    lv(0.382, '#ff9800', true),
    lv(0.5, '#4caf50', true),
    lv(0.618, '#089981', true),
    lv(0.786, '#00bcd4', true),
    lv(1, '#787b86', true),
    lv(1.272, '#ff9800', enableExtensions),
    lv(1.414, '#f23645', false),
    lv(1.618, '#2962ff', enableExtensions),
    lv(2, '#089981', false),
    lv(2.272, '#e5b84b', false),
    lv(2.414, '#4caf50', false),
    lv(2.618, '#f23645', enableExtensions),
    lv(3.618, '#9c27b0', false),
    lv(4.236, '#e91e63', false),
  ];
}

function monochromeRetracementLevels(accent = '#ffffff'): FibLevelConfig[] {
  return [
    lv(0, '#9598a1', true),
    lv(0.236, '#787b86', true),
    lv(0.382, '#9598a1', true),
    lv(0.5, accent, true),
    lv(0.618, accent, true),
    lv(0.786, '#9598a1', true),
    lv(1, '#9598a1', true),
    lv(1.272, '#787b86', false),
    lv(1.414, '#787b86', false),
    lv(1.618, accent, false),
    lv(2, '#787b86', false),
    lv(2.272, '#787b86', false),
    lv(2.414, '#787b86', false),
    lv(2.618, '#787b86', false),
    lv(3.618, '#787b86', false),
    lv(4.236, '#787b86', false),
  ];
}

export function defaultFibConfigForKind(kind: DrawingKind, accent = '#ffffff'): FibConfig {
  switch (kind) {
    case 'fib':
      return baseConfig(monochromeRetracementLevels(accent), {
        levelsLineStyle: 'dashed',
        backgroundOpacity: 0.05,
      });
    case 'fib-extension':
      return baseConfig(classicRetracementLevels(true), { showTrendLine: true });
    case 'fib-channel':
      return baseConfig(classicRetracementLevels(false), { showPrices: false });
    case 'fib-time-zone':
      return baseConfig(
        [
          lv(0, '#787b86'), lv(1, '#787b86'), lv(2, '#f23645'), lv(3, '#ff9800'),
          lv(5, '#4caf50'), lv(8, '#089981'), lv(13, '#00bcd4'), lv(21, '#2962ff'),
          lv(34, '#7e57c2'), lv(55, '#9c27b0'), lv(89, '#e91e63', false), lv(144, '#787b86', false),
        ],
        { showTrendLine: true, showPrices: false, showBackground: false },
      );
    case 'fib-trend-time':
      return baseConfig(
        [
          lv(0, '#787b86'), lv(0.382, '#ff9800'), lv(0.5, '#4caf50'), lv(0.618, '#089981'),
          lv(1, '#2962ff'), lv(1.382, '#00bcd4'), lv(1.618, '#7e57c2'), lv(2, '#9c27b0'),
          lv(2.618, '#f23645'), lv(3.618, '#e91e63', false),
        ],
        { showTrendLine: true, showPrices: false, showBackground: false },
      );
    case 'fib-speed-fan':
    case 'fib-circles':
    case 'fib-arcs':
    case 'fib-wedge':
      return baseConfig(
        [
          lv(0.236, '#f23645'), lv(0.382, '#ff9800'), lv(0.5, '#4caf50'),
          lv(0.618, '#089981'), lv(0.75, '#00bcd4'), lv(0.786, '#26a69a', false),
          lv(1, '#787b86'), lv(1.272, '#2962ff', false), lv(1.618, '#2962ff', kind === 'fib-circles'),
          lv(2.618, '#9c27b0', false),
        ],
        { showTrendLine: true, showPrices: false, backgroundOpacity: 0.04 },
      );
    case 'fib-spiral':
      return baseConfig([lv(1, accent)], {
        showTrendLine: true, showPrices: false, showBackground: false, showLabels: false, levelsLineWidth: 1.5,
      });
    case 'pitchfan':
      return baseConfig(
        [
          lv(0.25, '#f23645'), lv(0.382, '#ff9800'), lv(0.5, '#4caf50'),
          lv(0.618, '#089981'), lv(0.75, '#00bcd4'), lv(1, '#787b86'),
          lv(1.5, '#2962ff', false), lv(2, '#9c27b0', false),
        ],
        { showTrendLine: true, showPrices: false, backgroundOpacity: 0.04 },
      );
    case 'gann-box':
    case 'gann-square':
    case 'gann-square-fixed':
      return baseConfig(
        [
          lv(0, '#787b86'), lv(0.25, '#f23645'), lv(0.382, '#ff9800'),
          lv(0.5, '#4caf50'), lv(0.618, '#089981'), lv(0.75, '#00bcd4'), lv(1, '#787b86'),
        ],
        { showTrendLine: true, showPrices: false, backgroundOpacity: 0.05 },
      );
    case 'gann-fan':
      return baseConfig(
        [
          lv(0.125, '#f23645'), lv(0.25, '#ff9800'), lv(0.333, '#e5b84b'),
          lv(0.5, '#4caf50'), lv(1, '#ffffff'), lv(2, '#089981'),
          lv(3, '#00bcd4'), lv(4, '#2962ff'), lv(8, '#9c27b0'),
        ],
        { showTrendLine: false, showPrices: false, backgroundOpacity: 0.04 },
      );
    default:
      return baseConfig(monochromeRetracementLevels(accent));
  }
}

export function cloneFibConfig(cfg: FibConfig): FibConfig {
  return { ...cfg, levels: cfg.levels.map((l) => ({ ...l })) };
}

export function resolveFibConfig(drawing: DrawingItem): FibConfig {
  if (drawing.fibConfig) return drawing.fibConfig;
  const fallback = defaultFibConfigForKind(drawing.kind, drawing.color);
  if (drawing.extendRight) return { ...fallback, extendMode: 'right' };
  return fallback;
}

export const BUILTIN_FIB_TEMPLATES: readonly FibTemplate[] = [
  { id: 'tpl-vexel-mono', name: 'VEXEL Monochrome', builtIn: true, config: defaultFibConfigForKind('fib', '#ffffff') },
  { id: 'tpl-tv-classic', name: 'TradingView Classic', builtIn: true, config: baseConfig(classicRetracementLevels(false)) },
  {
    id: 'tpl-ict-ote',
    name: 'ICT OTE (0.62 / 0.705 / 0.79)',
    builtIn: true,
    config: baseConfig([
      lv(0, '#787b86', true), lv(0.5, '#d1d4dc', true), lv(0.62, '#089981', true),
      lv(0.705, '#e5b84b', true), lv(0.79, '#089981', true), lv(1, '#787b86', true),
      lv(-0.27, '#2962ff', true), lv(-0.62, '#2962ff', true), lv(-1, '#f23645', false),
    ], { showBackground: true, backgroundOpacity: 0.07 }),
  },
  {
    id: 'tpl-rr-ladder',
    name: 'R-Multiples (0 / 0.6 / 1.2 / 1.8 / 2.4)',
    builtIn: true,
    config: baseConfig([
      lv(0, '#f23645', true), lv(0.236, '#f23645', false), lv(0.5, '#4caf50', false),
      lv(0.6, '#2962ff', true), lv(0.786, '#00bcd4', false), lv(1.2, '#4caf50', true),
      lv(1.272, '#e5b84b', false), lv(1.414, '#f23645', false), lv(1.618, '#2962ff', false),
      lv(1.8, '#4caf50', true), lv(2, '#089981', false), lv(2.272, '#e5b84b', false),
      lv(2.4, '#4caf50', true), lv(2.414, '#4caf50', false), lv(3.618, '#9c27b0', false),
    ], { showTrendLine: false, showBackground: false, levelsLineStyle: 'solid', levelsLineWidth: 1.4 }),
  },
];
