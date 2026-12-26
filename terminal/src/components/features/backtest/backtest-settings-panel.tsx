import { CalendarRange, Database, Loader2, RotateCcw, ShieldCheck, SlidersHorizontal, Wallet } from 'lucide-react';
import { NumberInput } from '@/components/ui/number-input';
import { cn } from '@/lib/utils';
import { clampBacktestDatePatch, fmtShortDate, toIsoDateUtc } from './backtest-view-utils';
import type { DateCoverageInfo } from './backtest-view-utils';
import type { BacktestConfig } from '@/lib/backtest/backtest.types';

interface BacktestSettingsPanelProps {
  config: BacktestConfig;
  loadedBars: number;
  dateCoverage: DateCoverageInfo;
  connected: boolean;
  isCsv: boolean;
  loadingHistory: boolean;
  onChange: (patch: Partial<BacktestConfig>) => void;
  onFetchToFromDate: () => void;
  onReset: () => void;
}

const CAPITAL_PRESETS = [10_000, 25_000, 50_000, 100_000] as const;

const COST_PROFILES = [
  { label: 'Zero', spreadPips: 0, commissionPerLot: 0, slippagePips: 0 },
  { label: 'Raw ECN', spreadPips: 0.3, commissionPerLot: 7, slippagePips: 0.1 },
  { label: 'Standard', spreadPips: 1.2, commissionPerLot: 0, slippagePips: 0.2 },
] as const;

