import { getSymbolSpec } from '@/constants/symbols';
import { getMarketDataset } from '@/hooks/use-market-stream';
import { normalizeImpact, parseEventTimeMs, symbolCurrencies } from '@/lib/history/economic-calendar-utils';
import { getLatestBuiltinReadout } from '@/lib/market/indicator-settings-utils';
import { useAlertStore } from '@/stores/alert-state';
import { useBacktestStore } from '@/stores/backtest-state';
import { useDrawingStore } from '@/stores/drawing-state';
import { useEconomicCalendarStore } from '@/stores/economic-calendar-state';
import { useIndicatorSettingsStore } from '@/stores/indicator-settings-state';
import { getEffectiveChartBars, useReplayStore } from '@/stores/replay-state';
import { useScriptStore } from '@/stores/script-state';
import { useWorkspaceStore } from '@/stores/workspace-state';

/** Builds a compact, grounded snapshot of everything currently visible on the user's Vexel chart. */
export function buildActiveChartContextSummary(): string {
  const ws = useWorkspaceStore.getState();
  const ind = useIndicatorSettingsStore.getState();
  const readout = getLatestBuiltinReadout();
  const scripts = useScriptStore.getState();
  const drawings = useDrawingStore.getState().drawings;
  const alerts = useAlertStore.getState().alerts;
  const replay = useReplayStore.getState();
  const backtest = useBacktestStore.getState();

  const spec = getSymbolSpec(ws.symbol);
  const prec = spec.precision;
  const liveBars = getMarketDataset(ws.symbol, ws.timeframe).bars;
  const effBars = getEffectiveChartBars(ws.symbol, ws.timeframe, liveBars);
  const lastBar = effBars[effBars.length - 1];

  const lines: string[] = [];
  lines.push(`- Symbol: ${ws.symbol} (${spec.name}, category=${spec.category}, precision=${prec}, pipSize=${spec.pipSize})`);
  lines.push(`- Timeframe: ${ws.timeframe} | Loaded bars: ${effBars.length} | MT5 bridge: ${ws.bridge.connected ? `connected (${ws.bridge.serverName || 'broker'})` : 'disconnected'}`);

  if (lastBar) {
    const dt = new Date(lastBar.time * 1000).toISOString().replace(/\.\d{3}Z$/, 'Z');
    lines.push(
      `- Latest chart candle (${dt}): O=${lastBar.open.toFixed(prec)} H=${lastBar.high.toFixed(prec)} L=${lastBar.low.toFixed(prec)} C=${lastBar.close.toFixed(prec)} V=${lastBar.volume}`,
    );
  }

  // Active built-in overlays
  const overlays: string[] = [];
  if (ws.showEma && !ind.ema.hidden) {
    overlays.push(`EMA(${ind.ema.length}, ${ind.ema.source})${readout.ema !== null ? `=${readout.ema.toFixed(prec)}` : ''}`);
  }
  if (ws.showVwap && !ind.vwap.hidden) {
    overlays.push(`VWAP(${ind.vwap.anchor})${readout.vwap !== null ? `=${readout.vwap.toFixed(prec)}` : ''}`);
  }
  if (ws.showVolume && !ind.volume.hidden) overlays.push('Volume');
  lines.push(`- Built-in overlays: ${overlays.length > 0 ? overlays.join(', ') : 'none'}`);

  // Enabled Pine scripts
  const activeScripts = scripts.scripts.filter((s) => s.enabled);
  if (activeScripts.length > 0) {
    const desc = activeScripts.map((s) => {
      const diag = scripts.diagnostics[s.id];
      const kind = diag?.isStrategy ? 'Strategy' : s.overlay ? 'Overlay' : 'Sub-pane';
      const detail = diag?.ok
        ? diag.isStrategy ? `${diag.signalCount ?? 0} signals` : `${diag.plotCount} plots`
        : diag?.error ? `error: ${diag.error.message}` : 'loaded';
      return `${s.name} [${kind}, ${detail}]`;
    });
    lines.push(`- Active Pine scripts: ${desc.join('; ')}`);
  }

  // Drawings & alerts on active symbol
  const symDrawings = drawings.filter((d) => d.symbol === ws.symbol);
  const pinnedDrawings = symDrawings.filter((d) => d.pinnedToAgent);
  const symAlerts = alerts.filter((a) => a.symbol === ws.symbol && a.enabled);
  lines.push(`- Drawings on ${ws.symbol}: ${symDrawings.length} total (${pinnedDrawings.length} pinned to agent) | Active alerts: ${symAlerts.length}`);

  // Open positions & pending orders
  const symPos = ws.positions.filter((p) => p.symbol === ws.symbol);
  const symPend = ws.pendingOrders.filter((o) => o.symbol === ws.symbol);
  if (symPos.length > 0 || symPend.length > 0) {
    const posStr = symPos
      .map((p) => `${p.side} ${p.lots} @ ${p.entry.toFixed(prec)} (SL=${p.sl > 0 ? p.sl.toFixed(prec) : 'none'}, TP=${p.tp > 0 ? p.tp.toFixed(prec) : 'none'})`)
      .join('; ');
    lines.push(`- Live MT5 on ${ws.symbol}: ${symPos.length} open [${posStr || 'none'}], ${symPend.length} pending`);
  }

  // Bar Replay simulation state
  if (replay.status === 'active' && replay.sourceBars.length > 0) {
    const cur = replay.sourceBars[replay.cursorIndex];
    const dt = cur ? new Date(cur.time * 1000).toISOString().replace(/\.\d{3}Z$/, 'Z') : '';
    lines.push(
      `- BAR REPLAY ACTIVE (${replay.sourceLabel}): bar ${replay.cursorIndex + 1}/${replay.sourceBars.length} @ ${dt} | Paper Equity=$${replay.paper.equity.toFixed(2)}, Open paper pos=${replay.paper.positions.length}, Closed paper trades=${replay.paper.closedTrades.length}`,
    );
  }

  // Latest Strategy Tester report on active symbol
  const rep = backtest.report;
  if (rep && !rep.error && rep.symbol === ws.symbol) {
    const m = rep.metrics;
    lines.push(
      `- Latest Strategy Tester (${rep.scriptName} on ${rep.timeframe}, ${rep.evaluatedBars} bars): ${m.totalTrades} trades, WinRate=${m.winRatePct}%, Net=${m.netProfit >= 0 ? '+' : ''}$${m.netProfit.toFixed(2)}, PF=${m.profitFactor}, MaxDD=${m.maxDrawdownPct}%`,
    );
  }

  // Upcoming weekly MT5 economic calendar (this + next week)
  const calLine = buildUpcomingCalendarLine(ws.symbol);
  if (calLine) lines.push(calLine);

  return lines.join('\n');
}

