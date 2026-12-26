import { motion, useReducedMotion } from 'motion/react';
import { formatMoney, formatSignedMoney, formatSignedPct } from '@/lib/risk/risk-utils';
import { cn } from '@/lib/utils';
import { EquityCurveChart } from './equity-curve-chart';
import type { BacktestReport } from '@/lib/backtest/backtest.types';

interface BacktestOverviewViewProps {
  report: BacktestReport;
  onJumpToTime: (unixSec: number) => void;
}

export function BacktestOverviewView({ report, onJumpToTime }: BacktestOverviewViewProps) {
  const reducedMotion = useReducedMotion();
  const m = report.metrics;
  const reveal = (delay: number) => reducedMotion
    ? {}
    : {
        initial: { opacity: 0, y: 8 },
        animate: { opacity: 1, y: 0 },
        transition: { duration: 0.36, delay, ease: [0.16, 1, 0.3, 1] as const },
      };
  const pfLabel = m.grossLoss === 0 && m.grossProfit > 0 ? '∞' : m.profitFactor.toFixed(2);
  const payoffLabel = m.avgLoss === 0 && m.avgWin > 0 ? '∞' : `${m.payoffRatio.toFixed(2)}×`;
  const grossTotal = m.grossProfit + Math.abs(m.grossLoss);
  const grossWinPct = grossTotal > 0 ? Math.min(100, Math.max(0, (m.grossProfit / grossTotal) * 100)) : 50;
  const winBarPct = m.totalTrades > 0 ? Math.min(100, Math.max(0, m.winRatePct)) : 0;
  const longSharePct = m.totalTrades > 0 ? (m.longTrades / m.totalTrades) * 100 : 50;
  const ddBarPct = Math.min(100, Math.max(0, m.maxDrawdownPct * 4));

  return (
    <div className="flex h-full min-h-0 flex-col gap-1.5 overflow-auto bg-surface-deep/45 p-1.5 lg:flex-row lg:overflow-hidden">
      <div className="flex w-full shrink-0 flex-col gap-1.5 lg:w-[348px] xl:w-[376px] lg:overflow-y-auto">
        <motion.div {...reveal(0.03)} className="rounded-[6px] border border-line bg-surface px-2.5 py-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[9px] font-semibold uppercase tracking-[0.07em] text-ink-muted">
              Net Profit
            </span>
            <span className="font-num text-[9.5px] text-ink-muted">
              Eq <span className="text-ink-secondary">{formatMoney(m.finalEquity)}</span>
            </span>
          </div>

          <div className="mt-0.5 flex items-baseline justify-between gap-2">
            <span
              className={cn(
                'font-num text-[15px] font-semibold leading-none tracking-tight',
                m.netProfit >= 0 ? 'text-bull-bright' : 'text-bear-bright',
              )}
            >
              {formatSignedMoney(m.netProfit)}
            </span>
            <span
              className={cn(
                'rounded-[4px] border px-1.5 py-0.5 font-num text-[9.5px] font-semibold leading-none',
                m.netProfit >= 0
                  ? 'border-bull/35 bg-bull/12 text-bull-bright'
                  : 'border-bear/35 bg-bear/12 text-bear-bright',
              )}
            >
              {formatSignedPct(m.netProfitPct)}
            </span>
          </div>

          <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-bear/45">
            <div className="h-full bg-bull transition-[width]" style={{ width: `${grossWinPct}%` }} />
          </div>
          <div className="mt-1 flex items-center justify-between font-num text-[9px] text-ink-muted">
            <span className="text-bull-bright/90">+{formatMoney(m.grossProfit)}</span>
            <span>Comm -{formatMoney(m.totalCommission)}</span>
            <span className="text-bear-bright/90">-{formatMoney(Math.abs(m.grossLoss))}</span>
          </div>
        </motion.div>

        <motion.div {...reveal(0.09)} className="grid grid-cols-2 gap-1.5">
          <MetricCard
            label="Win Rate"
            value={`${m.winRatePct.toFixed(1)}%`}
            sub={`${m.winningTrades}W · ${m.losingTrades}L${m.breakevenTrades > 0 ? ` · ${m.breakevenTrades}BE` : ''}`}
            tone={m.winRatePct >= 50 ? 'bull' : 'neutral'}
            barPct={winBarPct}
            barTone="bull"
          />
          <MetricCard
            label="Profit Factor"
            value={pfLabel}
            sub={`Payoff ${payoffLabel} · ${formatMoney(m.avgWin)} / -${formatMoney(m.avgLoss)}`}
            tone={m.profitFactor >= 1.5 ? 'bull' : m.profitFactor < 1 ? 'bear' : 'neutral'}
          />
          <MetricCard
            label="Max Drawdown"
            value={`-${formatMoney(m.maxDrawdownUsd)}`}
            sub={`-${m.maxDrawdownPct.toFixed(2)}% · Sharpe ${m.sharpeRatio.toFixed(2)}`}
            tone={m.maxDrawdownPct > 10 ? 'bear' : 'neutral'}
            barPct={ddBarPct}
            barTone="bear"
          />
          <MetricCard
            label="Expectancy"
            value={formatSignedMoney(m.expectancyUsd)}
            sub={
              m.avgRMultiple !== 0
                ? `Avg ${m.avgRMultiple >= 0 ? '+' : ''}${m.avgRMultiple.toFixed(2)}R · +${m.maxConsecutiveWins}W/-${m.maxConsecutiveLosses}L`
                : `Streaks +${m.maxConsecutiveWins}W / -${m.maxConsecutiveLosses}L`
            }
            tone={m.expectancyUsd >= 0 ? 'bull' : 'bear'}
          />
        </motion.div>

        <motion.div {...reveal(0.15)} className="rounded-[6px] border border-line bg-surface px-2.5 py-1">
          <div className="flex items-center justify-between gap-2 font-num text-[9.5px]">
            <span className="text-bull-bright">
              LONG {m.longTrades} <span className="text-ink-muted">({m.longWinRatePct.toFixed(0)}%)</span>
            </span>
            <span className="text-[9px] font-sans uppercase tracking-[0.06em] text-ink-muted">
              {m.totalTrades} trades
            </span>
            <span className="text-bear-bright">
              <span className="text-ink-muted">({m.shortWinRatePct.toFixed(0)}%)</span> SHORT {m.shortTrades}
            </span>
          </div>
          <div className="mt-1 flex h-[3px] w-full overflow-hidden rounded-full bg-surface-deep">
            <div className="h-full bg-bull/75" style={{ width: `${longSharePct}%` }} />
            <div className="h-full bg-bear/75" style={{ width: `${100 - longSharePct}%` }} />
          </div>
        </motion.div>
      </div>

      <motion.div {...reveal(0.12)} className="min-h-[168px] min-w-0 flex-1">
        <EquityCurveChart
          points={report.equityCurve}
          initialCapital={m.initialCapital}
          evaluatedBars={report.evaluatedBars}
          tradeCount={m.totalTrades}
          openPosition={report.openPosition}
          onJumpToTime={onJumpToTime}
        />
      </motion.div>
    </div>
  );
}

