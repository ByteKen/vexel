import { describe, expect, it } from 'vitest';
import { getSymbolSpec } from '@/constants/symbols';
import {
  buildPositionTicketPreset,
  inferOrderTypeFromQuote,
} from '@/lib/risk/position-to-ticket-utils';
import type { DrawingItem } from '@/lib/drawings/drawing.types';

function makePositionDrawing(overrides: Partial<DrawingItem> = {}): DrawingItem {
  return {
    id: 'drw-pos-1',
    symbol: 'GOLD',
    timeframe: '15m',
    kind: 'long-position',
    p1: { time: 1765000000, price: 3630.0 },
    p2: { time: 1765009000, price: 3630.0 },
    slPrice: 3620.0,
    tpPrice: 3655.0,
    color: '#089981',
    opacity: 0.14,
    lineWidth: 1,
    lineStyle: 'solid',
    extendRight: false,
    label: '',
    locked: false,
    pinnedToAgent: false,
    createdAtMs: 1000,
    ...overrides,
  };
}

describe('position-to-ticket-utils', () => {
  const spec = getSymbolSpec('GOLD');

  it('infers MARKET, LIMIT, and STOP order types relative to live quote', () => {
    const quote = { bid: 3635.0, ask: 3635.3, mid: 3635.15 };
    expect(inferOrderTypeFromQuote('LONG', 3630.0, quote, spec.pipSize)).toBe('LIMIT');
    expect(inferOrderTypeFromQuote('LONG', 3640.0, quote, spec.pipSize)).toBe('STOP');
    expect(inferOrderTypeFromQuote('LONG', 3635.2, quote, spec.pipSize)).toBe('MARKET');
    expect(inferOrderTypeFromQuote('SHORT', 3640.0, quote, spec.pipSize)).toBe('LIMIT');
    expect(inferOrderTypeFromQuote('SHORT', 3628.0, quote, spec.pipSize)).toBe('STOP');
    expect(inferOrderTypeFromQuote('LONG', 3630.0, null, spec.pipSize)).toBe('LIMIT');
  });

  it('auto-sizes lots from account equity, risk %, SL distance, and maxLots cap', () => {
    const plan = buildPositionTicketPreset({
      drawing: makePositionDrawing(),
      spec,
      liveQuote: { bid: 3636.0, ask: 3636.2, mid: 3636.1 },
      accountEquity: 20_000,
      maxLots: 5,
      fallbackLots: 0.25,
      defaultRiskPct: 0.5,
    });
    expect(plan).not.toBeNull();
    // Risk = $100, SL = 100 pips * $10/pip/lot = $1000/lot => 0.10 lots, R:R = 2.50
    expect(plan!.preset.side).toBe('LONG');
    expect(plan!.preset.orderType).toBe('LIMIT');
    expect(plan!.preset.lots).toBe(0.1);
    expect(plan!.preset.riskPct).toBe(0.5);
    expect(plan!.riskReward).toBeCloseTo(2.5, 2);
    expect(plan!.summary).toContain('LONG LIMIT');
    expect(plan!.summary).toContain('0.10 lots');
    expect(plan!.summary).toContain('2.50R');
  });

  it('falls back to saved ticket lots when account equity is unavailable and respects short-position side', () => {
    const plan = buildPositionTicketPreset({
      drawing: makePositionDrawing({
        kind: 'short-position',
        p1: { time: 1765000000, price: 3640.0 },
        slPrice: 3650.0,
        tpPrice: 3610.0,
      }),
      spec,
      liveQuote: { bid: 3635.0, ask: 3635.2, mid: 3635.1 },
      accountEquity: 0,
      maxLots: 2,
      fallbackLots: 0.35,
    });
    expect(plan).not.toBeNull();
    expect(plan!.preset.side).toBe('SHORT');
    expect(plan!.preset.orderType).toBe('LIMIT');
    expect(plan!.preset.lots).toBe(0.35);
    expect(plan!.preset.riskPct).toBeNull();
    expect(plan!.riskReward).toBeCloseTo(3.0, 2);
  });
});
