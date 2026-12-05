import type { Quote, SymbolCode } from './market.types';

type QuoteListener = (quote: Quote) => void;

export class TickBus {
  private readonly latest = new Map<SymbolCode, Quote>();
  private readonly pending = new Map<SymbolCode, Quote>();
  private readonly lastBrokerTickMs = new Map<SymbolCode, number>();
  private readonly lastLiveAt = new Map<SymbolCode, number>();
  private readonly symbolListeners = new Map<SymbolCode, Set<QuoteListener>>();
  private readonly globalListeners = new Set<QuoteListener>();
  private scheduled = false;
  private rafId: number | null = null;

  publish(quote: Quote, immediate = false, nowMs = Date.now()): void {
    if (!immediate && quote.timestampMs > 0) {
      const prevBroker = this.lastBrokerTickMs.get(quote.symbol);
      if (prevBroker !== undefined && quote.timestampMs > prevBroker) {
        this.lastLiveAt.set(quote.symbol, nowMs);
      }
      if (prevBroker === undefined || quote.timestampMs > prevBroker) {
        this.lastBrokerTickMs.set(quote.symbol, quote.timestampMs);
      }
    }
    this.latest.set(quote.symbol, quote);
    if (immediate || typeof requestAnimationFrame !== 'function') {
      this.dispatch(quote);
      return;
    }

    this.pending.set(quote.symbol, quote);
    if (!this.scheduled) {
      this.scheduled = true;
      this.rafId = requestAnimationFrame(() => this.flush());
    }
  }

  flush(): void {
    this.scheduled = false;
    this.rafId = null;
    if (this.pending.size === 0) return;

    const batch = Array.from(this.pending.values());
    this.pending.clear();
    for (const quote of batch) {
      this.dispatch(quote);
    }
  }

  getLatest(symbol: SymbolCode): Quote | undefined {
    return this.latest.get(symbol);
  }

  getLastBrokerTickMs(symbol: SymbolCode): number | null {
    return this.lastBrokerTickMs.get(symbol) ?? null;
  }

  getLastLiveAt(symbol: SymbolCode): number | null {
    return this.lastLiveAt.get(symbol) ?? null;
  }

  clear(): void {
    this.latest.clear();
    this.pending.clear();
    this.lastBrokerTickMs.clear();
    this.lastLiveAt.clear();
  }

  subscribe(symbol: SymbolCode, listener: QuoteListener): () => void {
    let bucket = this.symbolListeners.get(symbol);
    if (!bucket) {
      bucket = new Set();
      this.symbolListeners.set(symbol, bucket);
    }
    bucket.add(listener);

    const cached = this.latest.get(symbol);
    if (cached) listener(cached);

    return () => {
      bucket?.delete(listener);
      if (bucket && bucket.size === 0) {
        this.symbolListeners.delete(symbol);
      }
    };
  }

  subscribeAll(listener: QuoteListener): () => void {
    this.globalListeners.add(listener);
    return () => {
      this.globalListeners.delete(listener);
    };
  }

  dispose(): void {
    if (this.rafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.rafId);
    }
    this.scheduled = false;
    this.rafId = null;
    this.latest.clear();
    this.pending.clear();
    this.lastBrokerTickMs.clear();
    this.lastLiveAt.clear();
    this.symbolListeners.clear();
    this.globalListeners.clear();
  }

  private dispatch(quote: Quote): void {
    const bucket = this.symbolListeners.get(quote.symbol);
    if (bucket) {
      for (const listener of bucket) listener(quote);
    }
    for (const listener of this.globalListeners) listener(quote);
  }
}

export const tickBus = new TickBus();