function MetricCard({
  label,
  value,
  sub,
  tone,
  barPct,
  barTone,
}: {
  label: string;
  value: string;
  sub: string;
  tone: 'bull' | 'bear' | 'neutral';
  barPct?: number;
  barTone?: 'bull' | 'bear';
}) {
  return (
    <div className="flex flex-col justify-between rounded-[6px] border border-line bg-surface px-2.5 py-1.5">
      <div className="flex items-center justify-between gap-1.5">
        <span className="text-[9px] font-semibold uppercase tracking-[0.07em] text-ink-muted truncate">
          {label}
        </span>
        {barPct !== undefined && (
          <div className="h-[3px] w-8 shrink-0 overflow-hidden rounded-full bg-surface-deep">
            <div
              className={cn('h-full transition-[width]', barTone === 'bear' ? 'bg-bear/80' : 'bg-bull/85')}
              style={{ width: `${barPct}%` }}
            />
          </div>
        )}
      </div>
      <span
        className={cn(
          'mt-0.5 font-num text-[12.5px] font-semibold leading-none truncate',
          tone === 'bull' ? 'text-bull-bright' : tone === 'bear' ? 'text-bear-bright' : 'text-ink',
        )}
      >
        {value}
      </span>
      <span className="mt-0.5 font-num text-[9px] text-ink-muted truncate" title={sub}>
        {sub}
      </span>
    </div>
  );
}
