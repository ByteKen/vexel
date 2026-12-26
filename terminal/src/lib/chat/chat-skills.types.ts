export interface AgentSkill {
  id: string;
  slug: string;
  name: string;
  description: string;
  instructions: string;
  builtin?: boolean;
  updatedAtUtc: string;
}

export interface AgentSkillInput {
  id?: string;
  slug: string;
  name: string;
  description: string;
  instructions: string;
}

export const MAX_ATTACHED_SKILLS = 3;
export const MAX_STORED_SKILLS = 40;

const SEED_UTC = '2026-12-20T00:00:00Z';

/** Optional opt-in starter skills — never auto-attached unless explicitly invoked via `/`. */
export const BUILTIN_AGENT_SKILLS: readonly AgentSkill[] = [
  {
    id: 'builtin-backtest-loop',
    slug: 'loop',
    name: 'Backtest Loop',
    description: 'Interview user on direction, unseen OOS holdout & criteria, then launch a background strategy loop.',
    instructions: [
      'You are running Tavi Backtest Loop — a goal-driven autonomous Out-of-Sample strategy discovery workflow:',
      '1. Before starting the loop, inspect what the user already gave you. For anything missing among (a) trade direction (long & short / long only / short only), (b) strategy style & indicators to prefer or avoid (e.g. liquidity sweeps, ORB, volatility squeeze, no EMA/RSI), (c) Never-Seen Out-of-Sample holdout % (15% / 20% / 30% / 40%), (d) qualification criteria (Profit Factor, Max DD %, Closed Trades, Win Rate %, Ulcer Index, Sharpe, Sortino, Monte Carlo P95 DD %, FTMO Pass %), and (e) time budget / target winners (default: stop at 2 OOS winners or 30m; user can pick 15m/30m/1h/4h), call `ask_user_questions` with 2-3 concise multiple-choice questions (mark the best default `recommended: true`).',
      '2. Once answered (or immediately if the user already specified everything), call `start_backtest_loop` with their exact `goal`, `direction`, `oos_pct`, `criteria`, `target_winners` (default 2), `time_budget_min` (default 30), and `sweep_per_idea` (default 6). For prop-firm / funded-challenge requests, use realistic gates aligned to the firm’s real max DD (e.g. `ftmoPassRatePct >= 35`, `mcDrawdown95Pct <= 1.2×` firm static DD or `1.15×` trailing DD such as `12%` for 10% static / `7%` for 6% trailing, `totalTrades >= 35`).',
      '3. Do NOT manually trial-and-error Pine scripts in chat when `/loop` is active — call `start_backtest_loop` to hand control directly to Tavi’s live Chat Activity loop, which streams AI thinking, per-strategy backtests, and the final OOS report in this message.',
    ].join('\n'),
    builtin: true,
    updatedAtUtc: SEED_UTC,
  },
  {
    id: 'builtin-risk-audit',
    slug: 'risk-audit',
    name: 'Risk & Invalidation Audit',
    description: 'Audit SL invalidation, R:R, spread-to-ATR, and catalyst risks before any setup.',
    instructions: [
      'Before endorsing any trade idea, perform a strict risk & invalidation check:',
      '1. Verify invalidation sits beyond true structural swing/zone levels (not mid-range) with spread/ATR margin.',
      '2. Compare spread against ATR(14) and flag elevated execution cost or low-liquidity rollover.',
      '3. Check upcoming high-impact economic calendar events and state clear invalidation + R:R tradeoffs.',
      '4. If risk geometry is weak or ambiguous, say so plainly instead of forcing an entry.',
    ].join('\n'),
    builtin: true,
    updatedAtUtc: SEED_UTC,
  },
  {
    id: 'builtin-pine-v5',
    slug: 'pine-v5',
    name: 'Pine Script v5 Guard',
    description: 'Write clean, non-repainting Pine Script v5 with grouped inputs and alerts.',
    instructions: [
      'When writing Pine Script v5 code for Tavi:',
      '1. Always start with `//@version=5` and avoid repainting (`barmerge.lookahead_off` on `request.security`, confirmed bar closes for signals).',
      '2. Group tunable parameters cleanly with `input.*(..., group=...)` and sensible defaults for the active symbol/timeframe.',
      '3. Include clear visual plots/labels, explicit invalidation/SL/TP logic if requested, and `alertcondition` hooks.',
      '4. Wrap the complete script in a single ```pine code fence followed by brief usage notes.',
    ].join('\n'),
    builtin: true,
    updatedAtUtc: SEED_UTC,
  },
  {
    id: 'builtin-session-brief',
    slug: 'session-brief',
    name: 'Session Prep Brief',
    description: 'Compact pre-session desk brief: HTF bias, key levels, and calendar risks.',
    instructions: [
      'Produce a concise, scannable pre-session desk brief structured as:',
      '1. Market status & multi-timeframe directional context.',
      '2. Compact Markdown table of key upside & downside levels with grounded prices and rationale.',
      '3. Upcoming high/medium-impact economic catalysts for the relevant currency/asset.',
      '4. Clear if/then invalidation triggers to watch during the session.',
    ].join('\n'),
    builtin: true,
    updatedAtUtc: SEED_UTC,
  },
];
