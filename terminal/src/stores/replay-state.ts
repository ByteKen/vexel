import { create } from 'zustand';
import { getSymbolSpec } from '@/constants/symbols';
import { DEFAULT_BACKTEST_CONFIG } from '@/lib/backtest/backtest.types';
import {
  cancelPaperOrder, closePaperPosition, createPaperAccount, modifyPaperPosition,
  placePaperOrder, simulatedQuoteFromBar, stepPaperBrokerBar,
} from '@/lib/backtest/replay-broker-engine';
import type {
  BacktestConfig, PaperAccountState, PaperOrderRequest, ReplaySpeed, ReplayStatus,
} from '@/lib/backtest/backtest.types';
import type { Bar, SymbolCode, Timeframe } from '@/lib/market/market.types';

export type ReplayLastAction = 'init' | 'step-forward' | 'seek' | 'exit';

interface ReplayStore {
  status: ReplayStatus;
  playing: boolean;
  speed: ReplaySpeed;
  symbol: SymbolCode;
  timeframe: Timeframe;
  sourceLabel: string;
  sourceBars: Bar[];
  cursorIndex: number;
  lastAction: ReplayLastAction;
  config: BacktestConfig;
  paper: PaperAccountState;
  paperNotice: string | null;
  paperError: string | null;

  enterPickMode: (symbol: SymbolCode, timeframe: Timeframe) => void;
  cancelPickMode: () => void;
  startReplayAt: (index: number, bars: readonly Bar[], symbol: SymbolCode, timeframe: Timeframe, sourceLabel?: string) => void;
  exitReplay: () => void;
  togglePlay: () => void;
  setPlaying: (playing: boolean) => void;
  setSpeed: (speed: ReplaySpeed) => void;
  stepForward: () => void;
  stepBackward: () => void;
  seekToIndex: (index: number) => void;
  updateConfig: (patch: Partial<BacktestConfig>) => void;
  resetPaperAccount: () => void;
  placePaperOrder: (req: PaperOrderRequest) => void;
  modifyPaperPosition: (id: string, sl: number, tp: number) => void;
  closePaperPosition: (id: string, fraction?: number) => void;
  cancelPaperOrder: (id: string) => void;
  clearPaperMessages: () => void;
}

