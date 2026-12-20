import { ALL_TOOL_ITEMS } from '@/constants/drawing-tools';
import { formatPrice, formatSignedPct } from '@/lib/risk/risk-utils';
import type { DrawingItem } from '@/lib/drawings/drawing.types';
import type { Bar, SymbolCode } from '@/lib/market/market.types';

export interface ObjectTreeFolder {
  id: string;
  symbol: SymbolCode;
  name: string;
  collapsed: boolean;
  hidden: boolean;
  locked: boolean;
}

export interface GroupedObjectTree {
  folders: Array<{ folder: ObjectTreeFolder; items: DrawingItem[] }>;
  ungrouped: DrawingItem[];
  totalCount: number;
}

export interface DataWindowBarMetrics {
  open: string;
  high: string;
  low: string;
  close: string;
  change: string;
  changePct: string;
  range: string;
  rangePips: string;
  volume: string;
  isBull: boolean;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

export function resolveDrawingTreeLabel(item: DrawingItem): string {
  if (item.kind === 'emoji') return 'Emoji';
  const catalogName = ALL_TOOL_ITEMS[item.kind]?.label ?? item.kind;
  const trimmed = item.label?.trim() ?? '';
  if (!trimmed) return catalogName;
  if (item.kind === 'text' || item.kind === 'callout') return trimmed;
  return `${catalogName} · ${trimmed}`;
}

/**
 * Organizes a symbol's drawings into top-to-bottom render order (newest/top layer first),
 * separating folder-grouped drawings from root-level drawings cleanly.
 */
export function groupSymbolDrawingsForTree(
  allDrawings: readonly DrawingItem[],
  allFolders: readonly ObjectTreeFolder[],
  symbol: SymbolCode,
): GroupedObjectTree {
  const symbolDrawings = allDrawings
    .filter((d) => d.symbol === symbol && d.kind !== 'measure')
    .slice()
    .reverse();

  const symbolFolders = allFolders.filter((f) => f.symbol === symbol);
  const folderIds = new Set(symbolFolders.map((f) => f.id));
  const byFolder = new Map<string, DrawingItem[]>();
  for (const f of symbolFolders) byFolder.set(f.id, []);

  const ungrouped: DrawingItem[] = [];
  for (const item of symbolDrawings) {
    if (item.groupId && folderIds.has(item.groupId)) {
      byFolder.get(item.groupId)!.push(item);
    } else {
      ungrouped.push(item);
    }
  }

  return {
    folders: symbolFolders.map((folder) => ({ folder, items: byFolder.get(folder.id) ?? [] })),
    ungrouped,
    totalCount: symbolDrawings.length,
  };
}

export function formatDataWindowDateTime(
  utcSec: number,
  tzOffsetMin: number,
): { date: string; time: string } {
  if (!Number.isFinite(utcSec) || utcSec <= 0) return { date: '—', time: '—' };
  const shifted = new Date((utcSec + tzOffsetMin * 60) * 1000);
  const day = WEEKDAYS[shifted.getUTCDay()];
  const dd = String(shifted.getUTCDate()).padStart(2, '0');
  const mon = MONTHS[shifted.getUTCMonth()];
  const yy = String(shifted.getUTCFullYear()).slice(-2);
  const hh = String(shifted.getUTCHours()).padStart(2, '0');
  const mm = String(shifted.getUTCMinutes()).padStart(2, '0');
  return { date: `${day} ${dd} ${mon} '${yy}`, time: `${hh}:${mm}` };
}

export function formatCompactVolume(vol: number): string {
  if (!Number.isFinite(vol)) return '—';
  if (vol >= 1_000_000) return `${(vol / 1_000_000).toFixed(2)}M`;
  if (vol >= 1_000) return `${(vol / 1_000).toFixed(2)}K`;
  return String(Math.round(vol));
}

export function computeDataWindowBarMetrics(
  bar: Bar,
  precision: number,
  pipSize: number,
): DataWindowBarMetrics {
  const diff = bar.close - bar.open;
  const pct = bar.open > 0 ? (diff / bar.open) * 100 : 0;
  const span = Math.max(0, bar.high - bar.low);
  const pips = pipSize > 0 ? span / pipSize : 0;
  return {
    open: formatPrice(bar.open, precision),
    high: formatPrice(bar.high, precision),
    low: formatPrice(bar.low, precision),
    close: formatPrice(bar.close, precision),
    change: `${diff >= 0 ? '+' : ''}${diff.toFixed(precision)}`,
    changePct: formatSignedPct(pct),
    range: span.toFixed(precision),
    rangePips: `${pips >= 100 ? Math.round(pips) : pips.toFixed(1)}p`,
    volume: formatCompactVolume(bar.volume),
    isBull: bar.close >= bar.open,
  };
}
