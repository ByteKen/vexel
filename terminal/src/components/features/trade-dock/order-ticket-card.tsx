import { useEffect, useMemo, useRef, useState } from 'react';
import { Clock, X, Zap } from 'lucide-react';
import { SegmentedTabs } from '@/components/ui/segmented-tabs';
import { getSymbolSpec } from '@/constants/symbols';
import { tickBus } from '@/lib/market/tick-bus';
import {
  inferPendingDirectionHint, parseOptionalPrice, resolveOrderLevels, validateOrderSide,
} from '@/lib/risk/order-ticket-utils';
import { calculateRiskMetrics, defaultProtectionLevels, formatPrice } from '@/lib/risk/risk-utils';
import { loadTicketLots, saveTicketLots } from '@/lib/risk/ticket-storage';
import { cn } from '@/lib/utils';
import { useBrokerSymbolsStore } from '@/stores/broker-symbols-state';
import { useWorkspaceStore } from '@/stores/workspace-state';
import { LotSizingView } from './lot-sizing-view';
import { ProtectionInputsView } from './protection-inputs-view';
import type { OrderSide, OrderType } from '@/lib/market/market.types';

const ORDER_TABS: { id: OrderType; label: string }[] = [
  { id: 'MARKET', label: 'Market' },
  { id: 'LIMIT', label: 'Limit' },
  { id: 'STOP', label: 'Stop' },
];

