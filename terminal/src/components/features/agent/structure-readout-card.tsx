import { formatPrice } from '@/lib/risk/risk-utils';
import { cn } from '@/lib/utils';
import type { DerivedStructureDto } from '@/lib/bridge/agent-client';
import type { SymbolSpec, Timeframe } from '@/lib/market/market.types';

interface StructureReadoutCardProps {
  spec: SymbolSpec;
  timeframe: Timeframe;
  structure: DerivedStructureDto | null;
}

export function StructureReadoutCard({ spec, timeframe, structure: st }: StructureReadoutCardProps) {
  const biasTone =
    st?.bias === 'BULLISH'
      ? 'border-bull/50 bg-bull/14 text-bull-bright'
      : st?.bias === 'BEARISH'
        ? 'border-bear/50 bg-bear/14 text-bear-bright'
        : 'border-line bg-surface-deep text-ink-secondary';

  return (
    <>
      <div className="rounded-[5px] border border-line bg-elevated p-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="font-num text-[10.5px] font-semibold text-ink">
            {spec.code} · {timeframe}
          </span>
          <div className="flex items-center gap-1.5">
            {st && (
              <span className="rounded-[3px] border border-line bg-surface-deep px-1.5 py-0.5 font-num text-[8.5px] text-ink-secondary">
                {st.session.replace(/_/g, ' ')}
              </span>
            )}
            <span className={cn('rounded-[3px] border px-1.5 py-0.5 font-num text-[8.5px] font-semibold', biasTone)}>
              {st ? st.bias : 'NO DATA'}
            </span>
          </div>
        </div>

        {st && st.barCount > 0 ? (
          <div className="mt-2 grid grid-cols-3 gap-1.5 rounded-[4px] border border-line bg-surface-deep p-2 font-num text-[9.5px]">
            <MetricCell label="ATR-14" value={formatPrice(st.atr14, spec.precision)} />
            <MetricCell label="EMA-21" value={formatPrice(st.ema21, spec.precision)} />
            <MetricCell label="VWAP" value={formatPrice(st.vwapSession, spec.precision)} />
          </div>
        ) : (
          <p className="mt-2 text-[10px] text-ink-muted">
            Connect MetaTrader 5 to compute live Rust swings, BOS/CHoCH, ATR-14, VWAP, and sweeps.
          </p>
        )}
      </div>

      <div className="flex flex-col gap-1">
        <span className="text-[9.5px] font-semibold uppercase tracking-[0.08em] text-ink-muted">
          Derived Key Levels ({st?.recentSwings.length ?? 0} swings)
        </span>
        <div className="divide-y divide-line-muted rounded-[4px] border border-line bg-surface-deep font-num text-[10px]">
          <LevelRow tag="PDH" tone="text-bull-bright" note="Prev Day High" price={st?.pdh ? formatPrice(st.pdh, spec.precision) : '—'} />
          <LevelRow tag="PDL" tone="text-bear-bright" note="Prev Day Low" price={st?.pdl ? formatPrice(st.pdl, spec.precision) : '—'} />
          <LevelRow tag="BOS" tone={st?.lastBos?.direction === 'UP' ? 'text-bull-bright' : 'text-bear-bright'} note={st?.lastBos ? `Break ${st.lastBos.direction}` : 'Last BOS'} price={st?.lastBos ? formatPrice(st.lastBos.level, spec.precision) : '—'} />
          <LevelRow tag="CHoCH" tone={st?.lastChoch?.direction === 'UP' ? 'text-bull-bright' : 'text-bear-bright'} note={st?.lastChoch ? `Shift ${st.lastChoch.direction}` : 'Last CHoCH'} price={st?.lastChoch ? formatPrice(st.lastChoch.level, spec.precision) : '—'} />
        </div>
        {st && st.sweeps.length > 0 && (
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
      <span className="flex-1 font-sans text-[10px] text-ink-secondary">{note}</span>
      <span className="text-ink">{price}</span>
    </div>
  );
}
