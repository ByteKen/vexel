import { useEffect, useState, useSyncExternalStore } from 'react';
import { getSymbolSpec } from '@/constants/symbols';
import { getMarketDataset, subscribeMarketDataset } from '@/hooks/use-market-stream';
import { getDataWindowSnapshot, subscribeDataWindow } from '@/lib/market/chart-data-window-bus';
import { getBrokerOffsetSec } from '@/lib/market/chart-time-utils';
import { createDefaultScriptUiPrefs } from '@/lib/market/indicator-settings-utils';
import { tickBus } from '@/lib/market/tick-bus';
import { formatPrice } from '@/lib/risk/risk-utils';
import { resolveActiveChartTimezone, useChartAppearanceStore } from '@/stores/chart-appearance-state';
import { useIndicatorSettingsStore } from '@/stores/indicator-settings-state';
import { getEffectiveChartBars, useReplayStore } from '@/stores/replay-state';
import { useScriptStore } from '@/stores/script-state';
import { useWorkspaceStore } from '@/stores/workspace-state';
import { computeDataWindowBarMetrics, formatDataWindowDateTime } from './object-tree-utils';
import type { Bar, Quote } from '@/lib/market/market.types';

export function DataWindowView() {
  const symbol = useWorkspaceStore((s) => s.symbol);
  const timeframe = useWorkspaceStore((s) => s.timeframe);
  const showEma = useWorkspaceStore((s) => s.showEma);
  const showVwap = useWorkspaceStore((s) => s.showVwap);
  const showVolume = useWorkspaceStore((s) => s.showVolume);
  const appearance = useChartAppearanceStore((s) => s.appearance);

  const emaCfg = useIndicatorSettingsStore((s) => s.ema);
  const vwapCfg = useIndicatorSettingsStore((s) => s.vwap);
  const volCfg = useIndicatorSettingsStore((s) => s.volume);
  const scriptPrefs = useIndicatorSettingsStore((s) => s.scriptPrefs);

  const scripts = useScriptStore((s) => s.scripts);
  const diagnostics = useScriptStore((s) => s.diagnostics);
  const replayStatus = useReplayStore((s) => s.status);
  const replayCursor = useReplayStore((s) => s.cursorIndex);
  const replayBars = useReplayStore((s) => s.sourceBars);
  const replayActive = replayStatus === 'active' && replayBars.length > 0;

  const snap = useSyncExternalStore(subscribeDataWindow, getDataWindowSnapshot, getDataWindowSnapshot);
  const [liveQuote, setLiveQuote] = useState<Quote | null>(() => tickBus.getLatest(symbol) ?? null);
  const [fallbackBar, setFallbackBar] = useState<Bar | null>(() => {
    const bars = getEffectiveChartBars(symbol, timeframe, getMarketDataset(symbol, timeframe).bars);
    return bars[bars.length - 1] ?? null;
  });

  useEffect(() => {
    setLiveQuote(tickBus.getLatest(symbol) ?? null);
    const readLast = () => {
      const bars = getEffectiveChartBars(symbol, timeframe, getMarketDataset(symbol, timeframe).bars);
      setFallbackBar(bars[bars.length - 1] ?? null);
    };
    readLast();
    const unsubDs = subscribeMarketDataset(symbol, timeframe, (ds) => {
      if (useReplayStore.getState().status === 'active') return;
      setFallbackBar(ds.bars[ds.bars.length - 1] ?? null);
    });
    const unsubTick = tickBus.subscribe(symbol, (q) => {
      setLiveQuote(q);
      if (useReplayStore.getState().status !== 'active') setFallbackBar(q.bar);
    });
    return () => { unsubDs(); unsubTick(); };
  }, [symbol, timeframe]);

  const spec = getSymbolSpec(symbol);
  const replayBar = replayActive ? (replayBars[replayCursor] ?? null) : null;
  const isHovered = snap.hoveredBar !== null;
  const activeBar = snap.hoveredBar ?? replayBar ?? fallbackBar;
  const tz = resolveActiveChartTimezone(getBrokerOffsetSec());
  const dt = activeBar ? formatDataWindowDateTime(activeBar.time, tz.offsetMin) : { date: '—', time: '—' };
  const metrics = activeBar ? computeDataWindowBarMetrics(activeBar, spec.precision, spec.pipSize) : null;

  const barTime = activeBar?.time ?? null;
  const emaVal = barTime !== null ? (snap.emaByTime.get(barTime) ?? null) : null;
  const vwapVal = barTime !== null ? (snap.vwapByTime.get(barTime) ?? null) : null;
  const activeScripts = scripts.filter((s) => s.enabled && !(scriptPrefs[s.id]?.hidden));
  const hasBuiltins = (showEma && !emaCfg.hidden) || (showVwap && !vwapCfg.hidden) || (showVolume && !volCfg.hidden);
  const toneColor = metrics ? (metrics.isBull ? appearance.bullBody : appearance.bearBody) : undefined;

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-3 py-2.5 text-[12px]">
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="truncate font-semibold text-[#f0f1f6]">
          {spec.code} <span className="font-normal text-[#8a8e9c]">· {timeframe}</span>
        </span>
        <span className="shrink-0 rounded-[4px] border border-white/[0.1] bg-white/[0.04] px-1.5 py-0.5 font-num text-[9.5px] uppercase tracking-[0.06em] text-[#9ea2b2]">
          {isHovered ? 'Crosshair' : replayActive ? 'Replay' : 'Live'}
        </span>
      </div>

      <DataSection>
        <DataRow label="Date" value={dt.date} />
        <DataRow label={`Time (${tz.label})`} value={dt.time} />
      </DataSection>

      <DataSection title="Candle">
        <DataRow label="Open" value={metrics?.open ?? '—'} />
        <DataRow label="High" value={metrics?.high ?? '—'} />
        <DataRow label="Low" value={metrics?.low ?? '—'} />
        <DataRow label="Close" value={metrics?.close ?? '—'} valueColor={toneColor} strong />
        <DataRow
          label="Change"
          value={metrics ? `${metrics.change} (${metrics.changePct})` : '—'}
          valueColor={toneColor}
        />
        <DataRow label="Range" value={metrics ? `${metrics.range} · ${metrics.rangePips}` : '—'} />
        <DataRow label="Volume" value={metrics?.volume ?? '—'} />
      </DataSection>

      {hasBuiltins && (
        <DataSection title="Indicators">
          {showEma && !emaCfg.hidden && (
            <DataRow
              label={`EMA (${emaCfg.length})`}
              value={emaVal !== null ? formatPrice(emaVal, spec.precision) : '—'}
              dotColor={emaCfg.color}
            />
          )}
          {showVwap && !vwapCfg.hidden && (
            <DataRow
              label={`VWAP (${vwapCfg.anchor === 'weekly' ? 'W' : 'S'})`}
              value={vwapVal !== null ? formatPrice(vwapVal, spec.precision) : '—'}
              dotColor={vwapCfg.color}
            />
          )}
          {showVolume && !volCfg.hidden && (
            <DataRow
              label="Volume"
              value={metrics?.volume ?? '—'}
              dotColor={metrics?.isBull ? volCfg.upColor : volCfg.downColor}
            />
          )}
        </DataSection>
      )}

      {activeScripts.map((scr) => {
        const prefs = scriptPrefs[scr.id] ?? createDefaultScriptUiPrefs();
        const diag = diagnostics[scr.id];
        const plots = snap.scriptPlots[scr.id] ?? [];
        const visiblePlots = plots.filter((p) => (prefs.plotStyles[p.id]?.visible ?? true));
        if (visiblePlots.length === 0) return null;
        return (
          <DataSection key={scr.id} title={diag?.ok && diag.shortTitle ? diag.shortTitle : scr.name}>
            {visiblePlots.map((pl) => {
              const rawVal = barTime !== null && pl.byTime.has(barTime) ? pl.byTime.get(barTime)! : pl.lastValue;
              const col = prefs.plotStyles[pl.id]?.color ?? pl.color;
              const prec = diag?.overlay === false ? 2 : spec.precision;
              return (
                <DataRow
                  key={pl.id}
                  label={pl.title || pl.id}
                  value={rawVal !== null ? formatPrice(rawVal, prec) : '—'}
                  dotColor={col}
                />
              );
            })}
          </DataSection>
        );
      })}

      {!replayActive && liveQuote && (
        <DataSection title="Live Quote">
          <DataRow label="Bid" value={formatPrice(liveQuote.bid, spec.precision)} />
          <DataRow label="Ask" value={formatPrice(liveQuote.ask, spec.precision)} />
          <DataRow label="Spread" value={`${liveQuote.spreadPips.toFixed(1)}p`} />
        </DataSection>
      )}
    </div>
  );
}

