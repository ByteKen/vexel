import { useEffect, useRef } from 'react';
import { SymbolIcon } from '@/components/shared/symbol-icon';
import { getSymbolSpec } from '@/constants/symbols';
import { tickBus } from '@/lib/market/tick-bus';
import { formatPrice, formatSignedPct } from '@/lib/risk/risk-utils';
import { useChartAppearanceStore } from '@/stores/chart-appearance-state';
import { useReplayStore } from '@/stores/replay-state';
import { useWorkspaceStore } from '@/stores/workspace-state';
import { ChartIndicatorLegend } from './chart-indicator-legend';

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
  const connected = useWorkspaceStore((s) => s.bridge.connected);
  const appearance = useChartAppearanceStore((s) => s.appearance);
  const replayStatus = useReplayStore((s) => s.status);
  const replaySourceLabel = useReplayStore((s) => s.sourceLabel);
  const replayCursor = useReplayStore((s) => s.cursorIndex);
  const replayBars = useReplayStore((s) => s.sourceBars);
  const replayActive = replayStatus === 'active' && replayBars.length > 0;

  const openRef = useRef<HTMLSpanElement>(null);
  const highRef = useRef<HTMLSpanElement>(null);
  const lowRef = useRef<HTMLSpanElement>(null);
  const closeRef = useRef<HTMLSpanElement>(null);
  const deltaRef = useRef<HTMLSpanElement>(null);
  const volRef = useRef<HTMLSpanElement>(null);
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
        const st = useReplayStore.getState();
        if (st.status === 'active' && st.sourceBars[st.cursorIndex]) {
          writeOhlc(st.sourceBars[st.cursorIndex]);
        } else {
          const latest = tickBus.getLatest(symbol);
          if (latest) writeOhlc(latest.bar);
        }
      }
    });
  });

  useEffect(() => {
    if (replayActive && !isHoveringRef.current && replayBars[replayCursor]) {
      writeOhlc(replayBars[replayCursor]);
    }
  }, [replayActive, replayCursor, replayBars, spec.precision, appearance.bullBody, appearance.bearBody]);

  useEffect(() => {
    const clear = () => {
      for (const r of [openRef, highRef, lowRef, closeRef, deltaRef, volRef]) {
        if (r.current) r.current.textContent = '—';
      }
    };
    if (!replayActive && !tickBus.getLatest(symbol)) clear();
    return tickBus.subscribe(symbol, (quote) => {
      if (useReplayStore.getState().status === 'active') return;
      if (!isHoveringRef.current) writeOhlc(quote.bar);
    });
  }, [symbol, replayActive, spec.precision, appearance.bullBody, appearance.bearBody, appearance.showOhlc, appearance.showOhlcVolume]);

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
        {replayActive ? (
          <span className="rounded-[3px] border border-amber-500/60 bg-amber-500/15 px-1.5 py-0.2 font-num text-[9.5px] font-semibold uppercase tracking-[0.04em] text-amber-300">
            REPLAY · {replaySourceLabel}
          </span>
        ) : (
          <span className="text-[10.5px] text-ink-muted">
            {connected ? 'MT5 Raw' : 'MT5 Offline'}
          </span>
        )}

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

      {appearance.showIndicatorValues && <ChartIndicatorLegend />}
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
