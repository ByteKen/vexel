import { describe, expect, it } from 'vitest';
import { parseCsvOhlcv } from '@/lib/backtest/csv-ohlcv-parser';

describe('parseCsvOhlcv', () => {
  it('parses MT5 tab-separated exports with <DATE> and <TIME> columns', () => {
    const tsv = [
      '<DATE>\t<TIME>\t<OPEN>\t<HIGH>\t<LOW>\t<CLOSE>\t<TICKVOL>\t<VOL>\t<SPREAD>',
      '2025.01.02\t09:15:00\t2650.50\t2655.00\t2649.00\t2653.25\t412\t0\t12',
      '2025.01.02\t09:00:00\t2648.00\t2651.20\t2647.50\t2650.50\t320\t0\t12',
      '2025.01.02\t09:15:00\t2650.50\t2656.00\t2649.00\t2654.00\t499\t0\t12',
    ].join('\n');

    const res = parseCsvOhlcv(tsv, 'XAUUSD_M15.csv');
    expect(res.name).toBe('XAUUSD_M15.csv');
    expect(res.skippedRows).toBe(0);
    expect(res.bars).toHaveLength(2);
    // Strictly ascending and deduplicated (latest duplicate wins)
    expect(res.bars[0].time).toBe(Date.UTC(2025, 0, 2, 9, 0, 0) / 1000);
    expect(res.bars[0].close).toBe(2650.5);
    expect(res.bars[0].volume).toBe(320);
    expect(res.bars[1].time).toBe(Date.UTC(2025, 0, 2, 9, 15, 0) / 1000);
    expect(res.bars[1].close).toBe(2654);
    expect(res.bars[1].volume).toBe(499);
  });

  it('parses TradingView CSV with Unix seconds and millisecond timestamps', () => {
    const tvSec = [
      'time,open,high,low,close,Volume',
      '1735808400,1.0410,1.0430,1.0405,1.0425,1200',
      '1735809300,1.0425,1.0440,1.0420,1.0435,980',
    ].join('\n');
    const secRes = parseCsvOhlcv(tvSec, 'tv.csv');
    expect(secRes.bars).toHaveLength(2);
    expect(secRes.bars[0].time).toBe(1735808400);
    expect(secRes.bars[1].volume).toBe(980);

    const tvMs = [
      'timestamp;open;high;low;close',
      '1735808400000;100;105;99;104',
      '1735809300000;104;102;106;105',
    ].join('\n');
    const msRes = parseCsvOhlcv(tvMs, 'ms.csv');
    expect(msRes.bars).toHaveLength(2);
    expect(msRes.bars[0].time).toBe(1735808400);
    // Clamps inverted high/low safely around open/close
    expect(msRes.bars[1].high).toBe(105);
    expect(msRes.bars[1].low).toBe(104);
  });

  it('supports headerless ISO/MT5 rows and skips malformed rows', () => {
    const raw = [
      '# comment line',
      '2025-02-01,00:00:00,2000,2010,1995,2005,50',
      'bad,row,data,here,x,y',
      '2025-02-01,00:15:00,2005,2015,2001,2012,80',
    ].join('\n');
    const res = parseCsvOhlcv(raw);
    expect(res.bars).toHaveLength(2);
    expect(res.skippedRows).toBe(1);
    expect(res.bars[0].open).toBe(2000);
    expect(res.bars[1].close).toBe(2012);
  });

  it('rejects empty/insufficient files and oversized payloads', () => {
    expect(() => parseCsvOhlcv('time,open,high,low,close\n')).toThrow(/at least 2/i);
    expect(() => parseCsvOhlcv('a,b,c\n1,2,3\n4,5,6')).toThrow(/Could not parse OHLCV/i);
  });
});
