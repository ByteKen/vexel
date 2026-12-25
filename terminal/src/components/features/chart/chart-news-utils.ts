import {
  normalizeImpact,
  parseEventTimeMs,
  symbolCurrencies,
} from '@/lib/history/economic-calendar-utils';
import { eventUtcMsToChartSec, snapEventToBarSlot } from '@/lib/market/chart-time-utils';
import type { EconomicCalendarEvent } from '@/lib/bridge/mt5-mappers';
import type { ChartPinImpactMode } from '@/stores/economic-calendar-state';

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
  anchorX: number;
  slotSec: number;
  primaryMs: number;
  maxImpact: 'high' | 'medium';
  highCount: number;
  mediumCount: number;
  currencies: string[];
  items: ChartNewsItem[];
  allPast: boolean;
}

/**
 * Combines `this` and `next` week calendar arrays, deduplicates releases, filters to
 * High (or High + Medium) events relevant to `symbol`, and projects timestamps into chart `bar.time` space.
 */
export function filterRelevantChartNews(
  events: ReadonlyArray<EconomicCalendarEvent>,
  symbol: string,
  brokerOffsetSec: number | null,
  stepSec: number,
  impactMode: ChartPinImpactMode = 'med+',
): ChartNewsItem[] {
  const mapped = symbolCurrencies(symbol);
  const allowed = new Set(mapped.length > 0 ? mapped : ['USD']);
  const seen = new Set<string>();
  const out: ChartNewsItem[] = [];

  for (const ev of events) {
    const level = normalizeImpact(ev.impact);
    if (impactMode === 'high') {
      if (level !== 'high') continue;
    } else if (level !== 'high' && level !== 'medium') {
      continue;
    }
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

/**
 * Groups visible chart news markers sharing the same candle slot or within `minGapPx` of the
 * cluster's anchor X (prevents distant events from chaining together and tainting medium pins).
 */
export function clusterVisibleNews(
  items: ReadonlyArray<ChartNewsItem>,
  projectX: (slotSec: number) => number | null,
  plotWidth: number,
  nowMs: number,
  minGapPx = 18,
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
    const sameSlot = Boolean(prev && entry.item.slotSec === prev.slotSec);
    const withinAnchor = Boolean(prev && Math.abs(entry.x - prev.anchorX) < minGapPx);
    if (prev && (sameSlot || withinAnchor)) {
      const nextCount = prev.items.length + 1;
      prev.x = (prev.x * prev.items.length + entry.x) / nextCount;
      prev.items.push(entry.item);
      if (entry.item.impact === 'high') {
        prev.maxImpact = 'high';
        prev.highCount += 1;
      } else {
        prev.mediumCount += 1;
      }
      if (!prev.currencies.includes(entry.item.ccy)) prev.currencies.push(entry.item.ccy);
      prev.allPast = prev.allPast && entry.item.eventMs < nowMs - 60_000;
      continue;
    }
    const isHigh = entry.item.impact === 'high';
    clusters.push({
      id: `${entry.item.slotSec}-${entry.item.ccy}-${clusters.length}`,
      x: entry.x,
      anchorX: entry.x,
      slotSec: entry.item.slotSec,
      primaryMs: entry.item.eventMs,
      maxImpact: entry.item.impact,
      highCount: isHigh ? 1 : 0,
      mediumCount: isHigh ? 0 : 1,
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
