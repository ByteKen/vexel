import { ShieldAlert, ShieldCheck, SlidersHorizontal } from 'lucide-react';
import { cn } from '@/lib/utils';
import { CUSTOM_RULE_ID, useBacktestStressStore } from '@/stores/backtest-stress-state';
import { BacktestStressCustomForm } from './backtest-stress-custom-form';
import { BacktestStressDetail, stressToneClass } from './backtest-stress-detail';
import { fmtSignedCompactUsd } from './backtest-view-utils';
import type { PropFirmMatchItem } from '@/lib/backtest/backtest-stress.types';
import type { BacktestReport } from '@/lib/backtest/backtest.types';

interface BacktestStressViewProps {
  report: BacktestReport;
}

export function BacktestStressView({ report }: BacktestStressViewProps) {
  const selectedRuleId = useBacktestStressStore((s) => s.selectedRuleId);
  const customRule = useBacktestStressStore((s) => s.customRule);
  const simulations = useBacktestStressStore((s) => s.simulations);
  const matchSummary = useBacktestStressStore((s) => s.matchSummary);
  const activeResult = useBacktestStressStore((s) => s.activeResult);
  const loadingStress = useBacktestStressStore((s) => s.loadingStress);
  const error = useBacktestStressStore((s) => s.error);
  const { selectRule, updateCustomRule, setSimulations, rerollSeed } = useBacktestStressStore.getState();

  if (error) {
    return (
      <div className="flex h-full items-center justify-center p-4">
        <div className="flex max-w-[440px] items-center gap-2.5 rounded-[8px] border border-line bg-surface px-4 py-3 text-[11px] text-ink-secondary">
          <ShieldAlert className="h-4 w-4 shrink-0 text-amber-300" />
          <span>{error}</span>
        </div>
      </div>
    );
  }

  return (
    <div className="grid h-full min-h-0 grid-cols-1 gap-2.5 overflow-y-auto p-2.5 lg:grid-cols-12">
      <div className="flex flex-col gap-1.5 lg:col-span-4">
        <div className="flex items-center justify-between gap-2 px-0.5">
          <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
            <ShieldCheck className="h-3 w-3 text-bull-bright" />
            <span>
              {matchSummary
                ? `Would pass ${matchSummary.passedFirms} / ${matchSummary.totalFirms} firms`
                : 'Prop-Firm Matcher'}
            </span>
          </div>
          {matchSummary && (
            <span className="font-num text-[9.5px] text-ink-muted">
              {matchSummary.engine === 'rust' ? 'Rust' : 'JS'} · {matchSummary.durationMs}ms
            </span>
          )}
        </div>

        <div className="flex flex-col gap-1.5">
          {(matchSummary?.matches ?? []).map((item) => (
            <FirmMatchRow
              key={item.rule.id}
              item={item}
              active={selectedRuleId === item.rule.id}
              onSelect={() => void selectRule(item.rule.id, report)}
            />
          ))}

          <button
            type="button"
            onClick={() => void selectRule(CUSTOM_RULE_ID, report)}
            className={cn(
              'flex items-center justify-between gap-2 rounded-[6px] border px-2.5 py-2 text-left transition-colors cursor-pointer',
              selectedRuleId === CUSTOM_RULE_ID
                ? 'border-line-focus bg-elevated text-ink'
                : 'border-line bg-surface text-ink-secondary hover:border-line-focus hover:text-ink',
            )}
          >
            <div className="flex items-center gap-2">
              <SlidersHorizontal className="h-3.5 w-3.5 text-ink-muted" />
              <div>
                <div className="text-[11px] font-semibold text-ink">Custom Challenge Rules</div>
                <div className="font-num text-[9.5px] text-ink-muted">
                  +{customRule.targetPct}% · -{customRule.dailyDdPct}% day · -{customRule.maxDdPct}% {customRule.trailingDd ? 'trail' : 'static'}
                </div>
              </div>
            </div>
            <span className="font-num text-[9.5px] text-ink-muted">Edit</span>
          </button>
        </div>
      </div>

      <div className="flex min-w-0 flex-col gap-2 lg:col-span-8">
        {selectedRuleId === CUSTOM_RULE_ID && (
          <BacktestStressCustomForm
            rule={customRule}
            onChange={(patch) => void updateCustomRule(patch, report)}
          />
        )}

        {activeResult ? (
          <BacktestStressDetail
            result={activeResult}
            simulations={simulations}
            loading={loadingStress}
            onSimulationsChange={(n) => void setSimulations(n, report)}
            onReroll={() => void rerollSeed(report)}
          />
        ) : (
          <div className="flex min-h-[220px] flex-1 animate-pulse flex-col gap-2 rounded-[6px] border border-line bg-surface p-3">
            <div className="h-7 w-48 rounded bg-elevated" />
            <div className="h-[136px] rounded bg-elevated" />
            <div className="grid grid-cols-4 gap-2">
              <div className="h-12 rounded bg-elevated" />
              <div className="h-12 rounded bg-elevated" />
              <div className="h-12 rounded bg-elevated" />
              <div className="h-12 rounded bg-elevated" />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function FirmMatchRow({ item, active, onSelect }: { item: PropFirmMatchItem; active: boolean; onSelect: () => void }) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className={cn(
        'flex items-center justify-between gap-2 rounded-[6px] border px-2.5 py-2 text-left transition-colors cursor-pointer',
        active
          ? 'border-line-focus bg-elevated shadow-xs'
          : 'border-line bg-surface hover:border-line-focus/70 hover:bg-elevated/45',
      )}
    >
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <span className="truncate text-[11px] font-semibold text-ink">{item.rule.firm}</span>
          <span className="truncate text-[9.5px] text-ink-muted">{item.rule.name}</span>
        </div>
        <div className="mt-0.5 flex items-center gap-2 font-num text-[9.5px] text-ink-muted">
          <span>
            +{item.rule.targetPct}%{item.rule.phase2TargetPct ? `/+${item.rule.phase2TargetPct}%` : ''} · -{item.rule.maxDdPct}%{item.rule.trailingDd ? 'T' : ''}
          </span>
          <span>·</span>
          <span>{item.medianDaysToPass > 0 ? `~${item.medianDaysToPass}d` : '—'}</span>
          <span>·</span>
          <span className={item.expectedValueUsd >= 0 ? 'text-bull-bright' : 'text-bear-bright'}>
            EV {fmtSignedCompactUsd(item.expectedValueUsd)}
          </span>
        </div>
      </div>

      <div className="flex shrink-0 flex-col items-end gap-0.5">
        <span className={cn('rounded-[4px] border px-1.5 py-0.5 font-num text-[10.5px] font-semibold', stressToneClass(item.passRatePct))}>
          {item.passRatePct.toFixed(0)}%
        </span>
        <span className="font-num text-[8.5px] text-ink-muted">P95 DD {item.mcMaxDdP95Pct.toFixed(1)}%</span>
      </div>
    </button>
  );
}
