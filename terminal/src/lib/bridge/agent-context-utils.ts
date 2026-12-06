import type {
  DerivedStructureDto,
  MarketContextSnapshot,
  StructureBreakDto,
} from './agent-client';
import type {
  AnyMarketContextSnapshot,
  MarketContextV2Snapshot,
  StructureEventV2Dto,
} from './agent-context-v2.types';

export function isMarketContextV2(ctx: AnyMarketContextSnapshot | null | undefined): ctx is MarketContextV2Snapshot {
  return Boolean(ctx && ctx.schema === 'vexel.market_context.v2');
}

/** Projects either a v1 or v2 context snapshot into the chart overlay structure shape. */
export function toOverlayStructure(ctx: AnyMarketContextSnapshot | null | undefined): DerivedStructureDto | null {
  if (!ctx) return null;
  if (!isMarketContextV2(ctx)) return (ctx as MarketContextSnapshot).structure ?? null;
  const st = ctx.structure;
  if (!st) return null;
  const events = [st.lastExternalEvent, st.lastInternalEvent].filter((e): e is StructureEventV2Dto => Boolean(e));
  const lastBosEv = events.find((e) => e.kind === 'BOS') ?? null;
  const lastChochEv = events.find((e) => e.kind === 'CHOCH') ?? null;
  const toBreak = (e: StructureEventV2Dto | null): StructureBreakDto | null =>
    e ? { kind: e.kind, direction: e.direction, level: e.level, closePrice: e.closePrice, time: e.time } : null;

  return {
    bias: st.bias,
    session: ctx.regime?.session ?? 'ROLLOVER',
    barCount: st.barCount,
    atr14: ctx.regime?.atr14 ?? 0,
    ema21: ctx.sessions?.ema21 ?? 0,
    vwapSession: ctx.sessions?.vwapSession ?? 0,
    pdh: ctx.sessions?.pdh ?? null,
    pdl: ctx.sessions?.pdl ?? null,
    sessionHigh: st.dealingRange?.high ?? null,
    sessionLow: st.dealingRange?.low ?? null,
    lastBos: toBreak(lastBosEv),
    lastChoch: toBreak(lastChochEv),
    recentSwings: st.swings.map((s) => ({ kind: s.kind, time: s.time, price: s.price })),
    sweeps: (ctx.pois?.recentSweeps ?? []).map((s) => ({
      kind: s.kind, level: s.level, wickExtreme: s.wickExtreme, closePrice: s.level, time: s.time,
    })),
  };
}