function DataSection({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <div className="border-t border-white/[0.06] py-2 first:border-t-0 first:pt-0">
      {title && (
        <div className="mb-1 text-[10px] font-semibold uppercase tracking-[0.07em] text-[#7c808e]">
          {title}
        </div>
      )}
      <div className="flex flex-col gap-0.5">{children}</div>
    </div>
  );
}

function DataRow({
  label, value, valueColor, dotColor, strong = false,
}: {
  label: string; value: string; valueColor?: string; dotColor?: string; strong?: boolean;
}) {
  return (
    <div className="flex h-[24px] items-center justify-between gap-2 rounded-[4px] px-1 hover:bg-white/[0.03]">
      <span className="flex min-w-0 items-center gap-1.5 text-[11.5px] text-[#9498a6]">
        {dotColor && <span aria-hidden="true" style={{ backgroundColor: dotColor }} className="h-1.5 w-1.5 shrink-0 rounded-full" />}
        <span className="truncate">{label}</span>
      </span>
      <span
        style={valueColor ? { color: valueColor } : undefined}
        className={strong ? 'shrink-0 font-num text-[11.5px] font-semibold text-white' : 'shrink-0 font-num text-[11.5px] text-[#e2e4ec]'}
      >
        {value}
      </span>
    </div>
  );
}
