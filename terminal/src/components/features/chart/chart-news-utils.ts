import {
  normalizeImpact,
  parseEventTimeMs,
  symbolCurrencies,
} from '@/lib/history/economic-calendar-utils';
import { eventUtcMsToChartSec, snapEventToBarSlot } from '@/lib/market/chart-time-utils';
import type { EconomicCalendarEvent } from '@/lib/bridge/mt5-mappers';

export interface ChartNewsItem {
  ev: EconomicCalendarEvent;
  eventMs: number;
  chartSec: number;
  slotSec: number;
  impact: 'high' | 'medium';
  ccy: string;
}

export interface ChartNewsCluster {
  id: string;
  x: number;
  slotSec: number;
  primaryMs: number;
  maxImpact: 'high' | 'medium';
  currencies: string[];
  items: ChartNewsItem[];
  allPast: boolean;
}

/**
 * Combines `this` and `next` week calendar arrays, deduplicates releases, filters to
 * High/Medium impact events relevant to `symbol`, and projects timestamps into chart `bar.time` space.
 */
export function filterRelevantChartNews(
  events: ReadonlyArray<EconomicCalendarEvent>,
  symbol: string,
  brokerOffsetSec: number | null,
  stepSec: number,
): ChartNewsItem[] {
  const mapped = symbolCurrencies(symbol);
  const allowed = new Set(mapped.length > 0 ? mapped : ['USD']);
  const seen = new Set<string>();
  const out: ChartNewsItem[] = [];

  for (const ev of events) {
    const level = normalizeImpact(ev.impact);
    if (level !== 'high' && level !== 'medium') continue;
    const ccy = ev.country.trim().toUpperCase();
    if (!allowed.has(ccy)) continue;
    const key = `${ev.date}|${ccy}|${ev.title}`;
    if (seen.has(key)) continue;
    seen.add(key);

    const eventMs = parseEventTimeMs(ev.date);
    if (eventMs === null) continue;
    const chartSec = eventUtcMsToChartSec(eventMs, brokerOffsetSec);
    out.push({
      ev,
      eventMs,
      chartSec,
      slotSec: snapEventToBarSlot(chartSec, stepSec),
      impact: level,
      ccy,
    });
  }

  out.sort((a, b) => a.eventMs - b.eventMs || (a.impact === 'high' ? -1 : 1));
  return out;
}

/** Groups visible chart news markers falling in the same candle or within `minGapPx` horizontally. */
export function clusterVisibleNews(
  items: ReadonlyArray<ChartNewsItem>,
  projectX: (slotSec: number) => number | null,
  plotWidth: number,
  nowMs: number,
  minGapPx = 22,
): ChartNewsCluster[] {
  if (plotWidth <= 0 || items.length === 0) return [];

  const projected: Array<{ item: ChartNewsItem; x: number }> = [];
  for (const item of items) {
    const x = projectX(item.slotSec);
    if (x === null || !Number.isFinite(x)) continue;
    if (x < -12 || x > plotWidth + 12) continue;
    projected.push({ item, x });
  }
  projected.sort((a, b) => a.x - b.x || a.item.eventMs - b.item.eventMs);

  const clusters: ChartNewsCluster[] = [];
  for (const entry of projected) {
    const prev = clusters[clusters.length - 1];
    if (prev && (entry.item.slotSec === prev.slotSec || Math.abs(entry.x - prev.x) < minGapPx)) {
      const nextCount = prev.items.length + 1;
      prev.x = (prev.x * prev.items.length + entry.x) / nextCount;
      prev.items.push(entry.item);
      if (entry.item.impact === 'high') prev.maxImpact = 'high';
      if (!prev.currencies.includes(entry.item.ccy)) prev.currencies.push(entry.item.ccy);
      prev.allPast = prev.allPast && entry.item.eventMs < nowMs - 60_000;
      continue;
    }
    clusters.push({
      id: `${entry.item.slotSec}-${entry.item.ccy}-${clusters.length}`,
      x: entry.x,
      slotSec: entry.item.slotSec,
      primaryMs: entry.item.eventMs,
      maxImpact: entry.item.impact,
      currencies: [entry.item.ccy],
      items: [entry.item],
      allPast: entry.item.eventMs < nowMs - 60_000,
    });
  }

  for (const c of clusters) {
    c.items.sort((a, b) => (a.impact === b.impact ? a.eventMs - b.eventMs : a.impact === 'high' ? -1 : 1));
    c.x = Math.round(c.x);
  }
  return clusters;
}
