import type {
  PropFirmMatchItem, PropFirmMatchSummary, PropFirmRule, StressSamplePath,
  StressSizingPoint, StressTestRequest, StressTestResult, StressTradeInput,
} from './backtest-stress.types';

export const DEFAULT_PROP_FIRM_PRESETS: readonly PropFirmRule[] = [
  { id: 'ftmo-2step-100k', firm: 'FTMO', name: '2-Step 100K', accountSize: 100_000, targetPct: 10, phase2TargetPct: 5, dailyDdPct: 5, maxDdPct: 10, trailingDd: false, minTradingDays: 4, maxCalendarDays: 90, feeUsd: 580, payoutSplitPct: 80 },
  { id: 'ftmo-1step-200k', firm: 'FTMO', name: '1-Step 200K', accountSize: 200_000, targetPct: 10, phase2TargetPct: null, dailyDdPct: 3, maxDdPct: 10, trailingDd: true, minTradingDays: 4, maxCalendarDays: 90, feeUsd: 950, payoutSplitPct: 80 },
  { id: 'the5ers-high-100k', firm: 'The5ers', name: 'High Stakes 100K', accountSize: 100_000, targetPct: 8, phase2TargetPct: 5, dailyDdPct: 5, maxDdPct: 10, trailingDd: false, minTradingDays: 3, maxCalendarDays: 90, feeUsd: 495, payoutSplitPct: 80 },
  { id: 'fundingpips-1step-100k', firm: 'FundingPips', name: '1-Step 100K', accountSize: 100_000, targetPct: 10, phase2TargetPct: null, dailyDdPct: 4, maxDdPct: 6, trailingDd: true, minTradingDays: 3, maxCalendarDays: 90, feeUsd: 529, payoutSplitPct: 80 },
  { id: 'fundingtraders-100k', firm: 'Funding Traders', name: '2-Step 100K', accountSize: 100_000, targetPct: 10, phase2TargetPct: 5, dailyDdPct: 4, maxDdPct: 8, trailingDd: false, minTradingDays: 4, maxCalendarDays: 90, feeUsd: 549, payoutSplitPct: 80 },
];

const MULTIPLIERS = [0.25, 0.5, 0.75, 1.0, 1.25, 1.5, 1.75, 2.0];
const CURVE_PTS = 40;

