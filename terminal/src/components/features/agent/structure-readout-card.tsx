import { isMarketContextV2, toOverlayStructure } from '@/lib/bridge/agent-client';
import { formatPrice } from '@/lib/risk/risk-utils';
import { cn } from '@/lib/utils';
import type { AnyMarketContextSnapshot, MarketBias } from '@/lib/bridge/agent-client';
import type { SymbolSpec, Timeframe } from '@/lib/market/market.types';

interface StructureReadoutCardProps {
  spec: SymbolSpec;
  timeframe: Timeframe;
  context: AnyMarketContextSnapshot | null;
}

function biasClasses(bias?: MarketBias): string {
  if (bias === 'BULLISH') return 'border-bull/50 bg-bull/14 text-bull-bright';
  if (bias === 'BEARISH') return 'border-bear/50 bg-bear/14 text-bear-bright';
  return 'border-line bg-surface-deep text-ink-secondary';
}

function closedMarketBadgeLabel(state: string): string {
  if (state === 'CLOSED_WEEKEND') return 'WEEKEND';
  if (state === 'DISCONNECTED') return 'OFFLINE';
  if (state === 'STALE_FEED') return 'STALE';
  return 'CLOSED';
}

export function StructureReadoutCard({ spec, timeframe, context }: StructureReadoutCardProps) {
  const st = toOverlayStructure(context);
  const v2 = isMarketContextV2(context) ? context : null;
  const marketStatus = v2?.marketStatus ?? null;
  const isMarketClosed = Boolean(marketStatus && !marketStatus.isOpen);
  const biasTone = biasClasses(st?.bias);
  const sessionBadge = isMarketClosed && marketStatus
    ? closedMarketBadgeLabel(marketStatus.state)
    : st?.session.replace(/_/g, ' ');
  const regimeLabel = isMarketClosed && marketStatus
    ? marketStatus.state.replace(/_/g, ' ')
    : v2?.regime?.state.replace(/_/g, ' ');

  return (
    <>
      <div className="rounded-[5px] border border-line bg-elevated p-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="font-num text-[10.5px] font-semibold text-ink">
            {spec.code} · {timeframe}
          </span>
          <div className="flex items-center gap-1.5">
            {sessionBadge && (
              <span
                title={marketStatus?.summary}
                className={cn(
                  'rounded-[3px] border px-1.5 py-0.5 font-num text-[8.5px]',
                  isMarketClosed
                    ? 'border-amber-400/40 bg-amber-400/10 text-amber-200'
                    : 'border-line bg-surface-deep text-ink-secondary',
                )}
              >
                {sessionBadge}
              </span>
            )}
            <span className={cn('rounded-[3px] border px-1.5 py-0.5 font-num text-[8.5px] font-semibold', biasTone)}>
              {st ? st.bias : 'NO DATA'}
            </span>
          </div>
        </div>

        {st && st.barCount > 0 ? (
          <div className="mt-2 grid grid-cols-3 gap-1.5 rounded-[4px] border border-line bg-surface-deep p-2 font-num text-[9.5px]">
            <MetricCell label="ATR-14" value={st.atr14 > 0 ? formatPrice(st.atr14, spec.precision) : '—'} />
            <MetricCell label="EMA-21" value={formatPrice(st.ema21, spec.precision)} />
            <MetricCell label="VWAP" value={formatPrice(st.vwapSession, spec.precision)} />
          </div>
        ) : (
          <p className="mt-2 text-[10px] text-ink-muted">
            {v2 && !v2.dataReady
              ? `Cache warming (${v2.error ?? 'TIMEFRAME_CACHE_UNAVAILABLE'}) — bias guarded as UNKNOWN.`
              : 'Connect MetaTrader 5 to compute live Rust swings, BOS/CHoCH, ATR-14, VWAP, and sweeps.'}
          </p>
        )}

        {v2?.htfSummary && (
          <div className="mt-2 grid grid-cols-4 gap-1 font-num text-[8.5px]">
            {(['1D', '4H', '1H', '15m'] as const).map((tf) => {
              const item = v2.htfSummary?.[tf];
              const label = item?.dataReady ? item.bias.slice(0, 4) : 'UNK';
              return (
                <div key={tf} className={cn('flex items-center justify-between rounded-[3px] border px-1.5 py-0.5', biasClasses(item?.bias))}>
                  <span className="opacity-75">{tf}</span>
                  <span className="font-semibold">{label}</span>
                </div>
              );
            })}
          </div>
        )}

        {v2?.regime && (
          <div className="mt-1.5 flex flex-wrap items-center justify-between gap-1 font-num text-[9px] text-ink-muted">
            <span title={marketStatus?.summary}>{regimeLabel} · ER {v2.regime.efficiencyRatio20.toFixed(2)}</span>
            {v2.structure?.dealingRange && (
              <span className="text-ink-secondary">
                {v2.structure.dealingRange.pricePosPct.toFixed(0)}% {v2.structure.dealingRange.zone.replace(/_/g, ' ')}
              </span>
            )}
          </div>
        )}
      </div>

      <div className="flex flex-col gap-1">
        <span className="text-[9.5px] font-semibold uppercase tracking-[0.08em] text-ink-muted">
          Derived Key Levels ({st?.recentSwings.length ?? 0} swings)
        </span>
        <div className="divide-y divide-line-muted rounded-[4px] border border-line bg-surface-deep font-num text-[10px]">
          <LevelRow tag="PDH" tone="text-bull-bright" note={v2?.sessions?.pdhStatus ? `PDH · ${v2.sessions.pdhStatus}` : 'Prev Day High'} price={st?.pdh ? formatPrice(st.pdh, spec.precision) : '—'} />
          <LevelRow tag="PDL" tone="text-bear-bright" note={v2?.sessions?.pdlStatus ? `PDL · ${v2.sessions.pdlStatus}` : 'Prev Day Low'} price={st?.pdl ? formatPrice(st.pdl, spec.precision) : '—'} />
          {v2?.structure ? (
            <>
              <LevelRow
                tag="EXT"
                tone={v2.structure.lastExternalEvent?.direction === 'UP' ? 'text-bull-bright' : 'text-bear-bright'}
                note={v2.structure.lastExternalEvent ? `${v2.structure.lastExternalEvent.kind} ${v2.structure.lastExternalEvent.direction} · ${v2.structure.lastExternalEvent.quality}` : 'External Structure'}
                price={v2.structure.lastExternalEvent ? formatPrice(v2.structure.lastExternalEvent.level, spec.precision) : '—'}
              />
              <LevelRow
                tag="INT"
                tone={v2.structure.lastInternalEvent?.direction === 'UP' ? 'text-bull-bright' : 'text-bear-bright'}
                note={v2.structure.lastInternalEvent ? `${v2.structure.lastInternalEvent.kind} ${v2.structure.lastInternalEvent.direction} · ${v2.structure.lastInternalEvent.quality}` : 'Internal Structure'}
                price={v2.structure.lastInternalEvent ? formatPrice(v2.structure.lastInternalEvent.level, spec.precision) : '—'}
              />
            </>
          ) : (
            <>
              <LevelRow tag="BOS" tone={st?.lastBos?.direction === 'UP' ? 'text-bull-bright' : 'text-bear-bright'} note={st?.lastBos ? `Break ${st.lastBos.direction}` : 'Last BOS'} price={st?.lastBos ? formatPrice(st.lastBos.level, spec.precision) : '—'} />
              <LevelRow tag="CHoCH" tone={st?.lastChoch?.direction === 'UP' ? 'text-bull-bright' : 'text-bear-bright'} note={st?.lastChoch ? `Shift ${st.lastChoch.direction}` : 'Last CHoCH'} price={st?.lastChoch ? formatPrice(st.lastChoch.level, spec.precision) : '—'} />
            </>
          )}
        </div>

        {v2?.pois && (
          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 font-num text-[9px] text-ink-secondary">
            <span>{v2.pois.fvgs.length} FVG</span>
            <span>· {v2.pois.orderBlocks.length} OB</span>
            <span>· {v2.pois.liquidityPools.length} EQH/L</span>
            <span>· {v2.pois.recentSweeps.length} sweep</span>
            {v2.eventContext && v2.eventContext.mode !== 'NORMAL' && (
              <span className="rounded-[2px] border border-line-focus bg-elevated px-1 text-ink">
                {v2.eventContext.mode}
              </span>
            )}
          </div>
        )}

        {!v2 && st && st.sweeps.length > 0 && (
          <div className="mt-0.5 font-num text-[9.5px] text-ink-secondary">
            Latest sweep: {st.sweeps[st.sweeps.length - 1].kind.replace(/_/g, ' ')} @{' '}
            {formatPrice(st.sweeps[st.sweeps.length - 1].level, spec.precision)}
          </div>
        )}
      </div>
    </>
  );
}

function MetricCell({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-[8.5px] text-ink-muted">{label}</div>
      <div className="text-ink">{value}</div>
    </div>
  );
}

function LevelRow({ tag, tone, note, price }: { tag: string; tone: string; note: string; price: string }) {
  return (
    <div className="flex items-center justify-between px-2 py-1">
      <span className={cn('w-12 text-[9px] font-semibold', tone)}>{tag}</span>
      <span className="flex-1 truncate font-sans text-[10px] text-ink-secondary">{note}</span>
      <span className="text-ink">{price}</span>
    </div>
  );
}
