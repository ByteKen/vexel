import { useEffect, useState } from 'react';
import { ArrowRight, Loader2, X } from 'lucide-react';
import { motion } from 'motion/react';
import { extractErrorMessage, mt5Client } from '@/lib/bridge/mt5-client';
import { tickBus } from '@/lib/market/tick-bus';
import { calculatePositionPnl, formatPrice, formatSignedMoney } from '@/lib/risk/risk-utils';
import { cn } from '@/lib/utils';
import { useReplayStore } from '@/stores/replay-state';
import { useWorkspaceStore } from '@/stores/workspace-state';
import { computeSpawnPrice, usePositionBarStore, validateDraftProtection } from './position-bar-state';
import type { IChartApi } from 'lightweight-charts';
import type { Position, SymbolSpec } from '@/lib/market/market.types';

interface PositionChartBarViewProps {
  position: Position;
  spec: SymbolSpec;
  chart: IChartApi | null;
}

export function PositionChartBarView({ position, spec, chart }: PositionChartBarViewProps) {
  const requireConfirmation = useWorkspaceStore((s) => s.riskGuards.requireConfirmation);
  const replayActive = useReplayStore((s) => s.status === 'active');
  const replayCursor = useReplayStore((s) => s.cursorIndex);
  const replaySourceBars = useReplayStore((s) => s.sourceBars);
  const replaySpread = useReplayStore((s) => s.config.spreadPips);
  const closing = useWorkspaceStore((s) => s.closingPositionIds.includes(position.id));
  const closePosition = useWorkspaceStore((s) => s.closePosition);
  const appendBridgeLog = useWorkspaceStore((s) => s.appendBridgeLog);

  const draftSl = usePositionBarStore((s) => s.draftSl);
  const draftTp = usePositionBarStore((s) => s.draftTp);
  const saving = usePositionBarStore((s) => s.saving);
  const error = usePositionBarStore((s) => s.error);
  const setDraftField = usePositionBarStore((s) => s.setDraftField);
  const resetDraft = usePositionBarStore((s) => s.resetDraft);
  const clear = usePositionBarStore((s) => s.clear);
  const setSaving = usePositionBarStore((s) => s.setSaving);
  const setError = usePositionBarStore((s) => s.setError);

  const [confirmClose, setConfirmClose] = useState(false);
  const [quote, setQuote] = useState(() => {
    const q = tickBus.getLatest(position.symbol);
    return q ? { bid: q.bid, ask: q.ask } : null;
  });

  useEffect(() => {
    setConfirmClose(false);
    if (replayActive) {
      const bar = replaySourceBars[replayCursor];
      if (bar) {
        const half = (replaySpread * spec.pipSize) / 2;
        setQuote({ bid: bar.close - half, ask: bar.close + half });
      }
      return;
    }
    return tickBus.subscribe(position.symbol, (q) => setQuote({ bid: q.bid, ask: q.ask }));
  }, [position.id, position.symbol, replayActive, replayCursor, replaySourceBars, replaySpread, spec.pipSize]);

  useEffect(() => {
    if (!confirmClose) return;
    const id = window.setTimeout(() => setConfirmClose(false), 3500);
    return () => window.clearTimeout(id);
  }, [confirmClose]);

  const effectiveSl = draftSl !== null ? draftSl : position.sl;
  const effectiveTp = draftTp !== null ? draftTp : position.tp;
  const eps = Math.pow(10, -(spec.precision + 1));
  const slDirty = draftSl !== null && Math.abs(draftSl - position.sl) > eps;
  const tpDirty = draftTp !== null && Math.abs(draftTp - position.tp) > eps;
  const dirty = slDirty || tpDirty;

  const mark = quote ? (position.side === 'LONG' ? quote.bid : quote.ask) : position.entry;
  const livePnl = calculatePositionPnl(position, mark, spec);
  const inProfit = position.side === 'LONG' ? mark > position.entry + spec.pipSize : mark < position.entry - spec.pipSize;
  const validationErr = dirty ? validateDraftProtection(position, effectiveSl, effectiveTp, quote) : null;
  const sideWord = position.side === 'LONG' ? 'BUY' : 'SELL';

  const readRange = () => {
    try { return chart?.priceScale('right').getVisibleRange() ?? null; } catch { return null; }
  };

  const toggleLine = (field: 'sl' | 'tp') => {
    const activeVal = field === 'sl' ? effectiveSl : effectiveTp;
    if (activeVal > 0) {
      setDraftField(field, 0);
    } else {
      const spawned = computeSpawnPrice(position, field, readRange(), quote, spec);
      setDraftField(field, spawned);
    }
  };

  const handleApply = async () => {
    if (!dirty || validationErr || saving) return;
    if (replayActive) {
      useReplayStore.getState().modifyPaperPosition(position.id, effectiveSl, effectiveTp);
      resetDraft();
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await mt5Client.modifyPosition(position.id, effectiveSl, effectiveTp);
      useWorkspaceStore.setState((s) => ({
        positions: s.positions.map((p) => (p.id === position.id ? { ...p, sl: effectiveSl, tp: effectiveTp } : p)),
      }));
      const slTxt = effectiveSl > 0 ? formatPrice(effectiveSl, spec.precision) : 'OFF';
      const tpTxt = effectiveTp > 0 ? formatPrice(effectiveTp, spec.precision) : 'OFF';
      appendBridgeLog('INFO', `Modified ${position.symbol} #${position.id} · SL ${slTxt} · TP ${tpTxt}`);
      resetDraft();
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleClose = () => {
    if (closing) return;
    if (requireConfirmation && !confirmClose) { setConfirmClose(true); return; }
    setConfirmClose(false);
    if (replayActive) {
      useReplayStore.getState().closePaperPosition(position.id, 1);
      clear();
      return;
    }
    closePosition(position.id, mark, 1);
  };

  const statusLine = error ?? validationErr ?? (dirty ? 'Drag SL / TP line on chart, then press → to apply' : null);

  return (
    <motion.div
      initial={{ opacity: 0, y: 8, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 8, scale: 0.98 }}
      transition={{ duration: 0.14 }}
      onPointerDown={(e) => e.stopPropagation()}
      className="pointer-events-auto absolute bottom-10 left-1/2 z-30 flex -translate-x-1/2 flex-col items-center gap-1.5 select-none"
    >
      {statusLine && (
        <div
          className={cn(
            'rounded-[4px] border bg-black/95 px-2.5 py-0.5 font-num text-[10px] shadow-lg whitespace-nowrap',
            error || validationErr ? 'border-bear/70 text-bear-bright' : 'border-line-focus text-ink-secondary',
          )}
        >
          {statusLine}
        </div>
      )}

      <div className="flex items-center gap-2 rounded-full border border-[#343434] bg-[#0a0a0a]/96 px-2.5 py-1.5 shadow-[0_14px_38px_rgba(0,0,0,0.9)] backdrop-blur-md">
        <button
          type="button"
          disabled={closing}
          onClick={handleClose}
          className={cn(
            'inline-flex h-[32px] items-center gap-1.5 rounded-full border px-3.5 font-num text-[11px] font-semibold tracking-[0.03em] transition-colors whitespace-nowrap disabled:opacity-50 cursor-pointer',
            confirmClose
              ? 'border-bear bg-bear text-white'
              : 'border-[#c9973b]/70 bg-[#c9973b]/12 text-[#f0c56d] hover:bg-[#c9973b]/22',
          )}
        >
          <span>{closing ? 'CLOSING…' : confirmClose ? `CONFIRM CLOSE ${position.lots.toFixed(2)}` : `${replayActive ? 'SIM ' : ''}CLOSE ${sideWord} ${position.lots.toFixed(2)}`}</span>
          <span className={cn('text-[10.5px]', confirmClose ? 'text-white/90' : livePnl >= 0 ? 'text-bull-bright' : 'text-bear-bright')}>
            {formatSignedMoney(livePnl)}
          </span>
        </button>

        <span className="hidden sm:inline font-num text-[10px] text-ink-muted whitespace-nowrap">
          @ {formatPrice(position.entry, spec.precision)}
        </span>

        {inProfit && (
          <button
            type="button"
            title="Stage Stop Loss at breakeven (entry price)"
            onClick={() => setDraftField('sl', Number(position.entry.toFixed(spec.precision)))}
            className="h-[28px] rounded-full border border-line bg-elevated px-2 font-num text-[10px] font-medium text-ink-secondary hover:border-line-focus hover:text-ink cursor-pointer"
          >
            BE
          </button>
        )}

        <span className="h-4 w-px bg-line" />

        <button
          type="button"
          title={effectiveSl > 0 ? 'Click to remove SL (or drag SL line on chart)' : 'Spawn draggable Stop Loss line on chart'}
          onClick={() => toggleLine('sl')}
          className={cn(
            'flex h-[32px] w-[32px] items-center justify-center rounded-full border font-num text-[10.5px] font-semibold transition-colors cursor-pointer',
            effectiveSl > 0
              ? 'border-bear bg-bear/22 text-bear-bright'
              : 'border-bear/45 bg-transparent text-bear-bright/75 hover:border-bear hover:bg-bear/12',
          )}
        >
          SL
        </button>

        <button
          type="button"
          title={effectiveTp > 0 ? 'Click to remove TP (or drag TP line on chart)' : 'Spawn draggable Take Profit line on chart'}
          onClick={() => toggleLine('tp')}
          className={cn(
            'flex h-[32px] w-[32px] items-center justify-center rounded-full border font-num text-[10.5px] font-semibold transition-colors cursor-pointer',
            effectiveTp > 0
              ? 'border-bull bg-bull/22 text-bull-bright'
              : 'border-bull/45 bg-transparent text-bull-bright/75 hover:border-bull hover:bg-bull/12',
          )}
        >
          TP
        </button>

        <button
          type="button"
          aria-label="Apply SL/TP changes"
          title={dirty ? (validationErr ?? 'Apply SL/TP modification to MT5') : 'Toggle or drag SL/TP first'}
          disabled={!dirty || Boolean(validationErr) || saving}
          onClick={() => void handleApply()}
          className={cn(
            'flex h-[32px] w-[32px] items-center justify-center rounded-full transition-colors',
            dirty && !validationErr
              ? 'bg-buy text-white hover:bg-buy-hover cursor-pointer'
              : 'bg-elevated text-ink-muted opacity-40 cursor-default',
          )}
        >
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowRight className="h-4 w-4" />}
        </button>

        <button
          type="button"
          aria-label="Close position toolbar"
          title="Dismiss (Esc)"
          onClick={clear}
          className="flex h-[28px] w-[28px] items-center justify-center rounded-full text-ink-muted hover:bg-hover hover:text-ink cursor-pointer"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </motion.div>
  );
}
