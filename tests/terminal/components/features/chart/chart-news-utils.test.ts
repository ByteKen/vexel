import { describe, expect, it } from 'vitest';
import { clusterVisibleNews, filterRelevantChartNews } from '@/components/features/chart/chart-news-utils';
import type { EconomicCalendarEvent } from '@/lib/bridge/mt5-mappers';

const SAMPLE: EconomicCalendarEvent[] = [
  { title: 'Non-Farm Payrolls', country: 'USD', date: '2026-12-04T13:30:00Z', impact: 'High', forecast: '185K', previous: '175K' },
  { title: 'Non-Farm Payrolls', country: 'USD', date: '2026-12-04T13:30:00Z', impact: 'High', forecast: '185K', previous: '175K' },
  { title: 'Unemployment Rate', country: 'USD', date: '2026-12-04T13:30:00Z', impact: 'Medium', forecast: '4.1%', previous: '4.1%' },
  { title: 'ISM Services PMI', country: 'USD', date: '2026-12-04T15:00:00Z', impact: 'High', forecast: '55.2', previous: '56.0' },
  { title: 'Baker Hughes Oil Rig', country: 'USD', date: '2026-12-04T18:00:00Z', impact: 'Low', forecast: '', previous: '479' },
  { title: 'ECB Speech', country: 'EUR', date: '2026-12-04T14:00:00Z', impact: 'High', forecast: '', previous: '' },
];

describe('chart-news-utils', () => {
  it('filters to active symbol currencies, skips low impact, and deduplicates events', () => {
    const items = filterRelevantChartNews(SAMPLE, 'XAUUSD', 7200, 900);
    expect(items).toHaveLength(3);
    expect(items.every((i) => i.ccy === 'USD')).toBe(true);
    expect(items[0].ev.title).toBe('Non-Farm Payrolls');
    expect(items[0].slotSec).toBe(Date.UTC(2026, 11, 4, 15, 30, 0) / 1000);
  });

  it('clusters simultaneous and closely spaced events while keeping high impact first', () => {
    const items = filterRelevantChartNews(SAMPLE, 'EURUSD', 0, 900);
    const baseSec = Date.UTC(2026, 11, 4, 13, 30, 0) / 1000;
    // Map each 15m slot to 40px apart -> 13:30 at 100px, 14:00 at 180px, 15:00 at 340px
    const projectX = (slotSec: number) => 100 + ((slotSec - baseSec) / 900) * 40;
    const nowMs = Date.UTC(2026, 11, 4, 12, 0, 0);

    const clusters = clusterVisibleNews(items, projectX, 800, nowMs, 22);
    expect(clusters).toHaveLength(3);
    expect(clusters[0].items).toHaveLength(2);
    expect(clusters[0].maxImpact).toBe('high');
    expect(clusters[0].items[0].ev.title).toBe('Non-Farm Payrolls');
    expect(clusters[0].allPast).toBe(false);

    // Zoomed way out (5px per 15m): 13:30 (100px) and 14:00 (110px) merge into one cluster
    const zoomedOut = clusterVisibleNews(items, (s) => 100 + ((s - baseSec) / 900) * 5, 800, nowMs, 22);
    expect(zoomedOut).toHaveLength(2);
    expect(zoomedOut[0].currencies).toEqual(['USD', 'EUR']);
  });
});
