import { useEffect, useState } from 'react';
import { create } from 'zustand';
import { getSymbolSpec } from '@/constants/symbols';
import { tickBus } from '@/lib/market/tick-bus';
import { calculatePositionPnl } from '@/lib/risk/risk-utils';
import { useReplayStore } from './replay-state';
import { useWorkspaceStore } from './workspace-state';
import type { Position } from '@/lib/market/market.types';

const LS_KEY = 'tavi.dd-lockout.v1';

interface PersistedDdLockout {
  hardLockEnabled: boolean;
  lockedUtcDay: string | null;
  lockedAtPct: number | null;
  overrideUtcDay: string | null;
}

export interface DailyDdLockoutEval {
  locked: boolean;
  overridden: boolean;
  shouldLatch: boolean;
  effectiveDdPct: number;
  reason: string | null;
}

export function utcDayKey(nowMs = Date.now()): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

/** Computes live daily drawdown % from realized day P&L plus live floating P&L against day-start equity. */
export function computeLiveDailyDdPct(params: {
  balance: number;
  equity: number | null;
  realizedDayPnl: number;
  floatingPnl?: number;
}): number {
  const { balance, equity, realizedDayPnl } = params;
  const floating = params.floatingPnl ?? (equity !== null ? equity - balance : 0);
  const dayStartBalance = balance - realizedDayPnl;
  const base = dayStartBalance > 0 ? dayStartBalance : balance;
  if (base <= 0) return 0;
  const totalDayPnl = realizedDayPnl + floating;
  return totalDayPnl < 0 ? (Math.abs(totalDayPnl) / base) * 100 : 0;
}

/** Pure evaluation for hard prop-firm daily DD lockout with UTC-day latching and explicit same-day override. */
export function evaluateDailyDdLockout(params: {
  hardLockEnabled: boolean;
  maxDailyDrawdownPct: number;
  ddUsedPct: number;
  lockedUtcDay: string | null;
  lockedAtPct: number | null;
  overrideUtcDay: string | null;
  utcDay: string;
}): DailyDdLockoutEval {
  const { hardLockEnabled, maxDailyDrawdownPct, ddUsedPct, lockedUtcDay, lockedAtPct, overrideUtcDay, utcDay } = params;
  if (!hardLockEnabled || maxDailyDrawdownPct <= 0) {
    return { locked: false, overridden: false, shouldLatch: false, effectiveDdPct: ddUsedPct, reason: null };
  }
  if (overrideUtcDay === utcDay) {
    return { locked: false, overridden: true, shouldLatch: false, effectiveDdPct: ddUsedPct, reason: null };
  }
  const alreadyLatched = lockedUtcDay === utcDay;
  const breachedNow = ddUsedPct >= maxDailyDrawdownPct;
  if (alreadyLatched || breachedNow) {
    const peakPct = Math.max(ddUsedPct, alreadyLatched && lockedAtPct !== null ? lockedAtPct : 0);
    const shouldLatch = !alreadyLatched || lockedAtPct === null || ddUsedPct > lockedAtPct + 0.05;
    return {
      locked: true,
      overridden: false,
      shouldLatch,
      effectiveDdPct: peakPct,
      reason: `Hard Daily DD Lockout active (${peakPct.toFixed(1)}% / ${maxDailyDrawdownPct.toFixed(1)}%). Execution locked until 00:00 UTC.`,
    };
  }
  return { locked: false, overridden: false, shouldLatch: false, effectiveDdPct: ddUsedPct, reason: null };
}

function loadPersisted(): PersistedDdLockout {
  const fallback: PersistedDdLockout = {
    hardLockEnabled: true,
    lockedUtcDay: null,
    lockedAtPct: null,
    overrideUtcDay: null,
  };
  try {
    const raw = globalThis.localStorage?.getItem(LS_KEY);
    if (!raw) return fallback;
    const p = JSON.parse(raw) as Partial<PersistedDdLockout>;
    return {
      hardLockEnabled: p.hardLockEnabled !== false,
      lockedUtcDay: typeof p.lockedUtcDay === 'string' ? p.lockedUtcDay : null,
      lockedAtPct: typeof p.lockedAtPct === 'number' && Number.isFinite(p.lockedAtPct) ? p.lockedAtPct : null,
      overrideUtcDay: typeof p.overrideUtcDay === 'string' ? p.overrideUtcDay : null,
    };
  } catch {
    return fallback;
  }
}