function buildUpcomingCalendarLine(symbol: string, nowMs = Date.now()): string | null {
  const { weeks } = useEconomicCalendarStore.getState();
  const combined = [...weeks.this.events, ...weeks.next.events];
  if (combined.length === 0) return null;

  const targetCcy = symbolCurrencies(symbol);
  const cutoffStart = nowMs - 2 * 3_600_000;
  const cutoffEnd = nowMs + 10 * 86_400_000;
  const seen = new Set<string>();

  const upcoming = combined
    .map((ev) => ({ ev, ms: parseEventTimeMs(ev.date), impact: normalizeImpact(ev.impact) }))
    .filter((x): x is { ev: (typeof combined)[number]; ms: number; impact: ReturnType<typeof normalizeImpact> } => {
      if (x.ms === null || x.ms < cutoffStart || x.ms > cutoffEnd) return false;
      if (x.impact !== 'high' && x.impact !== 'medium') return false;
      const key = `${x.ev.date}|${x.ev.country}|${x.ev.title}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => a.ms - b.ms);

  const relevant = targetCcy.length > 0
    ? upcoming.filter((x) => targetCcy.includes(x.ev.country.toUpperCase()))
    : upcoming;
  const highRelevant = relevant.filter((x) => x.impact === 'high');
  const picked = (
    highRelevant.length >= 3 ? highRelevant : relevant.length > 0 ? relevant : upcoming.filter((x) => x.impact === 'high')
  ).slice(0, 8);
  if (picked.length === 0) return null;

  const scope = targetCcy.length > 0 && relevant.length > 0 ? targetCcy.join('/') : 'Major';
  const items = picked.map(({ ev, ms, impact }) => {
    const dt = `${new Date(ms).toISOString().slice(0, 16).replace('T', ' ')}Z`;
    const meta = [ev.forecast ? `fcst ${ev.forecast}` : '', ev.previous ? `prev ${ev.previous}` : ''].filter(Boolean).join(', ');
    return `${dt} ${ev.country} [${impact.toUpperCase()}] ${ev.title}${meta ? ` (${meta})` : ''}`;
  });
  return `- Upcoming MT5 economic calendar (${scope}, next 10d): ${items.join('; ')}`;
}
