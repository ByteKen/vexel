import { isValidTimeframe } from '@/lib/market/timeframe-utils';
import type {
  Bar,
  BlotterTab,
  ChartPanMode,
  RightDockTab,
  SymbolCode,
  Timeframe,
} from '@/lib/market/market.types';

const PREFS_KEY = 'vexel.chart.prefs.v1';
const VIEWPORTS_KEY = 'vexel.chart.viewports.v1';
const MAX_VIEWPORTS = 48;
const VALID_RIGHT_TABS: ReadonlySet<string> = new Set(['trade', 'watchlist', 'agent']);
const VALID_BLOTTER_TABS: ReadonlySet<string> = new Set(['positions', 'pending', 'history', 'journal', 'economic', 'script', 'backtest', 'mt5-log']);

export interface ChartViewportState {
  v?: number;
  barSpacing: number;
  rightOffset: number;
  timeRange?: { from: number; to: number } | null;
  priceRange?: { from: number; to: number } | null;
  updatedAtMs: number;
}

export interface PersistedWorkspacePrefs {
  symbol: SymbolCode;
  timeframe: Timeframe;
  chartPanMode: ChartPanMode;
  showEma: boolean;
  showVwap: boolean;
  showVolume: boolean;
  agentOverlayOn: boolean;
  ghostSetupVisible: boolean;
  magnetSnap: boolean;
  drawingsLocked: boolean;
  drawingsVisible: boolean;
  rightDockTab: RightDockTab;
  rightDockOpen: boolean;
  rightDockWidth: number;
  blotterTab: BlotterTab;
  blotterOpen: boolean;
  blotterHeight: number;
}

export function viewportKey(symbol: SymbolCode, timeframe: Timeframe): string {
  return `${symbol}:${timeframe}`;
}

export function sanitizeWorkspacePrefs(raw: unknown): Partial<PersistedWorkspacePrefs> {
  if (!raw || typeof raw !== 'object') return {};
  const obj = raw as Record<string, unknown>;
  const out: Partial<PersistedWorkspacePrefs> = {};
  if (typeof obj.symbol === 'string' && obj.symbol.trim().length > 0) out.symbol = obj.symbol.trim();
  if (typeof obj.timeframe === 'string' && isValidTimeframe(obj.timeframe)) out.timeframe = obj.timeframe as Timeframe;
  if (obj.chartPanMode === 'fixed' || obj.chartPanMode === 'free') out.chartPanMode = obj.chartPanMode;
  if (typeof obj.showEma === 'boolean') out.showEma = obj.showEma;
  if (typeof obj.showVwap === 'boolean') out.showVwap = obj.showVwap;
  if (typeof obj.showVolume === 'boolean') out.showVolume = obj.showVolume;
  if (typeof obj.agentOverlayOn === 'boolean') out.agentOverlayOn = obj.agentOverlayOn;
  if (typeof obj.ghostSetupVisible === 'boolean') out.ghostSetupVisible = obj.ghostSetupVisible;
  if (typeof obj.magnetSnap === 'boolean') out.magnetSnap = obj.magnetSnap;
  if (typeof obj.drawingsLocked === 'boolean') out.drawingsLocked = obj.drawingsLocked;
  if (typeof obj.drawingsVisible === 'boolean') out.drawingsVisible = obj.drawingsVisible;
  if (typeof obj.rightDockTab === 'string' && VALID_RIGHT_TABS.has(obj.rightDockTab)) out.rightDockTab = obj.rightDockTab as RightDockTab;
  if (typeof obj.rightDockOpen === 'boolean') out.rightDockOpen = obj.rightDockOpen;
  if (typeof obj.rightDockWidth === 'number' && Number.isFinite(obj.rightDockWidth)) {
    out.rightDockWidth = Math.min(680, Math.max(260, Math.round(obj.rightDockWidth)));
  }
  if (typeof obj.blotterTab === 'string' && VALID_BLOTTER_TABS.has(obj.blotterTab)) out.blotterTab = obj.blotterTab as BlotterTab;
  if (typeof obj.blotterOpen === 'boolean') out.blotterOpen = obj.blotterOpen;
  if (typeof obj.blotterHeight === 'number' && Number.isFinite(obj.blotterHeight)) {
    out.blotterHeight = Math.min(620, Math.max(108, Math.round(obj.blotterHeight)));
  }
  return out;
}