export const useReplayStore = create<ReplayStore>((set, get) => ({
  status: 'idle',
  playing: false,
  speed: 2,
  symbol: 'XAUUSD',
  timeframe: '15m',
  sourceLabel: 'MT5',
  sourceBars: [],
  cursorIndex: 0,
  lastAction: 'exit',
  config: { ...DEFAULT_BACKTEST_CONFIG },
  paper: createPaperAccount(DEFAULT_BACKTEST_CONFIG.initialCapital),
  paperNotice: null,
  paperError: null,

  enterPickMode: (symbol, timeframe) =>
    set((s) => ({ status: 'picking', playing: false, symbol, timeframe, paperError: null, paperNotice: s.status === 'active' ? 'Click a candle to move Replay start point' : null })),

  cancelPickMode: () =>
    set((s) => {
      const resumeActive = s.sourceBars.length > 0 && s.lastAction !== 'exit';
      return {
        status: resumeActive ? 'active' : 'idle',
        lastAction: resumeActive ? 'seek' : 'exit',
        paperNotice: null,
      };
    }),

  startReplayAt: (index, bars, symbol, timeframe, sourceLabel = 'MT5') => {
    if (bars.length < 2) {
      set({ status: 'idle', paperError: 'Need at least 2 historical bars to start Bar Replay.' });
      return;
    }
    const clamped = Math.max(1, Math.min(bars.length - 1, Math.floor(index)));
    const copied = [...bars];
    const spec = getSymbolSpec(symbol);
    const { config } = get();
    const freshPaper = stepPaperBrokerBar(createPaperAccount(config.initialCapital), copied[clamped], clamped, spec, config);
    set({
      status: 'active',
      playing: false,
      symbol,
      timeframe,
      sourceLabel,
      sourceBars: copied,
      cursorIndex: clamped,
      lastAction: 'init',
      paper: freshPaper,
      paperNotice: null,
      paperError: null,
    });
  },

  exitReplay: () =>
    set({
      status: 'idle',
      playing: false,
      sourceBars: [],
      cursorIndex: 0,
      lastAction: 'exit',
      paperNotice: null,
      paperError: null,
    }),

  togglePlay: () =>
    set((s) => {
      if (s.status !== 'active' || s.sourceBars.length === 0) return s;
      if (s.cursorIndex >= s.sourceBars.length - 1) return { playing: false };
      return { playing: !s.playing };
    }),

  setPlaying: (playing) => set({ playing }),
  setSpeed: (speed) => set({ speed }),

  stepForward: () => {
    const s = get();
    if (s.status !== 'active' || s.sourceBars.length === 0) return;
    if (s.cursorIndex >= s.sourceBars.length - 1) {
      set({ playing: false });
      return;
    }
    const nextIdx = s.cursorIndex + 1;
    const nextBar = s.sourceBars[nextIdx];
    const spec = getSymbolSpec(s.symbol);
    const nextPaper = stepPaperBrokerBar(s.paper, nextBar, nextIdx, spec, s.config);
    set({
      cursorIndex: nextIdx,
      lastAction: 'step-forward',
      paper: nextPaper,
      playing: nextIdx >= s.sourceBars.length - 1 ? false : s.playing,
    });
  },

  stepBackward: () => {
    const s = get();
    if (s.status !== 'active' || s.cursorIndex <= 1) return;
    set({ cursorIndex: s.cursorIndex - 1, playing: false, lastAction: 'seek' });
  },

  seekToIndex: (index) => {
    const s = get();
    if (s.status !== 'active' || s.sourceBars.length === 0) return;
    const clamped = Math.max(1, Math.min(s.sourceBars.length - 1, Math.floor(index)));
    set({ cursorIndex: clamped, playing: false, lastAction: 'seek' });
  },

  updateConfig: (patch) =>
    set((s) => ({ config: { ...s.config, ...patch } })),

  resetPaperAccount: () => {
    const s = get();
    const curBar = s.sourceBars[s.cursorIndex];
    const fresh = createPaperAccount(s.config.initialCapital);
    const paper = curBar ? stepPaperBrokerBar(fresh, curBar, s.cursorIndex, getSymbolSpec(s.symbol), s.config) : fresh;
    set({ paper, paperNotice: 'Paper account reset', paperError: null });
  },

  placePaperOrder: (req) => {
    const s = get();
    if (s.status !== 'active') return;
    const curBar = s.sourceBars[s.cursorIndex];
    if (!curBar) return;
    const spec = getSymbolSpec(s.symbol);
    const res = placePaperOrder(s.paper, { ...req, symbol: s.symbol }, curBar, s.cursorIndex, spec, s.config);
    if (res.error) {
      set({ paperError: res.error, paperNotice: null });
      return;
    }
    const notice = res.filled
      ? `SIM Filled ${res.filled.side} ${res.filled.lots.toFixed(2)} ${s.symbol} @ ${res.filled.entry.toFixed(spec.precision)}`
      : res.pending
        ? `SIM Placed ${res.pending.side} ${res.pending.orderType} @ ${res.pending.price.toFixed(spec.precision)}`
        : null;
    set({ paper: res.account, paperNotice: notice, paperError: null });
  },

  modifyPaperPosition: (id, sl, tp) => {
    const s = get();
    if (s.status !== 'active') return;
    const spec = getSymbolSpec(s.symbol);
    set({ paper: modifyPaperPosition(s.paper, id, sl, tp, spec), paperNotice: 'SIM SL/TP updated', paperError: null });
  },

  closePaperPosition: (id, fraction = 1) => {
    const s = get();
    if (s.status !== 'active') return;
    const curBar = s.sourceBars[s.cursorIndex];
    if (!curBar) return;
    const spec = getSymbolSpec(s.symbol);
    const res = closePaperPosition(s.paper, id, curBar, s.cursorIndex, fraction, spec, s.config);
    if (!res.closed) return;
    const sign = res.closed.netPnl >= 0 ? '+' : '';
    set({
      paper: res.account,
      paperNotice: `SIM Closed ${res.closed.lots.toFixed(2)} ${s.symbol} (${sign}$${res.closed.netPnl.toFixed(2)})`,
      paperError: null,
    });
  },

  cancelPaperOrder: (id) => {
    const s = get();
    if (s.status !== 'active') return;
    set({ paper: cancelPaperOrder(s.paper, id), paperNotice: 'SIM pending order cancelled', paperError: null });
  },

  clearPaperMessages: () => set({ paperNotice: null, paperError: null }),
}));

export function getEffectiveChartBars(symbol: SymbolCode, timeframe: Timeframe, liveBars: Bar[]): Bar[] {
  const st = useReplayStore.getState();
  if (st.symbol === symbol && st.timeframe === timeframe && st.sourceBars.length > 0) {
    if (st.status === 'active') return st.sourceBars.slice(0, st.cursorIndex + 1);
    if (st.status === 'picking') return st.sourceBars;
  }
  return liveBars;
}

export function getReplaySimulatedQuote(): { bid: number; ask: number; mid: number; spreadPips: number; bar: Bar } | null {
  const st = useReplayStore.getState();
  if (st.status !== 'active' || st.sourceBars.length === 0) return null;
  const bar = st.sourceBars[st.cursorIndex];
  if (!bar) return null;
  const q = simulatedQuoteFromBar(bar, getSymbolSpec(st.symbol), st.config.spreadPips);
  return { ...q, bar };
}
