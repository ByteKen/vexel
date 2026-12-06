import { describe, expect, it } from 'vitest';
import { buildJournalFilename, filterJournalEntries } from '@/lib/history/journal-export-utils';
import type { JournalEntry } from '@/lib/drawings/drawing.types';

const ENTRIES: JournalEntry[] = [
  {
    id: 'j1',
    symbol: 'BTCUSD',
    timeframe: '5m',
    tag: 'OB Retest',
    title: 'NY Open Sweep!',
    grade: 'A+',
    bias: 'BULLISH',
    outcome: 'WIN',
    note: 'Clean sweep into 5m demand.',
    pinnedDrawings: 2,
    screenshotDataUrl: 'data:image/png;base64,AAA',
    createdAtUtc: '2026-12-06T09:15:00Z',
  },
  {
    id: 'j2',
    symbol: 'GOLD',
    timeframe: '15m',
    tag: 'FVG Fill',
    grade: 'B',
    bias: 'BEARISH',
    outcome: 'LOSS',
    note: 'Stopped before London close.',
    pinnedDrawings: 0,
    createdAtUtc: '2026-12-05T15:00:00Z',
  },
];

describe('journal-export-utils', () => {
  it('builds safe filenames for raw charts and composite journal cards', () => {
    expect(buildJournalFilename(ENTRIES[0], 'card')).toBe('vexel-BTCUSD-5m-2026-12-06-ny-open-sweep-card.png');
    expect(buildJournalFilename(ENTRIES[1], 'chart')).toBe('vexel-GOLD-15m-2026-12-05-fvg-fill-chart.png');
  });

  it('filters journal entries by symbol, screenshot presence, outcome, and query', () => {
    expect(filterJournalEntries(ENTRIES, { query: '', filter: 'all', activeSymbol: 'BTCUSD' })).toHaveLength(2);
    expect(filterJournalEntries(ENTRIES, { query: '', filter: 'symbol', activeSymbol: 'BTCUSD' }).map((e) => e.id)).toEqual(['j1']);
    expect(filterJournalEntries(ENTRIES, { query: '', filter: 'shots', activeSymbol: 'GOLD' }).map((e) => e.id)).toEqual(['j1']);
    expect(filterJournalEntries(ENTRIES, { query: '', filter: 'LOSS', activeSymbol: 'BTCUSD' }).map((e) => e.id)).toEqual(['j2']);
    expect(filterJournalEntries(ENTRIES, { query: 'london', filter: 'all', activeSymbol: 'BTCUSD' }).map((e) => e.id)).toEqual(['j2']);
  });
});
