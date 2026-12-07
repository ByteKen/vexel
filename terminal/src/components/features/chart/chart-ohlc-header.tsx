import { useEffect, useMemo, useRef } from 'react';
import { Code2, SlidersHorizontal, X } from 'lucide-react';
import { SymbolIcon } from '@/components/shared/symbol-icon';
import { getSymbolSpec } from '@/constants/symbols';
import { tickBus } from '@/lib/market/tick-bus';
import { formatPrice, formatSignedPct } from '@/lib/risk/risk-utils';
import { useChartAppearanceStore } from '@/stores/chart-appearance-state';
import { useScriptStore } from '@/stores/script-state';
import { useWorkspaceStore } from '@/stores/workspace-state';

export interface HoveredBarSnapshot {
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

interface ChartOhlcHeaderProps {
  hoveredRef: React.MutableRefObject<HoveredBarSnapshot | null>;
  onHoverBinder: (fn: (snap: HoveredBarSnapshot | null) => void) => void;
}

export function ChartOhlcHeader({ onHoverBinder }: ChartOhlcHeaderProps) {
  const symbol = useWorkspaceStore((s) => s.symbol);
  const timeframe = useWorkspaceStore((s) => s.timeframe);
  const showEma = useWorkspaceStore((s) => s.showEma);
  const showVwap = useWorkspaceStore((s) => s.showVwap);
  const toggleEma = useWorkspaceStore((s) => s.toggleEma);
  const toggleVwap = useWorkspaceStore((s) => s.toggleVwap);
  const setBlotterTab = useWorkspaceStore((s) => s.setBlotterTab);
  const setBlotterHeight = useWorkspaceStore((s) => s.setBlotterHeight);
  const connected = useWorkspaceStore((s) => s.bridge.connected);
  const appearance = useChartAppearanceStore((s) => s.appearance);
  const scripts = useScriptStore((s) => s.scripts);
  const diagnostics = useScriptStore((s) => s.diagnostics);
  const toggleScriptEnabled = useScriptStore((s) => s.toggleScriptEnabled);
  const selectScript = useScriptStore((s) => s.selectScript);
  const requestOpenInputs = useScriptStore((s) => s.requestOpenInputs);
  const overlayScripts = useMemo(() => scripts.filter((s) => s.enabled && s.overlay), [scripts]);

  const openScriptPanel = (scriptId: string, withInputs: boolean) => {
    if (withInputs) requestOpenInputs(scriptId);
    else selectScript(scriptId);
    setBlotterTab('script');
    if (useWorkspaceStore.getState().blotterHeight < 268) setBlotterHeight(268);
  };

  const openRef = useRef<HTMLSpanElement>(null);
  const highRef = useRef<HTMLSpanElement>(null);
  const lowRef = useRef<HTMLSpanElement>(null);
  const closeRef = useRef<HTMLSpanElement>(null);
  const deltaRef = useRef<HTMLSpanElement>(null);
  const volRef = useRef<HTMLSpanElement>(null);
  const emaRef = useRef<HTMLSpanElement>(null);
  const vwapRef = useRef<HTMLSpanElement>(null);
  const isHoveringRef = useRef(false);

  const spec = getSymbolSpec(symbol);

  const writeOhlc = (bar: HoveredBarSnapshot) => {
    const bull = bar.close >= bar.open;
    const tone = bull ? appearance.bullBody : appearance.bearBody;
    const diff = bar.close - bar.open;
    const pct = bar.open > 0 ? (diff / bar.open) * 100 : 0;

    if (openRef.current) openRef.current.textContent = formatPrice(bar.open, spec.precision);
    if (highRef.current) highRef.current.textContent = formatPrice(bar.high, spec.precision);
    if (lowRef.current) lowRef.current.textContent = formatPrice(bar.low, spec.precision);
    if (closeRef.current) {
      closeRef.current.textContent = formatPrice(bar.close, spec.precision);
      closeRef.current.style.color = tone;
    }
    if (deltaRef.current) {
      deltaRef.current.textContent = `${diff >= 0 ? '+' : ''}${diff.toFixed(spec.precision)} (${formatSignedPct(pct)})`;
      deltaRef.current.style.color = tone;
    }
    if (volRef.current) {
      volRef.current.textContent =
        bar.volume >= 1000 ? `${(bar.volume / 1000).toFixed(2)}K` : `${bar.volume}`;
    }
  };

  useEffect(() => {
    onHoverBinder((snap) => {
      if (snap) {
        isHoveringRef.current = true;
        writeOhlc(snap);
      } else {
        isHoveringRef.current = false;
        const latest = tickBus.getLatest(symbol);
        if (latest) writeOhlc(latest.bar);
      }
    });
  });

  useEffect(() => {
    const clear = () => {
      for (const r of [openRef, highRef, lowRef, closeRef, deltaRef, volRef, emaRef, vwapRef]) {
        if (r.current) r.current.textContent = '—';
      }
    };
    if (!tickBus.getLatest(symbol)) clear();
    return tickBus.subscribe(symbol, (quote) => {
      if (!isHoveringRef.current) writeOhlc(quote.bar);
      if (emaRef.current) emaRef.current.textContent = formatPrice(quote.ema21, spec.precision);
      if (vwapRef.current) vwapRef.current.textContent = formatPrice(quote.vwap, spec.precision);
    });
  }, [
    symbol,
    spec.precision,
    appearance.bullBody,
    appearance.bearBody,
    appearance.showOhlc,
    appearance.showOhlcVolume,
    appearance.showIndicatorValues,
  ]);

  return (
    <div className="pointer-events-none flex w-full flex-col gap-0.5 px-3 pt-2">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11.5px]">
        <span className="inline-flex items-center gap-1.5">
          <SymbolIcon symbol={spec.code} size="xs" />
          <span className="font-semibold text-ink">{spec.code}</span>
        </span>
        <span className="text-ink-muted">·</span>
        <span className="font-num text-ink-secondary">{timeframe}</span>
        <span className="text-ink-muted">·</span>
        <span className="text-[10.5px] text-ink-muted">
          {connected ? 'MT5 Raw' : 'MT5 Offline'}
        </span>

        {(appearance.showOhlc || appearance.showOhlcVolume) && (
          <div className="flex items-center gap-1.5 font-num text-[11px] text-ink-secondary">
            {appearance.showOhlc && (
              <>
                <OhlcCell label="O" refObj={openRef} />
                <OhlcCell label="H" refObj={highRef} />
                <OhlcCell label="L" refObj={lowRef} />
                <OhlcCell label="C" refObj={closeRef} />
                <span ref={deltaRef} className="text-bull-bright" />
              </>
            )}
            {appearance.showOhlcVolume && (
              <span className="text-ink-muted">
                Vol <span ref={volRef} className="text-ink-secondary" />
              </span>
            )}
          </div>
        )}
      </div>

      {appearance.showIndicatorValues && (showEma || showVwap || overlayScripts.length > 0) && (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-num text-[10.5px]">
          {showEma && (
            <span className="group pointer-events-auto inline-flex items-center gap-1 rounded-[3px] px-1 -mx-1 transition-colors hover:bg-elevated/85">
              <span className="text-ink-muted">EMA 21</span>
              <span ref={emaRef} className="text-accent-bright" />
              <button
                type="button"
                title="Hide EMA 21"
                onClick={toggleEma}
                className="ml-0.5 hidden h-3.5 w-3.5 items-center justify-center rounded-[2px] text-ink-muted hover:bg-white/10 hover:text-ink group-hover:inline-flex cursor-pointer"
              >
                <X className="h-2.5 w-2.5" />
              </button>
            </span>
          )}
          {showVwap && (
            <span className="group pointer-events-auto inline-flex items-center gap-1 rounded-[3px] px-1 transition-colors hover:bg-elevated/85">
              <span className="text-ink-muted">VWAP</span>
              <span ref={vwapRef} className="text-accent-ice" />
              <button
                type="button"
                title="Hide VWAP"
                onClick={toggleVwap}
                className="ml-0.5 hidden h-3.5 w-3.5 items-center justify-center rounded-[2px] text-ink-muted hover:bg-white/10 hover:text-ink group-hover:inline-flex cursor-pointer"
              >
                <X className="h-2.5 w-2.5" />
              </button>
            </span>
          )}
          {overlayScripts.map((scr) => {
            const diag = diagnostics[scr.id];
            const hasErr = Boolean(diag && !diag.ok);
            const label = diag?.ok && diag.shortTitle ? diag.shortTitle : scr.name;
            return (
              <span
                key={scr.id}
                className="group pointer-events-auto inline-flex items-center gap-1 rounded-[3px] px-1 transition-colors hover:bg-elevated/85"
              >
                <span className={hasErr ? 'text-bear-bright' : 'text-ink-muted'}>{label}</span>
                {diag?.isStrategy && !hasErr && (
                  <span title="Read-only simulated signals" className="rounded-[2px] border border-amber-500/40 bg-amber-500/10 px-1 text-[8px] font-semibold text-amber-300">SIM</span>
                )}
                {hasErr && <span className="text-[9.5px] text-bear-bright">err</span>}
                <span className="ml-0.5 hidden items-center gap-0.5 group-hover:inline-flex">
                  <button
                    type="button"
                    title="Script inputs"
                    onClick={() => openScriptPanel(scr.id, true)}
                    className="flex h-3.5 w-3.5 items-center justify-center rounded-[2px] text-ink-muted hover:bg-white/10 hover:text-ink cursor-pointer"
                  >
                    <SlidersHorizontal className="h-2.5 w-2.5" />
                  </button>
                  <button
                    type="button"
                    title="Edit script"
                    onClick={() => openScriptPanel(scr.id, false)}
                    className="flex h-3.5 w-3.5 items-center justify-center rounded-[2px] text-ink-muted hover:bg-white/10 hover:text-ink cursor-pointer"
                  >
                    <Code2 className="h-2.5 w-2.5" />
                  </button>
                  <button
                    type="button"
                    title={`Hide ${label}`}
                    onClick={() => toggleScriptEnabled(scr.id)}
                    className="flex h-3.5 w-3.5 items-center justify-center rounded-[2px] text-ink-muted hover:bg-white/10 hover:text-ink cursor-pointer"
                  >
                    <X className="h-2.5 w-2.5" />
                  </button>
                </span>
              </span>
            );
          })}
        </div>
      )}
    </div>
  );
}

function OhlcCell({ label, refObj }: { label: string; refObj: React.RefObject<HTMLSpanElement | null> }) {
  return (
    <span>
      <span className="text-ink-muted">{label} </span>
      <span ref={refObj} className="text-ink" />
    </span>
  );
}