export function BacktestSettingsPanel({
  config,
  loadedBars,
  dateCoverage,
  connected,
  isCsv,
  loadingHistory,
  onChange,
  onFetchToFromDate,
  onReset,
}: BacktestSettingsPanelProps) {
  const setNum = (key: keyof BacktestConfig) => (val: number) => onChange({ [key]: val });

  const hasDateFilter = Boolean(config.fromDate || config.toDate);
  const loadedSpan = dateCoverage.earliestBarTime && dateCoverage.latestBarTime
    ? `${fmtShortDate(dateCoverage.earliestBarTime)} – ${fmtShortDate(dateCoverage.latestBarTime)}`
    : null;
  const minCsvDate = isCsv ? toIsoDateUtc(dateCoverage.earliestBarTime) : undefined;
  const maxCandleDate = toIsoDateUtc(dateCoverage.latestBarTime) ?? new Date().toISOString().slice(0, 10);
  const maxFromDate = config.toDate && config.toDate < maxCandleDate ? config.toDate : maxCandleDate;
  const minToDate = config.fromDate && (!minCsvDate || config.fromDate > minCsvDate) ? config.fromDate : minCsvDate;

  const handleDateChange = (field: 'fromDate' | 'toDate', raw: string) => {
    onChange(clampBacktestDatePatch(field, raw, config, { minDate: minCsvDate, maxDate: maxCandleDate }));
  };

  return (
    <div className="flex h-full min-h-0 flex-col gap-2 overflow-auto bg-surface-deep/45 p-2">
      <div className="grid grid-cols-1 gap-2 lg:grid-cols-3">
        <section className="flex flex-col gap-2 rounded-[6px] border border-line bg-surface p-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[9.5px] font-semibold uppercase tracking-[0.07em] text-ink-secondary">
              <Wallet className="h-3 w-3 text-ink-muted" />
              Account &amp; Sizing
            </span>
            <div className="flex items-center gap-1">
              {CAPITAL_PRESETS.map((amt) => (
                <button
                  key={amt}
                  type="button"
                  onClick={() => onChange({ initialCapital: amt })}
                  className={cn(
                    'rounded-[3px] border px-1.5 py-0.5 font-num text-[9px] transition-colors cursor-pointer',
                    config.initialCapital === amt ? 'border-line-focus bg-elevated text-ink' : 'border-line-muted text-ink-muted hover:border-line hover:text-ink-secondary',
                  )}
                >
                  ${amt / 1000}k
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <NumField label="Capital ($)" value={config.initialCapital} step={1000} min={100} onChange={setNum('initialCapital')} />
            {config.sizingMode === 'risk' ? (
              <NumField label="Risk % / Trade" value={config.riskPct} step={0.25} min={0.05} max={20} onChange={setNum('riskPct')} />
            ) : (
              <NumField label="Default Qty" value={config.defaultLots} step={0.05} min={0.0001} onChange={setNum('defaultLots')} />
            )}
            <label className="flex flex-col gap-1">
              <span className="text-[9px] font-semibold uppercase tracking-[0.06em] text-ink-muted">Mode</span>
              <div className="flex h-[26px] rounded-[4px] border border-line bg-surface-deep p-0.5 font-num text-[9.5px]">
                {([['lots', 'Lots'], ['risk', 'Risk%'], ['units', 'Units']] as const).map(([m, lbl]) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => onChange({ sizingMode: m })}
                    className={cn(
                      'flex-1 rounded-[3px] font-medium transition-colors cursor-pointer',
                      config.sizingMode === m ? 'bg-elevated text-ink ring-1 ring-inset ring-line-focus/60' : 'text-ink-muted hover:text-ink-secondary',
                    )}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </label>
          </div>
        </section>

        <section className="flex flex-col gap-2 rounded-[6px] border border-line bg-surface p-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[9.5px] font-semibold uppercase tracking-[0.07em] text-ink-secondary">
              <SlidersHorizontal className="h-3 w-3 text-ink-muted" />
              Execution Costs
            </span>
            <div className="flex items-center gap-1">
              {COST_PROFILES.map((p) => {
                const active = config.spreadPips === p.spreadPips && config.commissionPerLot === p.commissionPerLot && config.slippagePips === p.slippagePips;
                return (
                  <button
                    key={p.label}
                    type="button"
                    onClick={() => onChange({ spreadPips: p.spreadPips, commissionPerLot: p.commissionPerLot, slippagePips: p.slippagePips })}
                    className={cn(
                      'rounded-[3px] border px-1.5 py-0.5 text-[9px] font-medium transition-colors cursor-pointer',
                      active ? 'border-line-focus bg-elevated text-ink' : 'border-line-muted text-ink-muted hover:border-line hover:text-ink-secondary',
                    )}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <NumField label="Spread (pips)" value={config.spreadPips} step={0.1} min={0} onChange={setNum('spreadPips')} />
            <NumField label="Comm ($/lot)" value={config.commissionPerLot} step={0.5} min={0} onChange={setNum('commissionPerLot')} />
            <NumField label="Slippage (pips)" value={config.slippagePips} step={0.1} min={0} onChange={setNum('slippagePips')} />
          </div>
        </section>

        <section className="flex flex-col gap-2 rounded-[6px] border border-line bg-surface p-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[9.5px] font-semibold uppercase tracking-[0.07em] text-ink-secondary">
              <CalendarRange className="h-3 w-3 text-ink-muted" />
              Date Window (UTC)
            </span>
            <div className="flex items-center gap-1">
              {hasDateFilter && (
                <button
                  type="button"
                  onClick={() => onChange({ fromDate: '', toDate: '' })}
                  className="rounded-[3px] border border-line-muted px-1.5 py-0.5 text-[9px] text-ink-secondary hover:border-line hover:text-ink cursor-pointer"
                >
                  Clear
                </button>
              )}
              <button
                type="button"
                onClick={onReset}
                className="inline-flex items-center gap-1 rounded-[3px] border border-line px-1.5 py-0.5 text-[9px] text-ink-secondary transition-colors hover:border-line-focus hover:text-ink cursor-pointer"
              >
                <RotateCcw className="h-2.5 w-2.5" />
                Reset
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1">
              <span className="text-[9px] font-semibold uppercase tracking-[0.06em] text-ink-muted">From</span>
              <input
                type="date"
                min={minCsvDate}
                max={maxFromDate}
                value={config.fromDate}
                onChange={(e) => handleDateChange('fromDate', e.target.value)}
                className="h-[26px] rounded-[4px] border border-line bg-surface-deep px-2 font-num text-[10.5px] text-ink outline-none focus:border-line-focus"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[9px] font-semibold uppercase tracking-[0.06em] text-ink-muted">To</span>
              <input
                type="date"
                min={minToDate}
                max={maxCandleDate}
                value={config.toDate}
                onChange={(e) => handleDateChange('toDate', e.target.value)}
                className="h-[26px] rounded-[4px] border border-line bg-surface-deep px-2 font-num text-[10.5px] text-ink outline-none focus:border-line-focus"
              />
            </label>
          </div>

          {dateCoverage.needsEarlierHistory ? (
            <div className="flex items-center justify-between gap-2 rounded-[4px] border border-amber-500/35 bg-amber-500/10 px-2 py-1 text-[9.5px] text-amber-200">
              <span className="truncate font-num">
                Loaded starts {dateCoverage.earliestBarTime ? fmtShortDate(dateCoverage.earliestBarTime) : 'later'}
              </span>
              {connected && !isCsv && (
                <button
                  type="button"
                  disabled={loadingHistory}
                  onClick={onFetchToFromDate}
                  className="inline-flex shrink-0 items-center gap-1 rounded-[3px] border border-amber-400/50 bg-amber-500/20 px-1.5 py-0.5 font-sans text-[9px] font-semibold text-amber-100 hover:bg-amber-500/30 disabled:opacity-45 cursor-pointer"
                >
                  {loadingHistory ? <Loader2 className="h-2.5 w-2.5 animate-spin" /> : <Database className="h-2.5 w-2.5" />}
                  <span>Fetch back</span>
                </button>
              )}
            </div>
          ) : loadedSpan && (
            <div className="flex items-center justify-between font-num text-[9px] text-ink-muted">
              <span>Loaded: {loadedSpan}</span>
              <span>
                {dateCoverage.dateRangeActive
                  ? `${dateCoverage.matchedBars.toLocaleString()} in dates`
                  : `${loadedBars.toLocaleString()} bars`}
              </span>
            </div>
          )}
        </section>
      </div>

      <div className="flex items-center gap-2 rounded-[6px] border border-line-muted bg-surface/65 px-2.5 py-1.5 text-[10px] text-ink-muted">
        <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-bull-bright/80" />
        <span>
          Shared with Bar Replay SIM: conservative SL-first intrabar tie-break, gap-aware fills, round-trip commission per lot, and strictly zero live MT5 order access.
        </span>
      </div>
    </div>
  );
}

function NumField({
  label, value, step, min, max, onChange,
}: {
  label: string; value: number; step: number; min: number; max?: number; onChange: (v: number) => void;
}) {
  return (
    <label className="flex flex-col gap-1">
      <span className="truncate text-[9px] font-semibold uppercase tracking-[0.06em] text-ink-muted">{label}</span>
      <NumberInput
        value={value} step={step} min={min} max={max} onValueChange={onChange}
        className="h-[26px] w-full rounded-[4px] border border-line bg-surface-deep px-2 font-num text-[10.5px] text-ink outline-none focus:border-line-focus"
      />
    </label>
  );
}
