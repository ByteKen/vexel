import type { LoopAttemptRecord, LoopConfig, LoopStopReason } from './backtest-loop.types';

function fmtElapsed(ms: number): string {
  const sec = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(sec / 60)}m ${String(sec % 60).padStart(2, '0')}s`;
}

function shortName(name: string, max = 24): string {
  return name.length > max ? `${name.slice(0, max - 1)}…` : name;
}

/** Returns top non-winning tested candidates ranked by gate reached and In-Sample profit factor. */
export function rankClosestRunnerUps(
  attempts: readonly LoopAttemptRecord[],
  limit = 8,
): LoopAttemptRecord[] {
  return attempts
    .filter((a) => a.reachedGate < 4 && a.isMetrics !== null && a.isMetrics.totalTrades > 0)
    .sort((a, b) => {
      const gateDiff = b.reachedGate - a.reachedGate;
      if (gateDiff !== 0) return gateDiff;
      return (b.isMetrics?.profitFactor ?? 0) - (a.isMetrics?.profitFactor ?? 0);
    })
    .slice(0, limit);
}

export interface LoopFollowUpSummaryArgs {
  symbol: string;
  timeframe: string;
  barCount: number;
  elapsedMs: number;
  config: LoopConfig;
  attempts: readonly LoopAttemptRecord[];
  winners: readonly LoopAttemptRecord[];
  stopReason?: LoopStopReason;
  error?: string | null;
}

/** Formats a compact Markdown follow-up message that fits cleanly inside the AI Chat dock. */
export function formatLoopFollowUpMarkdown({
  symbol,
  timeframe,
  barCount,
  elapsedMs,
  config,
  attempts,
  winners,
  stopReason,
  error,
}: LoopFollowUpSummaryArgs): string {
  const tradesFail = attempts.filter((a) => a.reachedGate === 0).length;
  const perfFail = attempts.filter((a) => a.reachedGate === 1).length;
  const riskFail = attempts.filter((a) => a.reachedGate === 2).length;
  const oosFail = attempts.filter((a) => a.reachedGate === 3).length;
  const reasonTag = stopReason === 'ai_error'
    ? 'Stopped (AI error)'
    : stopReason === 'user_stopped'
      ? 'Stopped'
      : stopReason === 'target_reached'
        ? 'Target reached'
        : stopReason === 'time_budget'
          ? `${config.timeBudgetMin}m budget reached`
          : 'Complete';

  const lines: string[] = [
    `### Backtest Loop · ${reasonTag}`,
    `**${symbol} ${timeframe}** (${barCount.toLocaleString()} bars · ${config.oosPct}% unseen OOS) — tested **${attempts.length}** candidates in **${fmtElapsed(elapsedMs)}**.`,
  ];
  if (stopReason === 'ai_error' && attempts.length === 0) {
    return lines.join('\n');
  }
  lines.push(`**${winners.length} passed OOS** · Trades: ${tradesFail} · Perf: ${perfFail} · Risk: ${riskFail} · OOS: ${oosFail}.`);
  if (error && stopReason !== 'ai_error') {
    lines.push('');
    lines.push(`> **Note:** ${error}`);
  }

  if (winners.length > 0) {
    lines.push('');
    lines.push('| Strategy | OOS | IS→OOS PF | DD |');
    lines.push('| :--- | :---: | :---: | :---: |');
    for (const w of winners.slice(0, 5)) {
      lines.push(
        `| #${w.attemptNo} ${shortName(w.name)} | **${w.oosHoldUpScore}** | ${w.isMetrics?.profitFactor.toFixed(2) ?? '—'}→**${w.oosMetrics?.profitFactor.toFixed(2) ?? '—'}** | -${w.oosMetrics?.maxDrawdownPct.toFixed(1) ?? '0'}% |`,
      );
    }
    lines.push('');
    lines.push('Open **Backtest → Loop** to inspect equity curves, stress-test prop rules, or add a winner to your chart.');
    return lines.join('\n');
  }

  const runners = rankClosestRunnerUps(attempts, 5);
  if (runners.length > 0) {
    lines.push('');
    lines.push('Closest runner-ups (full breakdown in **Backtest → Loop**):');
    lines.push('');
    lines.push('| Strategy | IS PF | DD | Blocked |');
    lines.push('| :--- | :---: | :---: | :--- |');
    for (const r of runners) {
      const m = r.isMetrics!;
      lines.push(
        `| #${r.attemptNo} ${shortName(r.name)} | ${m.profitFactor.toFixed(2)} | -${m.maxDrawdownPct.toFixed(1)}% | ${r.failedReason ?? '—'} |`,
      );
    }
    lines.push('');
    const tip = barCount >= 40_000 && perfFail > 0
      ? `**Next step:** ${barCount.toLocaleString()} bars spans multiple years of regimes — inspect a runner-up in **Backtest → Loop**, or test a 20k-bar window / longer time budget.`
      : '**Next step:** Inspect any runner-up in **Backtest → Loop** (1-click Report / Code), or reply here to relax criteria and continue.';
    lines.push(tip);
  } else {
    lines.push('');
    lines.push('No candidate generated enough trades on this history slice. Try relaxing your minimum trade count in **Backtest → Loop**.');
  }

  return lines.join('\n');
}
