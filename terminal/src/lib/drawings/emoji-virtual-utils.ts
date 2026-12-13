import {
  EMOJI_CATEGORIES,
  TRADING_EMOJIS,
  filterEmojiCatalog,
} from '@/constants/drawing-emojis';
import type {
  EmojiEntry,
  EmojiSectionId,
} from '@/constants/drawing-emojis';

export interface EmojiSection {
  id: EmojiSectionId;
  label: string;
  items: readonly EmojiEntry[];
}

export type VirtualEmojiRow =
  | { type: 'header'; key: string; sectionId: EmojiSectionId; label: string; height: number }
  | { type: 'grid'; key: string; sectionId: EmojiSectionId; items: readonly EmojiEntry[]; height: number };

export interface VirtualEmojiLayout {
  rows: VirtualEmojiRow[];
  offsets: number[];
  totalHeight: number;
  sectionOffsets: Array<{ id: EmojiSectionId; top: number }>;
}

export const EMOJI_HEADER_HEIGHT = 28;
export const EMOJI_ROW_HEIGHT = 36;
export const EMOJI_GRID_COLS = 8;

export function buildEmojiSections(
  fullCatalog: readonly EmojiEntry[],
  recentEmojis: readonly string[],
  query: string,
): EmojiSection[] {
  const q = query.trim();
  if (q) {
    const matches = filterEmojiCatalog(fullCatalog, q, 'trading');
    return [{ id: 'search', label: `Results (${matches.length})`, items: matches }];
  }

  const byGlyph = new Map<string, EmojiEntry>();
  for (const item of TRADING_EMOJIS) byGlyph.set(item.glyph, item);
  for (const item of fullCatalog) {
    if (!byGlyph.has(item.glyph)) byGlyph.set(item.glyph, item);
  }

  const sections: EmojiSection[] = [];
  if (recentEmojis.length > 0) {
    const recents: EmojiEntry[] = recentEmojis.slice(0, 16).map((glyph) => {
      const found = byGlyph.get(glyph);
      return found ?? { glyph, name: glyph, searchText: glyph, category: 'trading' };
    });
    sections.push({ id: 'recent', label: 'Recently Used', items: recents });
  }

  const buckets = new Map<EmojiSectionId, EmojiEntry[]>();
  for (const cat of EMOJI_CATEGORIES) buckets.set(cat.id, []);
  buckets.set('trading', [...TRADING_EMOJIS]);
  for (const item of fullCatalog) {
    if (item.category !== 'trading') {
      buckets.get(item.category)?.push(item);
    }
  }

  for (const cat of EMOJI_CATEGORIES) {
    const items = buckets.get(cat.id) ?? [];
    if (items.length > 0) {
      sections.push({ id: cat.id, label: cat.label, items });
    }
  }
  return sections;
}

export function flattenVirtualEmojiRows(
  sections: readonly EmojiSection[],
  cols = EMOJI_GRID_COLS,
): VirtualEmojiLayout {
  const rows: VirtualEmojiRow[] = [];
  const offsets: number[] = [];
  const sectionOffsets: Array<{ id: EmojiSectionId; top: number }> = [];
  let y = 0;

  for (const sec of sections) {
    sectionOffsets.push({ id: sec.id, top: y });
    offsets.push(y);
    rows.push({
      type: 'header',
      key: `hdr-${sec.id}`,
      sectionId: sec.id,
      label: sec.label,
      height: EMOJI_HEADER_HEIGHT,
    });
    y += EMOJI_HEADER_HEIGHT;

    for (let i = 0; i < sec.items.length; i += cols) {
      offsets.push(y);
      rows.push({
        type: 'grid',
        key: `row-${sec.id}-${i}`,
        sectionId: sec.id,
        items: sec.items.slice(i, i + cols),
        height: EMOJI_ROW_HEIGHT,
      });
      y += EMOJI_ROW_HEIGHT;
    }
  }

  return { rows, offsets, totalHeight: y, sectionOffsets };
}

export function findVisibleRowRange(
  offsets: readonly number[],
  rows: readonly VirtualEmojiRow[],
  scrollTop: number,
  viewportHeight: number,
  overscan = 5,
): { start: number; end: number } {
  const count = rows.length;
  if (count === 0) return { start: 0, end: -1 };

  let lo = 0;
  let hi = count - 1;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (offsets[mid] + rows[mid].height < scrollTop) lo = mid + 1;
    else hi = mid;
  }
  const start = Math.max(0, lo - overscan);

  const bottom = scrollTop + viewportHeight;
  let end = lo;
  while (end < count - 1 && offsets[end] < bottom) end++;
  return { start, end: Math.min(count - 1, end + overscan) };
}

export function findActiveSectionAtScrollTop(
  sectionOffsets: ReadonlyArray<{ id: EmojiSectionId; top: number }>,
  scrollTop: number,
): EmojiSectionId {
  if (sectionOffsets.length === 0) return 'trading';
  let active = sectionOffsets[0].id;
  for (const entry of sectionOffsets) {
    if (entry.top <= scrollTop + 12) active = entry.id;
    else break;
  }
  return active;
}