function savePersisted(next: PersistedDdLockout): void {
  try {
    globalThis.localStorage?.setItem(LS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
}

interface DdLockoutStore extends PersistedDdLockout {
  setHardLockEnabled: (enabled: boolean) => void;
  latchLockout: (utcDay: string, ddPct: number) => void;
  overrideForToday: (utcDay?: string) => void;
  relockToday: () => void;
  resetDailyState: () => void;
}

function commit(
  set: (partial: Partial<PersistedDdLockout>) => void,
  get: () => DdLockoutStore,
  patch: Partial<PersistedDdLockout>,
): void {
  const cur = get();
  const next: PersistedDdLockout = {
    hardLockEnabled: patch.hardLockEnabled ?? cur.hardLockEnabled,
    lockedUtcDay: patch.lockedUtcDay !== undefined ? patch.lockedUtcDay : cur.lockedUtcDay,
    lockedAtPct: patch.lockedAtPct !== undefined ? patch.lockedAtPct : cur.lockedAtPct,
    overrideUtcDay: patch.overrideUtcDay !== undefined ? patch.overrideUtcDay : cur.overrideUtcDay,
  };
  set(next);
  savePersisted(next);
}

export const useDdLockoutStore = create<DdLockoutStore>((set, get) => ({
  ...loadPersisted(),
  setHardLockEnabled: (hardLockEnabled) => commit(set, get, { hardLockEnabled }),
  latchLockout: (lockedUtcDay, ddPct) => commit(set, get, { lockedUtcDay, lockedAtPct: Number(ddPct.toFixed(2)) }),
  overrideForToday: (day) => commit(set, get, { overrideUtcDay: day ?? utcDayKey() }),
  relockToday: () => commit(set, get, { overrideUtcDay: null }),
  resetDailyState: () => commit(set, get, { lockedUtcDay: null, lockedAtPct: null, overrideUtcDay: null }),
}));

/** Computes live unrealized P&L across open MT5 positions using latest tickBus marks (falling back to equity - balance). */
export function computeFloatingPnlFromTicks(
  balance: number,
  equity: number | null,
  positions: readonly Position[],
): number {
  if (positions.length === 0) return equity !== null && balance > 0 ? equity - balance : 0;
  let total = 0;
  let pricedAny = false;
  for (const pos of positions) {
    const q = tickBus.getLatest(pos.symbol);
    if (!q) continue;
    const mark = pos.side === 'LONG' ? q.bid : q.ask;
    if (mark <= 0) continue;
    total += calculatePositionPnl(pos, mark, getSymbolSpec(pos.symbol));
    pricedAny = true;
  }
  if (pricedAny) return total;
  return equity !== null && balance > 0 ? equity - balance : 0;
}

/** Guard invoked synchronously inside submitOptimisticOrder (covers ticket clicks and Shift+B / Shift+S hotkeys). */
export function checkDailyDdLockoutGuard(
  balance: number,
  equity: number | null,
  realizedDayPnl: number,
  positions: readonly Position[],
  maxDailyDrawdownPct: number,
): { reason: string | null; ddPct: number; overridden: boolean } {
  const floatingPnl = computeFloatingPnlFromTicks(balance, equity, positions);
  const ddPct = computeLiveDailyDdPct({ balance, equity, realizedDayPnl, floatingPnl });
  const st = useDdLockoutStore.getState();
  const today = utcDayKey();
  const res = evaluateDailyDdLockout({
    hardLockEnabled: st.hardLockEnabled,
    maxDailyDrawdownPct,
    ddUsedPct: ddPct,
    lockedUtcDay: st.lockedUtcDay,
    lockedAtPct: st.lockedAtPct,
    overrideUtcDay: st.overrideUtcDay,
    utcDay: today,
  });
  if (res.shouldLatch) st.latchLockout(today, res.effectiveDdPct);
  return { reason: res.reason, ddPct, overridden: res.overridden };
}

export interface LiveDdLockoutSnapshot extends DailyDdLockoutEval {
  liveDdPct: number;
  maxDailyDrawdownPct: number;
  hardLockEnabled: boolean;
}

/** Reactive hook for OrderTicketCard and TradeGuardsCard that auto-latches when live DD hits the daily cap. */
export function useDailyDdLockout(): LiveDdLockoutSnapshot {
  const balance = useWorkspaceStore((s) => s.balance);
  const equity = useWorkspaceStore((s) => s.equity);
  const realizedDayPnl = useWorkspaceStore((s) => s.realizedDayPnl);
  const positions = useWorkspaceStore((s) => s.positions);
  const maxDailyDrawdownPct = useWorkspaceStore((s) => s.riskGuards.maxDailyDrawdownPct);
  const connected = useWorkspaceStore((s) => s.bridge.connected);
  const replayActive = useReplayStore((s) => s.status === 'active');

  const hardLockEnabled = useDdLockoutStore((s) => s.hardLockEnabled);
  const lockedUtcDay = useDdLockoutStore((s) => s.lockedUtcDay);
  const lockedAtPct = useDdLockoutStore((s) => s.lockedAtPct);
  const overrideUtcDay = useDdLockoutStore((s) => s.overrideUtcDay);
  const latchLockout = useDdLockoutStore((s) => s.latchLockout);

  const [, setTickPulse] = useState(0);
  const posKey = positions.map((p) => p.symbol).sort().join(',');

  useEffect(() => {
    if (positions.length === 0) return;
    let lastMs = 0;
    const unsubs = [...new Set(positions.map((p) => p.symbol))].map((sym) =>
      tickBus.subscribe(sym, () => {
        const now = Date.now();
        if (now - lastMs < 500) return;
        lastMs = now;
        setTickPulse((n) => (n + 1) % 100_000);
      }),
    );
    return () => { for (const u of unsubs) u(); };
  }, [posKey, positions.length]);

  const floatingPnl = computeFloatingPnlFromTicks(balance, equity, positions);
  const liveDdPct = computeLiveDailyDdPct({ balance, equity, realizedDayPnl, floatingPnl });
  const today = utcDayKey();
  const evaluated = evaluateDailyDdLockout({
    hardLockEnabled,
    maxDailyDrawdownPct,
    ddUsedPct: liveDdPct,
    lockedUtcDay,
    lockedAtPct,
    overrideUtcDay,
    utcDay: today,
  });

  useEffect(() => {
    if (connected && !replayActive && evaluated.shouldLatch) {
      latchLockout(today, evaluated.effectiveDdPct);
    }
  }, [connected, replayActive, evaluated.shouldLatch, evaluated.effectiveDdPct, today, latchLockout]);

  return { ...evaluated, liveDdPct, maxDailyDrawdownPct, hardLockEnabled };
}
