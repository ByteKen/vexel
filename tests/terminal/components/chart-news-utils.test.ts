import { describe, expect, it } from 'vitest';
import { clusterVisibleNews, filterRelevantChartNews } from '@/components/features/chart/chart-news-utils';
import type { EconomicCalendarEvent } from '@/lib/bridge/mt5-mappers';

const SAMPLE: EconomicCalendarEvent[] = [
  { title: 'Initial Jobless Claims', country: 'USD', date: '2026-12-24T13:30:00Z', impact: 'High', actual: '', forecast: '184K', previous: '181K' },
  { title: 'Continuing Jobless Claims', country: 'USD', date: '2026-12-24T13:30:00Z', impact: 'Medium', actual: '', forecast: '1.699M', previous: '1.683M' },
  { title: 'MBA Mortgage Applications', country: 'USD', date: '2026-12-24T16:00:00Z', impact: 'Medium', actual: '', forecast: '1.2%', previous: '0.8%' },
  { title: 'Redbook Index', country: 'USD', date: '2026-12-24T17:00:00Z', impact: 'Low', actual: '', forecast: '', previous: '' },
];

describe('chart-news-utils', () => {
  it('filters strictly to High impact when impactMode is high and preserves Medium in med+ mode', () => {
    const highOnly = filterRelevantChartNews(SAMPLE, 'GOLD', 0, 900, 'high');
    expect(highOnly.map((i) => i.ev.title)).toEqual(['Initial Jobless Claims']);

    const medPlus = filterRelevantChartNews(SAMPLE, 'GOLD', 0, 900, 'med+');
    expect(medPlus.map((i) => i.impact)).toEqual(['high', 'medium', 'medium']);
  });

  it('keeps separate Medium clusters amber and tracks highCount vs mediumCount accurately', () => {
    const items = filterRelevantChartNews(SAMPLE, 'GOLD', 0, 900, 'med+');
    const slotToX = (slot: number) => (slot === items[0].slotSec ? 100 : 180);
    const clusters = clusterVisibleNews(items, slotToX, 600, Date.parse('2026-12-25T04:00:00Z'), 18);

    expect(clusters).toHaveLength(2);
    expect(clusters[0]).toMatchObject({ maxImpact: 'high', highCount: 1, mediumCount: 1 });
    expect(clusters[1]).toMatchObject({ maxImpact: 'medium', highCount: 0, mediumCount: 1 });
  });

  it('prevents distant medium events from chaining into a high cluster across wide time spans', () => {
    const chain: EconomicCalendarEvent[] = [
      { title: 'CPI y/y', country: 'USD', date: '2026-12-24T10:00:00Z', impact: 'High', actual: '', forecast: '', previous: '' },
      { title: 'Med 1', country: 'USD', date: '2026-12-24T11:00:00Z', impact: 'Medium', actual: '', forecast: '', previous: '' },
      { title: 'Med 2', country: 'USD', date: '2026-12-24T12:00:00Z', impact: 'Medium', actual: '', forecast: '', previous: '' },
    ];
    const items = filterRelevantChartNews(chain, 'GOLD', 0, 3600, 'med+');
    const coords = new Map([
      [items[0].slotSec, 100],
      [items[1].slotSec, 114],
      [items[2].slotSec, 128],
    ]);
    const clusters = clusterVisibleNews(items, (s) => coords.get(s) ?? null, 600, 0, 18);
    expect(clusters).toHaveLength(2);
    expect(clusters[1]).toMatchObject({ maxImpact: 'medium', highCount: 0, mediumCount: 1 });
  });
});
