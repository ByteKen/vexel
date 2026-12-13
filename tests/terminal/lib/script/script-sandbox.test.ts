import { describe, expect, it } from 'vitest';
import { MAX_SCRIPT_SOURCE_BYTES } from '@/lib/script/script-lexer';
import { evaluateScript } from '@/lib/script/script-runtime';
import type { Bar } from '@/lib/market/market.types';

const BARS: Bar[] = [
  { time: 1_700_000_000, open: 100, high: 102, low: 99, close: 101, volume: 50 },
  { time: 1_700_000_300, open: 101, high: 103, low: 100, close: 102, volume: 60 },
];
const OPTS = { symbol: 'XAUUSD', timeframe: '5m' as const, mintick: 0.01 };

describe('Script sandbox hardening', () => {
  it('blocks Object.prototype property leaks on constant namespaces', () => {
    for (const expr of ['color.toString', 'color.constructor', 'math.valueOf', 'toString.constructor']) {
      const res = evaluateScript(`indicator("Leak")\nx = ${expr}\nplot(close)`, BARS, OPTS);
      expect(res.ok, `${expr} should be rejected`).toBe(false);
      expect(res.error?.message).toMatch(/Unknown property/i);
    }
  });

  it('rejects oversized script source payloads before lexing', () => {
    const huge = 'x = close\n'.repeat(Math.ceil((MAX_SCRIPT_SOURCE_BYTES + 128) / 10));
    const res = evaluateScript(huge, BARS, OPTS);
    expect(res.ok).toBe(false);
    expect(res.error?.message).toMatch(/maximum size/i);
  });
});
