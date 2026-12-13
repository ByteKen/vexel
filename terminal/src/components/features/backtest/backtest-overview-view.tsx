import { formatMoney, formatSignedMoney, formatSignedPct } from '@/lib/risk/risk-utils';
import { cn } from '@/lib/utils';
import { EquityCurveChart } from './equity-curve-chart';
import type { BacktestReport } from '@/lib/backtest/backtest.types';

interface BacktestOverviewViewProps {
  report: BacktestReport;
}

export function BacktestOverviewView({ report }: BacktestOverviewViewProps) {
  const m = report.metrics;
  const pfLabel = m.grossLoss === 0 && m.grossProfit > 0 ? '∞' : m.profitFactor.toFixed(2);
  const payoffLabel = m.avgLoss === 0 && m.avgWin > 0 ? '∞' : `${m.payoffRatio.toFixed(2)}×`;

  return (
    <div className="flex h-full min-h-0 flex-col gap-2 overflow-auto p-2.5">
      <div className="grid shrink-0 grid-cols-2 gap-1.5 sm:grid-cols-4 lg:grid-cols-8">
        <KpiTile
          label="Net Profit"
          value={formatSignedMoney(m.netProfit)}
          sub={formatSignedPct(m.netProfitPct)}
          tone={m.netProfit >= 0 ? 'bull' : 'bear'}
        />
        <KpiTile
          label="Win Rate"
          value={`${m.winRatePct.toFixed(1)}%`}
          sub={`${m.winningTrades}W · ${m.losingTrades}L`}
          tone={m.winRatePct >= 50 ? 'bull' : 'neutral'}
        />
        <KpiTile
          label="Profit Factor"
          value={pfLabel}
          sub={`Payoff ${payoffLabel}`}
          tone={m.profitFactor >= 1.5 ? 'bull' : m.profitFactor < 1 ? 'bear' : 'neutral'}
        />
        <KpiTile
          label="Max Drawdown"
          value={`-${formatMoney(m.maxDrawdownUsd)}`}
          sub={`-${m.maxDrawdownPct.toFixed(2)}%`}
          tone={m.maxDrawdownPct > 10 ? 'bear' : 'neutral'}
        />
        <KpiTile
          label="Trades"
          value={`${m.totalTrades}`}
          sub={`L:${m.longTrades} (${m.longWinRatePct.toFixed(0)}%) · S:${m.shortTrades}`}
          tone="neutral"
        />
        <KpiTile
          label="Avg Win / Loss"
          value={formatMoney(m.avgWin)}
          sub={`Loss -${formatMoney(m.avgLoss)}`}
          tone="neutral"
        />
        <KpiTile
          label="Expectancy"
          value={formatSignedMoney(m.expectancyUsd)}
          sub={m.avgRMultiple !== 0 ? `Avg ${m.avgRMultiple.toFixed(2)}R · Sh ${m.sharpeRatio.toFixed(2)}` : `Sharpe ${m.sharpeRatio.toFixed(2)}`}
          tone={m.expectancyUsd >= 0 ? 'bull' : 'bear'}
        />
        <KpiTile
          label="Costs / Streaks"
          value={`-${formatMoney(m.totalCommission)}`}
          sub={`+${m.maxConsecutiveWins}W / -${m.maxConsecutiveLosses}L`}
          tone="neutral"
        />
      </div>

      <div className="min-h-[112px] flex-1">
        <EquityCurveChart points={report.equityCurve} initialCapital={m.initialCapital} />
      </div>

      {report.openPosition && (
        <div className="flex shrink-0 items-center justify-between rounded-[4px] border border-amber-500/35 bg-amber-500/8 px-2.5 py-1 font-num text-[10px] text-amber-200">
          <span>
            Open at end of sample: <strong>{report.openPosition.side}</strong> {report.openPosition.lots.toFixed(2)} @ {report.openPosition.entryPrice.toFixed(2)}
          </span>
          <span className={report.openPosition.unrealizedPnl >= 0 ? 'text-bull-bright' : 'text-bear-bright'}>
            Unrealized {formatSignedMoney(report.openPosition.unrealizedPnl)}
          </span>
        </div>
      )}
    </div>
  );
}

function KpiTile({
  label, value, sub, tone,
}: {
  label: string; value: string; sub: string; tone: 'bull' | 'bear' | 'neutral';
}) {
  return (
    <div className="flex flex-col justify-between rounded-[4px] border border-line-muted bg-surface-deep px-2 py-1.5">
      <span className="font-sans text-[9px] font-semibold uppercase tracking-[0.06em] text-ink-muted truncate">
        {label}
      </span>
      <span
        className={cn(
          'mt-0.5 font-num text-[12px] font-semibold truncate',
          tone === 'bull' ? 'text-bull-bright' : tone === 'bear' ? 'text-bear-bright' : 'text-ink',
        )}
      >
        {value}
      </span>
      <span className="font-num text-[9px] text-ink-muted truncate">{sub}</span>
    </div>
  );
}
