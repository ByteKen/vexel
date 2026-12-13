import { useEffect, useRef, useState } from 'react';
import { tickBus } from '@/lib/market/tick-bus';
import { formatPrice } from '@/lib/risk/risk-utils';
import { getReplaySimulatedQuote, useReplayStore } from '@/stores/replay-state';
import type { RefObject } from 'react';
import type { SymbolCode, SymbolSpec } from '@/lib/market/market.types';

interface UseTicketQuoteParams {
  symbol: SymbolCode;
  spec: SymbolSpec;
  buyPriceRef: RefObject<HTMLSpanElement | null>;
  sellPriceRef: RefObject<HTMLSpanElement | null>;
  onSeedLevels: (mid: number) => void;
  onResetSymbol: () => void;
}

/** Provides throttled Bid/Ask quote snapshot from either live MT5 tickBus or active Bar Replay bar. */
export function useTicketQuote({
  symbol, spec, buyPriceRef, sellPriceRef, onSeedLevels, onResetSymbol,
}: UseTicketQuoteParams): { bid: number; ask: number; replayActive: boolean } {
  const replayActive = useReplayStore((s) => s.status === 'active' && s.symbol === symbol);
  const replayCursor = useReplayStore((s) => s.cursorIndex);
  const replaySpread = useReplayStore((s) => s.config.spreadPips);
  const seededSymbolRef = useRef<string | null>(null);
  const lastSnapMsRef = useRef(0);
  const seedRef = useRef(onSeedLevels);
  const resetRef = useRef(onResetSymbol);
  seedRef.current = onSeedLevels;
  resetRef.current = onResetSymbol;

  const readNow = (): { bid: number; ask: number; mid: number } | null => {
    if (replayActive) {
      const rq = getReplaySimulatedQuote();
      return rq ? { bid: rq.bid, ask: rq.ask, mid: rq.mid } : null;
    }
    const q = tickBus.getLatest(symbol);
    return q ? { bid: q.bid, ask: q.ask, mid: q.mid } : null;
  };

  const [quoteSnap, setQuoteSnap] = useState<{ bid: number; ask: number }>(() => {
    const q = readNow();
    return q ? { bid: q.bid, ask: q.ask } : { bid: 0, ask: 0 };
  });

  useEffect(() => {
    lastSnapMsRef.current = 0;
    const latest = readNow();
    setQuoteSnap(latest ? { bid: latest.bid, ask: latest.ask } : { bid: 0, ask: 0 });
    if (latest && latest.mid > 0) {
      seedRef.current(latest.mid);
      seededSymbolRef.current = symbol;
    } else {
      seededSymbolRef.current = null;
      resetRef.current();
    }
  }, [symbol, spec.precision, spec.pipSize, replayActive]);

  useEffect(() => {
    const paintRefs = (q: { bid: number; ask: number } | null) => {
      if (buyPriceRef.current) buyPriceRef.current.textContent = q ? formatPrice(q.ask, spec.precision) : '—';
      if (sellPriceRef.current) sellPriceRef.current.textContent = q ? formatPrice(q.bid, spec.precision) : '—';
    };
    if (replayActive) {
      const rq = getReplaySimulatedQuote();
      paintRefs(rq);
      setQuoteSnap(rq ? { bid: rq.bid, ask: rq.ask } : { bid: 0, ask: 0 });
      if (rq && seededSymbolRef.current !== symbol && rq.mid > 0) {
        seedRef.current(rq.mid);
        seededSymbolRef.current = symbol;
      }
      return;
    }
    lastSnapMsRef.current = 0;
    paintRefs(tickBus.getLatest(symbol) ?? null);
    return tickBus.subscribe(symbol, (quote) => {
      paintRefs(quote);
      if (seededSymbolRef.current !== symbol && quote.mid > 0) {
        seedRef.current(quote.mid);
        seededSymbolRef.current = symbol;
      }
      const now = Date.now();
      if (now - lastSnapMsRef.current >= 250 || lastSnapMsRef.current === 0) {
        lastSnapMsRef.current = now;
        setQuoteSnap({ bid: quote.bid, ask: quote.ask });
      }
    });
  }, [symbol, spec.precision, replayActive, replayCursor, replaySpread, buyPriceRef, sellPriceRef]);

  return { bid: quoteSnap.bid, ask: quoteSnap.ask, replayActive };
}
