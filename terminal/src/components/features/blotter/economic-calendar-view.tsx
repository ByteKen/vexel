import { useEffect, useMemo, useState } from 'react';
import { AlertCircle, RefreshCw } from 'lucide-react';
import {
  ECON_CURRENCIES,
  formatCacheAge,
  isSameLocalDay,
  normalizeImpact,
  parseEventTimeMs,
  symbolCurrencies,
} from '@/lib/history/economic-calendar-utils';
import { cn } from '@/lib/utils';
import { useEconomicCalendarStore } from '@/stores/economic-calendar-state';
import { useWorkspaceStore } from '@/stores/workspace-state';
import { CalendarEventRow } from './economic-calendar-row';
import type { SymbolCode } from '@/lib/market/market.types';
import type { EconWeekKey } from '@/stores/economic-calendar-state';

type ImpactFilter = 'all' | 'med+' | 'high';
type CurrencyFilter = 'ALL' | 'PAIR' | string;

interface EconomicCalendarViewProps {
  activeSymbol: SymbolCode;
}

export function EconomicCalendarView({ activeSymbol }: EconomicCalendarViewProps) {
  const [week, setWeek] = useState<EconWeekKey>('this');
  const [todayOnly, setTodayOnly] = useState(false);
  const [impact, setImpact] = useState<ImpactFilter>('med+');
  const [currency, setCurrency] = useState<CurrencyFilter>('ALL');
  const [nowMs, setNowMs] = useState(() => Date.now());

  const bucket = useEconomicCalendarStore((s) => s.weeks[week]);
  const ensureWeek = useEconomicCalendarStore((s) => s.ensureWeek);
  const showOnChart = useEconomicCalendarStore((s) => s.showOnChart);
  const pinImpact = useEconomicCalendarStore((s) => s.pinImpact);
  const toggleShowOnChart = useEconomicCalendarStore((s) => s.toggleShowOnChart);
  const setPinImpact = useEconomicCalendarStore((s) => s.setPinImpact);
  const refreshTodayBadge = useEconomicCalendarStore((s) => s.refreshTodayBadge);
  const bridgeConnected = useWorkspaceStore((s) => s.bridge.connected);

  const pairCcys = useMemo(() => symbolCurrencies(activeSymbol), [activeSymbol]);

  useEffect(() => {
    void ensureWeek(week, false);
  }, [week, ensureWeek, bridgeConnected]);

  useEffect(() => {
    const id = window.setInterval(() => {
      setNowMs(Date.now());
      refreshTodayBadge();
    }, 30_000);
    return () => window.clearInterval(id);
  }, [refreshTodayBadge]);

  const filtered = useMemo(() => {
    return bucket.events
      .map((ev) => ({ ev, eventMs: parseEventTimeMs(ev.date), level: normalizeImpact(ev.impact) }))
      .filter(({ ev, eventMs, level }) => {
        if (impact === 'high' && level !== 'high') return false;
        if (impact === 'med+' && level !== 'high' && level !== 'medium') return false;
        if (todayOnly && week === 'this' && (eventMs === null || !isSameLocalDay(eventMs, nowMs))) return false;
        const ccy = ev.country.trim().toUpperCase();
        if (currency === 'PAIR' && pairCcys.length > 0 && !pairCcys.includes(ccy)) return false;
        if (currency !== 'ALL' && currency !== 'PAIR' && ccy !== currency) return false;
        return true;
      })
      .sort((a, b) => (a.eventMs ?? 0) - (b.eventMs ?? 0));
  }, [bucket.events, impact, todayOnly, week, nowMs, currency, pairCcys]);

  const pillCls = (active: boolean) =>
    cn(
      'rounded-[2px] px-1.5 py-0.5 font-medium transition-colors cursor-pointer',
      active ? 'bg-white text-black font-semibold' : 'text-ink-muted hover:text-ink',
    );

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-line bg-surface-deep px-3 py-1.5 text-[10px]">
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="flex rounded-[3px] border border-line bg-elevated p-0.5 text-[9.5px]">
            <button type="button" onClick={() => setWeek('this')} className={pillCls(week === 'this')}>This Week</button>
            <button type="button" onClick={() => { setTodayOnly(false); setWeek('next'); }} className={pillCls(week === 'next')}>Next Week</button>
          </div>
          {week === 'this' && (
            <button
              type="button"
              onClick={() => setTodayOnly((v) => !v)}
              className={cn(
                'h-[22px] rounded-[3px] border px-2 text-[9.5px] font-medium transition-colors cursor-pointer',
                todayOnly ? 'border-white bg-white text-black font-semibold' : 'border-line bg-elevated text-ink-secondary hover:text-ink',
              )}
            >
              Today
            </button>
          )}
          <div className="flex rounded-[3px] border border-line bg-elevated p-0.5 text-[9.5px]">
            <button type="button" onClick={() => setImpact('all')} className={pillCls(impact === 'all')}>All</button>
            <button type="button" onClick={() => setImpact('med+')} className={pillCls(impact === 'med+')}>Med+</button>
            <button type="button" onClick={() => setImpact('high')} className={pillCls(impact === 'high')}>High</button>
          </div>
          <div className="flex rounded-[3px] border border-line bg-elevated p-0.5 text-[9.5px]">
            <button type="button" onClick={() => setCurrency('ALL')} className={pillCls(currency === 'ALL')}>All CCY</button>
            {pairCcys.length > 0 && (
              <button type="button" onClick={() => setCurrency('PAIR')} className={pillCls(currency === 'PAIR')}>
                {pairCcys.join('/')}
              </button>
            )}
          </div>
          <select
            aria-label="Filter by currency"
            value={currency === 'ALL' || currency === 'PAIR' ? '' : currency}
            onChange={(e) => setCurrency(e.target.value || 'ALL')}
            className="h-[22px] rounded-[3px] border border-line bg-elevated px-1.5 font-num text-[9.5px] text-ink outline-none focus:border-line-focus"
          >
            <option value="">CCY…</option>
            {ECON_CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>

        <div className="flex items-center gap-2 font-num text-[9.5px] text-ink-muted">
          <span className="hidden md:inline">
            {filtered.length} events · updated {formatCacheAge(bucket.fetchedAtMs, nowMs)} · {bucket.source}
          </span>
          <div className="flex items-center overflow-hidden rounded-[3px] border border-line bg-elevated font-sans text-[9.5px]">
            <button
              type="button"
              onClick={toggleShowOnChart}
              title="Show or hide economic news pins above the chart time axis"
              className={cn(
                'h-[22px] px-2 font-medium transition-colors cursor-pointer',
                showOnChart ? 'bg-white/12 text-ink' : 'text-ink-muted hover:text-ink',
              )}
            >
              Pins: {showOnChart ? 'ON' : 'OFF'}
            </button>
            {showOnChart && (
              <button
                type="button"
                onClick={() => setPinImpact(pinImpact === 'high' ? 'med+' : 'high')}
                title={pinImpact === 'high' ? 'Chart shows High impact only — click to include Medium' : 'Chart shows Medium + High — click for High only'}
                className={cn(
                  'h-[22px] border-l border-line px-1.5 font-num text-[9px] font-semibold transition-colors cursor-pointer',
                  pinImpact === 'high' ? 'bg-bear/18 text-bear-bright' : 'bg-amber-400/14 text-amber-300',
                )}
              >
                {pinImpact === 'high' ? 'HIGH' : 'MED+'}
              </button>
            )}
          </div>
          <button
            type="button"
            disabled={bucket.loading}
            onClick={() => void ensureWeek(week, true)}
            title="Refresh economic calendar from MetaTrader 5"
            className="inline-flex h-[22px] items-center gap-1 rounded-[3px] border border-line bg-elevated px-2 font-sans text-[9.5px] font-medium text-ink-secondary hover:border-line-focus hover:text-ink disabled:opacity-40 cursor-pointer"
          >
            <RefreshCw className={cn('h-2.5 w-2.5', bucket.loading && 'animate-spin')} /> Refresh
          </button>
        </div>
      </div>

      {bucket.notice && (
        <div className="flex shrink-0 items-center gap-1.5 border-b border-line-muted bg-hover/50 px-3 py-1 text-[10px] text-ink-secondary">
          <AlertCircle className="h-3 w-3 shrink-0 text-ink-muted" />
          <span>{bucket.notice}</span>
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-auto">
        <table className="w-full border-collapse text-left font-num text-[11px]">
          <thead className="sticky top-0 z-10 bg-surface font-sans text-[9.5px] font-semibold uppercase tracking-[0.07em] text-ink-muted shadow-[0_1px_0_0_var(--border-subtle)]">
            <tr>
              <th className="px-3 py-1.5">Local Time</th>
              <th className="px-2 py-1.5">When</th>
              <th className="px-2 py-1.5">CCY</th>
              <th className="px-2 py-1.5">Impact</th>
              <th className="px-2 py-1.5">Event</th>
              <th className="px-2 py-1.5 text-right">Actual</th>
              <th className="px-2 py-1.5 text-right">Forecast</th>
              <th className="px-3 py-1.5 text-right">Previous</th>
            </tr>
          </thead>
          <tbody>
            {bucket.loading && filtered.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-3 py-6 text-center font-sans text-[11px] text-ink-muted">
                  Loading economic calendar…
                </td>
              </tr>
            ) : bucket.error && filtered.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-3 py-6 text-center font-sans text-[11px] text-bear-bright">
                  {bucket.error}
                </td>
              </tr>
            ) : filtered.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-3 py-6 text-center font-sans text-[11px] text-ink-muted">
                  No calendar events match the current filters.
                </td>
              </tr>
            ) : (
              filtered.map(({ ev, eventMs }, idx) => (
                <CalendarEventRow key={`${ev.date}-${ev.country}-${ev.title}-${idx}`} ev={ev} eventMs={eventMs} nowMs={nowMs} />
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
