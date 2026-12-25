import { describe, expect, it } from 'vitest';
import { encode } from 'uqr';
import {
  buildDrawingsBundle,
  encodeCompactShareCode,
  parseDrawingsBundle,
  TAVI_DRAWINGS_SCHEMA,
} from '@/lib/share/share-drawings-codec';
import {
  encodeCompressedShareCode,
  MAX_QR_PAYLOAD_CHARS,
  parseDrawingsBundleAsync,
} from '@/lib/share/share-drawings-compact';
import type { DrawingItem } from '@/lib/drawings/drawing.types';

const SAMPLE_DRAWINGS: DrawingItem[] = [
  {
    id: 'drw-1',
    symbol: 'GOLD',
    timeframe: '15m',
    kind: 'order-block',
    p1: { time: 1_700_000_000, price: 3620 },
    p2: { time: 1_700_010_000, price: 3630 },
    color: '#089981',
    opacity: 0.25,
    lineWidth: 1.5,
    lineStyle: 'solid',
    extendRight: false,
    label: 'Bull OB',
    locked: false,
    pinnedToAgent: true,
    createdAtMs: 1_700_000_000_000,
  },
  {
    id: 'drw-hidden',
    symbol: 'GOLD',
    timeframe: '15m',
    kind: 'horizontal',
    p1: { time: 1_700_000_000, price: 3650 },
    color: '#ffffff',
    opacity: 1,
    lineWidth: 1,
    lineStyle: 'dashed',
    extendRight: true,
    label: 'PDH',
    locked: false,
    hidden: true,
    pinnedToAgent: false,
    createdAtMs: 1_700_000_000_100,
  },
  {
    id: 'drw-other',
    symbol: 'EURUSD',
    timeframe: '15m',
    kind: 'trendline',
    p1: { time: 1_700_000_000, price: 1.08 },
    p2: { time: 1_700_010_000, price: 1.09 },
    color: '#ffffff',
    opacity: 1,
    lineWidth: 1,
    lineStyle: 'solid',
    extendRight: false,
    label: '',
    locked: false,
    pinnedToAgent: false,
    createdAtMs: 1_700_000_000_200,
  },
];

describe('share-drawings-codec', () => {
  it('builds a clean tavi.drawings.v1 bundle filtered by symbol and visibility', () => {
    const bundle = buildDrawingsBundle('GOLD', '15m', SAMPLE_DRAWINGS, { note: 'NY Killzone' });
    expect(bundle.schema).toBe(TAVI_DRAWINGS_SCHEMA);
    expect(bundle.symbol).toBe('GOLD');
    expect(bundle.timeframe).toBe('15m');
    expect(bundle.note).toBe('NY Killzone');
    expect(bundle.drawings).toHaveLength(1);
    expect(bundle.drawings[0].pinnedToAgent).toBe(false);

    const withHidden = buildDrawingsBundle('GOLD', '15m', SAMPLE_DRAWINGS, { includeHidden: true });
    expect(withHidden.drawings).toHaveLength(2);
  });

  it('round-trips compact TAVI1 setup codes and remaps target symbol cleanly', () => {
    const bundle = buildDrawingsBundle('GOLD', '15m', SAMPLE_DRAWINGS, { includeHidden: true });
    const code = encodeCompactShareCode(bundle);
    expect(code.startsWith('TAVI1:')).toBe(true);

    const parsed = parseDrawingsBundle(code, 'XAUUSD');
    expect(parsed.sourceSymbol).toBe('GOLD');
    expect(parsed.timeframe).toBe('15m');
    expect(parsed.drawings).toHaveLength(2);
    expect(parsed.drawings[0].symbol).toBe('XAUUSD');
    expect(parsed.drawings[0].id).not.toBe('drw-1');
    expect(parsed.drawings[0].label).toBe('Bull OB');
    expect(parsed.drawings[0].kind).toBe('order-block');
  });

  it('rejects malformed payloads and unknown schemas', () => {
    expect(() => parseDrawingsBundle('')).toThrow();
    expect(() => parseDrawingsBundle('{bad json')).toThrow();
    expect(() => parseDrawingsBundle(JSON.stringify({ schema: 'other.v1', drawings: [] }))).toThrow();
  });

  it('compresses drawings into a QR-friendly TAVI2 code and round-trips offline', async () => {
    const many: DrawingItem[] = Array.from({ length: 12 }, (_, idx) => ({
      ...SAMPLE_DRAWINGS[0],
      id: `drw-${idx}`,
      p1: { time: 1_700_000_000 + idx * 900, price: 3620 + idx },
      p2: { time: 1_700_003_600 + idx * 900, price: 3630 + idx },
      label: `OB ${idx + 1}`,
    }));
    const bundle = buildDrawingsBundle('GOLD', '15m', many);
    const legacy = encodeCompactShareCode(bundle);
    const compressed = await encodeCompressedShareCode(bundle);

    expect(compressed.length).toBeLessThan(legacy.length * 0.5);
    expect(compressed.length).toBeLessThan(MAX_QR_PAYLOAD_CHARS);

    const qr = encode(compressed, { ecc: 'L', border: 2 });
    expect(qr.size).toBeGreaterThan(21);

    const decoded = await parseDrawingsBundleAsync(compressed, 'XAUUSD');
    expect(decoded.drawings).toHaveLength(12);
    expect(decoded.drawings[0].symbol).toBe('XAUUSD');
    expect(decoded.drawings[0].kind).toBe('order-block');
    expect(decoded.drawings[11].label).toBe('OB 12');

    // Regression guard: large payloads (> stream highWaterMark) must never deadlock CompressionStream
    const huge: DrawingItem[] = Array.from({ length: 120 }, (_, idx) => ({
      ...SAMPLE_DRAWINGS[0],
      id: `drw-big-${idx}`,
      p1: { time: 1_700_000_000 + idx * 900, price: 3620 + idx * 0.5 },
      p2: { time: 1_700_003_600 + idx * 900, price: 3630 + idx * 0.5 },
      label: `Long descriptive institutional zone label #${idx} with extra text`,
    }));
    const bigCode = await encodeCompressedShareCode(buildDrawingsBundle('GOLD', '15m', huge));
    const bigDecoded = await parseDrawingsBundleAsync(bigCode, 'GOLD');
    expect(bigDecoded.drawings).toHaveLength(120);
  });
});
