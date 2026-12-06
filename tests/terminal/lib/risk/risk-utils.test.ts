import { describe, expect, it } from 'vitest';
import { SYMBOLS } from '@/constants/symbols';
import {
  calculatePips,
  calculatePositionPnl,
  calculateRiskMetrics,
  calculateRMultiple,
  checkRiskGuards,
  formatSignedMoney,
  roundLots,
} from '@/lib/risk/risk-utils';

describe('risk-utils', () => {
  it('computes pip distance cleanly for gold and fx', () => {
    expect(calculatePips(3736.8, 3731.8, SYMBOLS.XAUUSD.pipSize)).toBeCloseTo(50, 4);
    expect(calculatePips(1.055, 1.053, SYMBOLS.EURUSD.pipSize)).toBeCloseTo(20, 4);
  });

  it('sizes lots from equity percentage and stop distance', () => {
    const res = calculateRiskMetrics({
      equity: 50_000,
      riskPct: 0.5,
      entry: 3736.0,
      stopLoss: 3731.0, // 50 pips -> $500/lot -> 0.50 lots for $250 risk
      takeProfit: 3751.0, // 150 pips -> 3.0 R:R
      spec: SYMBOLS.XAUUSD,
    });
    expect(res.stopPips).toBeCloseTo(50, 4);
    expect(res.suggestedLots).toBe(0.5);
    expect(res.riskUsd).toBeCloseTo(250, 2);
    expect(res.rewardUsd).toBeCloseTo(750, 2);
    expect(res.riskRewardRatio).toBeCloseTo(3, 4);
  });

  it('clamps lot sizes to valid broker bounds', () => {
    expect(roundLots(0.0001)).toBe(0.01);
    expect(roundLots(250)).toBe(100);
    expect(roundLots(0.346)).toBe(0.35);
  });

  it('computes signed position PnL for long and short trades', () => {
    const longPnl = calculatePositionPnl(
      { side: 'LONG', lots: 0.5, entry: 3728.2 },
      3736.85,
      SYMBOLS.XAUUSD,
    );
    expect(longPnl).toBeCloseTo(432.5, 2);

    const shortPnl = calculatePositionPnl(
      { side: 'SHORT', lots: 1.0, entry: 1.0558 },
      1.0543,
      SYMBOLS.EURUSD,
    );
    expect(shortPnl).toBeCloseTo(150, 2);
  });

  it('guards R-multiple against zero risk and formats signed dollars', () => {
    expect(calculateRMultiple(120, 0)).toBe(0);
    expect(calculateRMultiple(360, 250)).toBeCloseTo(1.44, 2);
    expect(formatSignedMoney(-250.5)).toBe('-$250.50');
    expect(formatSignedMoney(1142.5)).toBe('+$1,142.50');
  });

  it('enforces pre-trade lot, spread, and daily drawdown guards', () => {
    const guards = { maxLots: 5, maxSpreadPips: 3.5, maxDailyDrawdownPct: 3.0, requireConfirmation: false };
    expect(checkRiskGuards(1.0, 1.6, 0.4, guards)).toBeNull();
    expect(checkRiskGuards(6.0, 1.6, 0.4, guards)).toContain('Lot size');
    expect(checkRiskGuards(1.0, 4.2, 0.4, guards)).toContain('Spread');
    expect(checkRiskGuards(1.0, 42.0, 0.4, { ...guards, spreadGuardEnabled: false })).toBeNull();
    expect(checkRiskGuards(1.0, 1.6, 3.1, guards)).toContain('drawdown');
  });
});