export function loadWorkspacePrefs(): Partial<PersistedWorkspacePrefs> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(PREFS_KEY);
    return raw ? sanitizeWorkspacePrefs(JSON.parse(raw)) : {};
  } catch {
    return {};
  }
}

export function saveWorkspacePrefs(prefs: PersistedWorkspacePrefs): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota or restricted-mode errors
  }
}

export function upsertViewportMap(
  current: Record<string, ChartViewportState>,
  key: string,
  entry: ChartViewportState,
  maxEntries: number = MAX_VIEWPORTS,
): Record<string, ChartViewportState> {
  const next: Record<string, ChartViewportState> = { ...current, [key]: entry };
  const keys = Object.keys(next);
  if (keys.length <= maxEntries) return next;
  keys.sort((a, b) => (next[b]?.updatedAtMs ?? 0) - (next[a]?.updatedAtMs ?? 0));
  const pruned: Record<string, ChartViewportState> = {};
  for (const k of keys.slice(0, maxEntries)) pruned[k] = next[k];
  return pruned;
}

function readViewportMap(): Record<string, ChartViewportState> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(VIEWPORTS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, ChartViewportState>) : {};
  } catch {
    return {};
  }
}

function writeViewportMap(map: Record<string, ChartViewportState>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(VIEWPORTS_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadChartViewport(symbol: SymbolCode, timeframe: Timeframe): ChartViewportState | null {
  const entry = readViewportMap()[viewportKey(symbol, timeframe)];
  if (!entry || typeof entry.barSpacing !== 'number' || !Number.isFinite(entry.barSpacing)) return null;
  if (typeof entry.rightOffset !== 'number' || !Number.isFinite(entry.rightOffset)) return null;
  return entry;
}

export function saveChartViewport(symbol: SymbolCode, timeframe: Timeframe, entry: ChartViewportState): void {
  const map = upsertViewportMap(readViewportMap(), viewportKey(symbol, timeframe), entry);
  writeViewportMap(map);
}

export function clearSavedPriceRange(symbol: SymbolCode, timeframe: Timeframe): void {
  const map = readViewportMap();
  const key = viewportKey(symbol, timeframe);
  const existing = map[key];
  if (!existing || !existing.priceRange) return;
  map[key] = { ...existing, priceRange: null, updatedAtMs: Date.now() };
  writeViewportMap(map);
}

export function clearAllSavedViewports(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(VIEWPORTS_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function isPriceRangePlausible(
  range: { from: number; to: number } | null | undefined,
  bars: Bar[],
): range is { from: number; to: number } {
  if (!range || !Number.isFinite(range.from) || !Number.isFinite(range.to)) return false;
  const span = range.to - range.from;
  if (span <= 0 || bars.length === 0) return false;
  let minLow = Infinity;
  let maxHigh = -Infinity;
  for (const b of bars) {
    if (b.low < minLow) minLow = b.low;
    if (b.high > maxHigh) maxHigh = b.high;
  }
  const dataSpan = Math.max(maxHigh - minLow, Math.abs(maxHigh) * 0.002, 1e-6);
  const dataMid = (minLow + maxHigh) / 2;
  const rangeMid = (range.from + range.to) / 2;
  // Allow generous free panning above/below price while rejecting stale cross-symbol scales
  if (Math.abs(rangeMid - dataMid) > dataSpan * 8) return false;
  if (span > dataSpan * 25 || span < dataSpan * 0.002) return false;
  return true;
}