export function OrderTicketCard() {
  const symbol = useWorkspaceStore((s) => s.symbol);
  const balance = useWorkspaceStore((s) => s.balance);
  const equity = useWorkspaceStore((s) => s.equity);
  const ticketPreset = useWorkspaceStore((s) => s.ticketPreset);
  const clearTicketPreset = useWorkspaceStore((s) => s.clearTicketPreset);
  const submitOptimisticOrder = useWorkspaceStore((s) => s.submitOptimisticOrder);
  const guardError = useWorkspaceStore((s) => s.guardError);
  const clearGuardError = useWorkspaceStore((s) => s.clearGuardError);
  const orderNotice = useWorkspaceStore((s) => s.orderNotice);
  const clearOrderNotice = useWorkspaceStore((s) => s.clearOrderNotice);
  const requireConfirmation = useWorkspaceStore((s) => s.riskGuards.requireConfirmation);
  const submitting = useWorkspaceStore((s) => s.ghostOrders.some((g) => g.symbol === symbol));
  useBrokerSymbolsStore((s) => s.version);
  const spec = getSymbolSpec(symbol);
  const [orderType, setOrderType] = useState<OrderType>('MARKET');
  const [riskPct, setRiskPct] = useState<number | null>(null);
  const [lots, setLots] = useState<number>(() => loadTicketLots());
  const [entryPrice, setEntryPrice] = useState('');
  const [slEnabled, setSlEnabled] = useState(false);
  const [tpEnabled, setTpEnabled] = useState(false);
  const [slInput, setSlInput] = useState('');
  const [tpInput, setTpInput] = useState('');
  const [loadedPreset, setLoadedPreset] = useState<{ side: OrderSide; orderType: OrderType; entry: number } | null>(null);
  const [confirmSide, setConfirmSide] = useState<OrderSide | null>(null);
  const [quoteSnap, setQuoteSnap] = useState<{ bid: number; ask: number }>(() => {
    const q = tickBus.getLatest(symbol); return q ? { bid: q.bid, ask: q.ask } : { bid: 0, ask: 0 };
  });
  const buyPriceRef = useRef<HTMLSpanElement>(null);
  const sellPriceRef = useRef<HTMLSpanElement>(null);
  const seededSymbolRef = useRef<string | null>(null);
  const lastSnapMsRef = useRef(0);
  const submitLockRef = useRef(false);
  useEffect(() => { if (!submitting) submitLockRef.current = false; }, [submitting, symbol]);

  const seedLevels = (mid: number) => {
    const defaults = defaultProtectionLevels(mid, 'LONG', spec);
    setEntryPrice(mid.toFixed(spec.precision));
    setSlInput(defaults.sl.toFixed(spec.precision));
    setTpInput(defaults.tp.toFixed(spec.precision));
    seededSymbolRef.current = symbol;
  };

  useEffect(() => {
    lastSnapMsRef.current = 0;
    const latest = tickBus.getLatest(symbol);
    setQuoteSnap(latest ? { bid: latest.bid, ask: latest.ask } : { bid: 0, ask: 0 });
    if (latest && latest.mid > 0) seedLevels(latest.mid);
    else { setEntryPrice(''); setSlInput(''); setTpInput(''); seededSymbolRef.current = null; }
    setLoadedPreset(null);
    setConfirmSide(null);
  }, [symbol, spec.precision, spec.pipSize]);

  useEffect(() => {
    if (!ticketPreset || ticketPreset.symbol !== symbol) return;
    setOrderType(ticketPreset.orderType);
    setEntryPrice(ticketPreset.entry.toFixed(spec.precision));
    setSlEnabled(ticketPreset.sl > 0);
    setTpEnabled(ticketPreset.tp > 0);
    setSlInput(ticketPreset.sl > 0 ? ticketPreset.sl.toFixed(spec.precision) : '');
    setTpInput(ticketPreset.tp > 0 ? ticketPreset.tp.toFixed(spec.precision) : '');
    setLots(saveTicketLots(ticketPreset.lots));
    setRiskPct(null);
    setLoadedPreset({ side: ticketPreset.side, orderType: ticketPreset.orderType, entry: ticketPreset.entry });
    setConfirmSide(null);
    clearTicketPreset();
  }, [ticketPreset, symbol, spec.precision, clearTicketPreset]);

  useEffect(() => {
    lastSnapMsRef.current = 0;
    const latest = tickBus.getLatest(symbol);
    if (buyPriceRef.current) buyPriceRef.current.textContent = latest ? formatPrice(latest.ask, spec.precision) : '—';
    if (sellPriceRef.current) sellPriceRef.current.textContent = latest ? formatPrice(latest.bid, spec.precision) : '—';
    return tickBus.subscribe(symbol, (quote) => {
      if (buyPriceRef.current) buyPriceRef.current.textContent = formatPrice(quote.ask, spec.precision);
      if (sellPriceRef.current) sellPriceRef.current.textContent = formatPrice(quote.bid, spec.precision);
      if (seededSymbolRef.current !== symbol && quote.mid > 0) seedLevels(quote.mid);
      const now = Date.now();
      if (now - lastSnapMsRef.current >= 250 || lastSnapMsRef.current === 0) {
        lastSnapMsRef.current = now;
        setQuoteSnap({ bid: quote.bid, ask: quote.ask });
      }
    });
  }, [symbol, spec.precision, orderType]);

  useEffect(() => {
    if (!confirmSide) return;
    const id = window.setTimeout(() => setConfirmSide(null), 4000);
    return () => window.clearTimeout(id);
  }, [confirmSide]);

  const parsedEntry = parseOptionalPrice(entryPrice);
  const parsedSl = slEnabled ? parseOptionalPrice(slInput) : 0;
  const parsedTp = tpEnabled ? parseOptionalPrice(tpInput) : 0;

  const ensureDefault = (field: 'sl' | 'tp') => {
    if (parseOptionalPrice(field === 'sl' ? slInput : tpInput) > 0) return;
    const mid = (quoteSnap.bid + quoteSnap.ask) / 2 || parsedEntry;
    if (mid <= 0) return;
    const val = defaultProtectionLevels(mid, 'LONG', spec)[field].toFixed(spec.precision);
    if (field === 'sl') setSlInput(val); else setTpInput(val);
  };

  const metrics = useMemo(() => {
    const liveMid = quoteSnap.bid > 0 && quoteSnap.ask > 0 ? (quoteSnap.bid + quoteSnap.ask) / 2 : 0;
    const refEntry = orderType === 'MARKET' ? (liveMid || parsedEntry) : (parsedEntry || liveMid);
    const sl = parsedSl || (refEntry > 0 ? refEntry - spec.pipSize * 45 : 0);
    const tp = parsedTp || (refEntry > 0 ? refEntry + spec.pipSize * 145 : 0);
    return calculateRiskMetrics({ equity: equity ?? balance, riskPct: riskPct ?? 0.5, entry: refEntry, stopLoss: sl, takeProfit: tp, spec });
  }, [orderType, quoteSnap, parsedEntry, parsedSl, parsedTp, balance, equity, riskPct, spec]);

  const effectiveLots = riskPct === null ? lots : metrics.suggestedLots;
  const effectiveRiskUsd = metrics.stopPips * spec.pipValuePerLot * effectiveLots;
  const effectiveRewardUsd = metrics.targetPips * spec.pipValuePerLot * effectiveLots;
  const effectiveMargin = effectiveLots * spec.marginPerLot;

  const buyCheck = useMemo(() => validateOrderSide({ orderType, side: 'LONG', entry: parsedEntry, sl: parsedSl, tp: parsedTp, bid: quoteSnap.bid, ask: quoteSnap.ask, spec }), [orderType, parsedEntry, parsedSl, parsedTp, quoteSnap, spec]);
  const sellCheck = useMemo(() => validateOrderSide({ orderType, side: 'SHORT', entry: parsedEntry, sl: parsedSl, tp: parsedTp, bid: quoteSnap.bid, ask: quoteSnap.ask, spec }), [orderType, parsedEntry, parsedSl, parsedTp, quoteSnap, spec]);
  const directionHint = useMemo(() => inferPendingDirectionHint(orderType, parsedEntry, quoteSnap.bid, quoteSnap.ask, spec), [orderType, parsedEntry, quoteSnap, spec]);

  const submitOrder = (side: OrderSide) => {
    if (submitting || submitLockRef.current) return;
    if (!(side === 'LONG' ? buyCheck : sellCheck).valid) return;
    if (requireConfirmation && confirmSide !== side) { setConfirmSide(side); return; }
    submitLockRef.current = true;
    setConfirmSide(null);
    const latest = tickBus.getLatest(symbol);
    const levels = resolveOrderLevels({ orderType, side, entryInput: entryPrice, slInput: slEnabled ? slInput : '', tpInput: tpEnabled ? tpInput : '', bid: latest?.bid ?? quoteSnap.bid, ask: latest?.ask ?? quoteSnap.ask, stopPips: metrics.stopPips, targetPips: metrics.targetPips, spec });
    submitOptimisticOrder({ symbol, side, orderType, lots: effectiveLots, entry: levels.entry, sl: levels.sl, tp: levels.tp });
    if (!useWorkspaceStore.getState().ghostOrders.some((g) => g.symbol === symbol)) submitLockRef.current = false;
    setLoadedPreset(null);
  };

  return (
    <section className="flex flex-col gap-2.5 p-3">
      <div className="flex flex-col gap-1.5">
        <SegmentedTabs
          items={ORDER_TABS}
          value={orderType}
          onChange={(next) => { setOrderType(next); setConfirmSide(null); }}
          layoutGroup="order-type"
          variant="pill"
        />
        <div className="flex items-center justify-between rounded-[3px] border border-line-muted bg-surface-deep px-2 py-1 text-[9.5px] text-ink-muted">
          <span className="inline-flex items-center gap-1 font-medium text-ink-secondary">
            {orderType === 'MARKET' ? <Zap className="h-2.5 w-2.5" /> : <Clock className="h-2.5 w-2.5" />}
            {orderType === 'MARKET' ? 'Instant Execution' : orderType === 'LIMIT' ? 'Pending Limit Order' : 'Pending Stop Order'}
          </span>
          <span>{orderType === 'MARKET' ? 'Live Ask / Bid' : orderType === 'LIMIT' ? 'Pullback trigger' : 'Breakout trigger'}</span>
        </div>
      </div>

      {loadedPreset && (
        <div className="flex items-center justify-between gap-2 rounded-[4px] border border-line-focus bg-elevated px-2.5 py-1.5 text-[10px] font-medium text-ink">
          <span className="truncate">
            Ghost: <span className={loadedPreset.side === 'LONG' ? 'text-bull-bright' : 'text-bear-bright'}>{loadedPreset.side} {loadedPreset.orderType}</span>{' '}
            <span className="font-num">@ {formatPrice(loadedPreset.entry, spec.precision)}</span>
          </span>
          <button type="button" aria-label="Dismiss preset notice" onClick={() => setLoadedPreset(null)} className="text-ink-muted hover:text-ink cursor-pointer">
            <X className="h-3 w-3" />
          </button>
        </div>
      )}

      {orderNotice && (
        <button type="button" onClick={clearOrderNotice} className="rounded-[4px] border border-bull/55 bg-bull/14 px-2.5 py-1.5 text-left text-[10px] text-bull-bright cursor-pointer">
          {orderNotice}
        </button>
      )}
      {guardError && (
        <button type="button" onClick={clearGuardError} className="rounded-[4px] border border-bear/60 bg-bear/14 px-2.5 py-1.5 text-left text-[10px] text-bear-bright cursor-pointer">
          {guardError} (dismiss)
        </button>
      )}

      <LotSizingView
        riskPct={riskPct} effectiveLots={effectiveLots} effectiveMargin={effectiveMargin}
        onToggleRiskPct={(pct) => {
          if (riskPct === pct) { setRiskPct(null); return; }
          if (!slEnabled) { ensureDefault('sl'); setSlEnabled(true); }
          setRiskPct(pct);
        }}
        onManualLots={(next) => { setRiskPct(null); setLots(saveTicketLots(next)); }}
      />

      {orderType !== 'MARKET' && (
        <label className="flex flex-col gap-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[9.5px] font-semibold uppercase tracking-[0.08em] text-ink-muted">
              {orderType} Entry Price
            </span>
            {directionHint && (
              <span className={cn('truncate font-num text-[9px] font-medium', directionHint.tone === 'bull' ? 'text-bull-bright' : directionHint.tone === 'bear' ? 'text-bear-bright' : 'text-ink-muted')}>
                {directionHint.label}
              </span>
            )}
          </div>
          <input
            type="number" step={spec.pipSize} value={entryPrice}
            onChange={(e) => { setEntryPrice(e.target.value); setConfirmSide(null); }}
            className="h-[32px] rounded-[4px] border border-line bg-elevated px-2.5 font-num text-[12px] font-medium text-ink outline-none focus:border-accent"
          />
        </label>
      )}

      <ProtectionInputsView
        spec={spec} orderType={orderType} lots={effectiveLots}
        slEnabled={slEnabled} tpEnabled={tpEnabled} slInput={slInput} tpInput={tpInput}
        stopPips={slEnabled ? metrics.stopPips : 0} targetPips={tpEnabled ? metrics.targetPips : 0}
        riskUsd={slEnabled ? effectiveRiskUsd : 0} rewardUsd={tpEnabled ? effectiveRewardUsd : 0} riskRewardRatio={metrics.riskRewardRatio}
        buyCheck={buyCheck} sellCheck={sellCheck}
        preferredSide={loadedPreset?.side ?? directionHint?.side ?? null}
        confirmSide={confirmSide} submitting={submitting}
        buyPriceRef={buyPriceRef} sellPriceRef={sellPriceRef}
        onToggleSl={() => { setConfirmSide(null); if (slEnabled) { setSlEnabled(false); setRiskPct(null); } else { ensureDefault('sl'); setSlEnabled(true); } }}
        onToggleTp={() => { setConfirmSide(null); if (tpEnabled) setTpEnabled(false); else { ensureDefault('tp'); setTpEnabled(true); } }}
        onSlChange={(v) => { setSlInput(v); setConfirmSide(null); }}
        onTpChange={(v) => { setTpInput(v); setConfirmSide(null); }}
        onSubmit={submitOrder}
      />
    </section>
  );
}