function deriveRuleSeed(baseSeed: number, ruleId: string): number {
  let h = (2166136261 ^ baseSeed) >>> 0;
  for (let i = 0; i < ruleId.length; i += 1) {
    h ^= ruleId.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h || 1;
}

function makeRng(seed: number): () => number {
  let x = (seed >>> 0) || 0x9e3779b9;
  return () => {
    x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
    return (x >>> 0) / 0x1_0000_0000;
  };
}

function pctSorted(arr: number[], p: number): number {
  if (arr.length === 0) return 0;
  const i = Math.round((Math.max(0, Math.min(100, p)) / 100) * (arr.length - 1));
  return arr[Math.min(arr.length - 1, i)];
}

function wilson(passed: number, total: number): [number, number] {
  if (total === 0) return [0, 0];
  const p = passed / total, z = 1.96, z2 = z * z, d = 1 + z2 / total;
  const c = (p + z2 / (2 * total)) / d;
  const m = (z * Math.sqrt((p * (1 - p) + z2 / (4 * total)) / total)) / d;
  return [Math.max(0, (c - m) * 100), Math.min(100, (c + m) * 100)];
}

const robustness = (pr: number) => (pr >= 70 ? 'Robust' : pr >= 45 ? 'Moderate' : pr >= 20 ? 'Fragile' : 'Unlikely');

function estimateTpd(trades: readonly StressTradeInput[]): number {
  if (trades.length < 2) return 1.5;
  let lo = Infinity, hi = -Infinity;
  for (const t of trades) { lo = Math.min(lo, t.entryTime, t.exitTime); hi = Math.max(hi, t.entryTime, t.exitTime); }
  return Math.max(0.25, Math.min(18, trades.length / Math.max(1, Math.max(1, (hi - lo) / 86_400) * (5 / 7))));
}

function simPhase(rets: number[], targetPct: number, rule: PropFirmRule, mult: number, tpd: number, maxDays: number, rand: () => number, rawOut: number[] | null) {
  let eq = 0, hwm = 0, pdd = 0, active = 0, carry = 0;
  for (let day = 1; day <= maxDays; day += 1) {
    const startEq = eq;
    carry += tpd;
    const n = Math.floor(carry);
    carry -= n;
    if (n > 0) active += 1;
    for (let k = 0; k < n; k += 1) {
      eq += rets[Math.floor(rand() * rets.length)] * mult;
      if (eq > hwm) hwm = eq;
      const dd = Math.max(0, (rule.trailingDd ? hwm : 0) - eq);
      if (dd > pdd) pdd = dd;
      if (rule.dailyDdPct > 0 && startEq - eq >= rule.dailyDdPct) { rawOut?.push(eq); return { outcome: 'd' as const, used: day, pdd }; }
      if (rule.maxDdPct > 0 && dd >= rule.maxDdPct) { rawOut?.push(eq); return { outcome: 'm' as const, used: day, pdd }; }
      if (eq >= targetPct && active >= rule.minTradingDays) { rawOut?.push(eq); return { outcome: 'p' as const, used: day, pdd }; }
    }
    rawOut?.push(eq);
    if (eq >= targetPct && active >= rule.minTradingDays) return { outcome: 'p' as const, used: day, pdd };
  }
  return { outcome: 's' as const, used: maxDays, pdd };
}

function simFundedPayoutProb(rets: number[], rule: PropFirmRule, mult: number, tpd: number, sims: number, seed: number): number {
  const rand = makeRng((seed ^ 0x517cc1b7) >>> 0);
  const fundedRule = { ...rule, minTradingDays: 1 };
  let paid = 0;
  for (let i = 0; i < sims; i += 1) {
    if (simPhase(rets, 5, fundedRule, mult, tpd, 60, rand, null).outcome === 'p') paid += 1;
  }
  return paid / Math.max(1, sims);
}

function simBatch(rets: number[], rule: PropFirmRule, mult: number, tpd: number, sims: number, seed: number, keepCurves: boolean) {
  const rand = makeRng(seed);
  const maxDays = Math.max(rule.maxCalendarDays, rule.minTradingDays, 5);
  let passed = 0, dailyF = 0, maxF = 0, slowF = 0;
  const passDays: number[] = [], peakDds: number[] = [], samplePaths: StressSamplePath[] = [];
  const stride = Math.max(1, Math.floor(sims / 36));

  for (let i = 0; i < sims; i += 1) {
    const rec = keepCurves && i % stride === 0 && samplePaths.length < 36;
    const raw: number[] | null = rec ? [0] : null;
    const p1 = simPhase(rets, rule.targetPct, rule, mult, tpd, maxDays, rand, raw);
    let outcome = p1.outcome, used = p1.used, pdd = p1.pdd;
    if (outcome === 'p' && rule.phase2TargetPct && rule.phase2TargetPct > 0) {
      const rem = Math.max(rule.minTradingDays, 5, maxDays - p1.used);
      const p2 = simPhase(rets, rule.phase2TargetPct, rule, mult, tpd, rem, rand, null);
      outcome = p2.outcome; used = p1.used + p2.used; pdd = Math.max(p1.pdd, p2.pdd);
    }
    peakDds.push(pdd);
    if (outcome === 'p') { passed += 1; passDays.push(used); }
    else if (outcome === 'd') dailyF += 1;
    else if (outcome === 'm') maxF += 1;
    else slowF += 1;

    if (rec && raw) {
      const last = Math.max(0, raw.length - 1);
      const pts = raw.length <= CURVE_PTS
        ? raw.map((v) => Math.round(v * 100) / 100)
        : Array.from({ length: CURVE_PTS }, (_, j) => Math.round(raw[Math.floor((j * last) / (CURVE_PTS - 1))] * 100) / 100);
      samplePaths.push({ passed: outcome === 'p', daysUsed: used, points: pts });
    }
  }
  const medianPath = samplePaths.length === 0 ? [] : Array.from({ length: CURVE_PTS }, (_, j) => {
    const col = samplePaths.map((s) => s.points[Math.min(j, s.points.length - 1)]).sort((a, b) => a - b);
    return Math.round(pctSorted(col, 50) * 100) / 100;
  });
  return { passed, dailyF, maxF, slowF, passDays: passDays.sort((a, b) => a - b), peakDds: peakDds.sort((a, b) => a - b), samplePaths, medianPath };
}

function calcEv(pr: number, pPay: number, rule: PropFirmRule) {
  const split = Math.max(0.1, Math.min(1, rule.payoutSplitPct / 100));
  const pp = Math.min(0.98, Math.max(0, pPay));
  const singlePayout = rule.accountSize * 0.05 * split;
  const expectedPayouts = pp + pp * pp + pp * pp * pp;
  const attempts = pr > 0.01 ? Math.min(50, 1 / pr) : 50;
  const fees = attempts * rule.feeUsd;
  return { attempts, fees, payoutPct: pp * 100, ev: expectedPayouts * singlePayout - fees };
}

export function runJsFallbackStressTest(req: StressTestRequest): StressTestResult {
  const t0 = performance.now();
  const cap = req.initialCapital > 0 ? req.initialCapital : 10_000;
  const rets = req.trades.filter((t) => Number.isFinite(t.netPnl)).map((t) => (t.netPnl / cap) * 100);
  if (rets.length < 3) throw new Error('Need at least 3 closed trades to run a Monte Carlo stress test.');
  const sims = Math.max(200, Math.min(10_000, Math.round(req.simulations)));
  const tpd = estimateTpd(req.trades);
  const rSeed = deriveRuleSeed(req.seed, req.rule.id);
  const b = simBatch(rets, req.rule, 1, tpd, sims, rSeed, true);
  const failed = sims - b.passed, pr = b.passed / sims;
  const [ciLo, ciHi] = wilson(b.passed, sims);
  const pPay = simFundedPayoutProb(rets, req.rule, 1, tpd, Math.max(300, Math.min(800, Math.round(sims / 2))), rSeed);
  const ev = calcEv(pr, pPay, req.rule);
  const sweepSims = Math.max(300, Math.min(800, Math.round(sims / 2)));
  const sizingSweep: StressSizingPoint[] = MULTIPLIERS.map((m, i) => {
    if (Math.abs(m - 1) < 1e-9) {
      return { multiplier: m, passRatePct: Math.round(pr * 1000) / 10, expectedValueUsd: Math.round(ev.ev), isBestPass: false, isBestEv: false };
    }
    const mSeed = (rSeed + (i + 1) * 9973) >>> 0;
    const sb = simBatch(rets, req.rule, m, tpd, sweepSims, mSeed, false);
    const spr = sb.passed / sweepSims;
    const mPay = simFundedPayoutProb(rets, req.rule, m, tpd, Math.max(150, Math.round(sweepSims / 2)), mSeed);
    return { multiplier: m, passRatePct: Math.round(spr * 1000) / 10, expectedValueUsd: Math.round(calcEv(spr, mPay, req.rule).ev), isBestPass: false, isBestEv: false };
  });
  let bp = 0, bev = 0;
  sizingSweep.forEach((s, i) => { if (s.passRatePct > sizingSweep[bp].passRatePct) bp = i; if (s.expectedValueUsd > sizingSweep[bev].expectedValueUsd) bev = i; });
  sizingSweep[bp].isBestPass = true; sizingSweep[bev].isBestEv = true;
  const fd = Math.max(1, failed);
  return {
    rule: req.rule, simulations: sims, passedCount: b.passed, failedCount: failed,
    passRatePct: Math.round(pr * 1000) / 10, ci95LowPct: Math.round(ciLo * 10) / 10, ci95HighPct: Math.round(ciHi * 10) / 10,
    robustness: robustness(pr * 100), medianDaysToPass: Math.round(pctSorted(b.passDays, 50)),
    avgDaysToPass: b.passDays.length ? Math.round((b.passDays.reduce((a, v) => a + v, 0) / b.passDays.length) * 10) / 10 : 0,
    expectedAttempts: Math.round(ev.attempts * 10) / 10, expectedFeesUsd: Math.round(ev.fees),
    payoutOnceFundedPct: Math.round(ev.payoutPct * 10) / 10, expectedValueUsd: Math.round(ev.ev),
    mcMaxDdP50Pct: Math.round(pctSorted(b.peakDds, 50) * 10) / 10, mcMaxDdP95Pct: Math.round(pctSorted(b.peakDds, 95) * 10) / 10,
    mcMaxDdP99Pct: Math.round(pctSorted(b.peakDds, 99) * 10) / 10, riskOfRuinPct: Math.round(((b.dailyF + b.maxF) / sims) * 1000) / 10,
    failureBreakdown: { dailyDdPct: failed ? Math.round((b.dailyF / fd) * 1000) / 10 : 0, maxDdPct: failed ? Math.round((b.maxF / fd) * 1000) / 10 : 0, tooSlowPct: failed ? Math.round((b.slowF / fd) * 1000) / 10 : 0 },
    samplePaths: b.samplePaths, medianPath: b.medianPath, sizingSweep,
    durationMs: Math.round((performance.now() - t0) * 10) / 10, engine: 'js-fallback',
  };
}

export function runJsFallbackPropMatch(trades: readonly StressTradeInput[], initialCapital: number, simulations = 1_000, seed = 20260701): PropFirmMatchSummary {
  const t0 = performance.now();
  const cap = initialCapital > 0 ? initialCapital : 10_000;
  const rets = trades.filter((t) => Number.isFinite(t.netPnl)).map((t) => (t.netPnl / cap) * 100);
  if (rets.length < 3) throw new Error('Need at least 3 closed trades to run prop-firm matching.');
  const tpd = estimateTpd(trades);
  const paySims = Math.max(300, Math.min(800, Math.round(simulations / 2)));
  const matches: PropFirmMatchItem[] = DEFAULT_PROP_FIRM_PRESETS.map((rule) => {
    const rSeed = deriveRuleSeed(seed, rule.id);
    const b = simBatch(rets, rule, 1, tpd, simulations, rSeed, true);
    const pr = b.passed / simulations;
    const [lo, hi] = wilson(b.passed, simulations);
    const pPay = simFundedPayoutProb(rets, rule, 1, tpd, paySims, rSeed);
    const ev = calcEv(pr, pPay, rule);
    return {
      rule, passRatePct: Math.round(pr * 1000) / 10, ci95LowPct: Math.round(lo * 10) / 10, ci95HighPct: Math.round(hi * 10) / 10,
      robustness: robustness(pr * 100), medianDaysToPass: Math.round(pctSorted(b.passDays, 50)),
      expectedFeesUsd: Math.round(ev.fees), expectedValueUsd: Math.round(ev.ev),
      mcMaxDdP95Pct: Math.round(pctSorted(b.peakDds, 95) * 10) / 10, medianPath: b.medianPath,
    };
  }).sort((a, b) => b.passRatePct - a.passRatePct);
  return {
    passedFirms: matches.filter((m) => m.passRatePct >= 50).length,
    totalFirms: matches.length, simulationsPerFirm: simulations,
    durationMs: Math.round((performance.now() - t0) * 10) / 10, matches, engine: 'js-fallback',
  };
}
