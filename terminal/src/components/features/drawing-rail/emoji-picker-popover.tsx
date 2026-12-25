import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'motion/react';
import {
  TRADING_EMOJIS,
  getCachedEmojiCatalog,
  loadFullEmojiCatalog,
} from '@/constants/drawing-emojis';
import {
  buildEmojiSections,
  findActiveSectionAtScrollTop,
  findVisibleRowRange,
  flattenVirtualEmojiRows,
} from '@/lib/drawings/emoji-virtual-utils';
import { EmojiGridRow, EmojiSearchHeader, EmojiShortcutBar } from './emoji-shortcut-bar';
import type { EmojiEntry, EmojiSectionId } from '@/constants/drawing-emojis';

interface EmojiPickerPanelProps {
  highlightedEmoji?: string | null;
  recentEmojis: readonly string[];
  onPick: (emoji: string) => void;
  starred?: boolean;
  onToggleFavorite?: () => void;
  compact?: boolean;
}

export function EmojiPickerPanel({
  highlightedEmoji = null,
  recentEmojis,
  onPick,
  starred,
  onToggleFavorite,
  compact = false,
}: EmojiPickerPanelProps) {
  const [query, setQuery] = useState('');
  const [catalog, setCatalog] = useState<readonly EmojiEntry[]>(
    () => getCachedEmojiCatalog() ?? TRADING_EMOJIS,
  );
  const [catalogReady, setCatalogReady] = useState(() => getCachedEmojiCatalog() !== null);
  const [scrollTop, setScrollTop] = useState(0);

  const scrollRef = useRef<HTMLDivElement>(null);
  const rafRef = useRef<number | null>(null);
  const pendingJumpRef = useRef<EmojiSectionId | null>(null);
  const footerGlyphRef = useRef<HTMLSpanElement>(null);
  const footerNameRef = useRef<HTMLSpanElement>(null);

  const viewportH = compact ? 228 : 284;

  useEffect(() => {
    if (catalogReady) return;
    let active = true;
    void loadFullEmojiCatalog().then((loaded) => {
      if (active) {
        setCatalog(loaded);
        setCatalogReady(true);
      }
    });
    return () => { active = false; };
  }, [catalogReady]);

  useEffect(() => () => {
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
  }, []);

  const sections = useMemo(
    () => buildEmojiSections(catalog, recentEmojis, query),
    [catalog, recentEmojis, query],
  );
  const layout = useMemo(() => flattenVirtualEmojiRows(sections), [sections]);

  useEffect(() => {
    const targetId = pendingJumpRef.current;
    if (targetId && !query) {
      pendingJumpRef.current = null;
      const target = layout.sectionOffsets.find((s) => s.id === targetId) ?? layout.sectionOffsets[0];
      const nextTop = target ? target.top : 0;
      if (scrollRef.current) scrollRef.current.scrollTop = nextTop;
      setScrollTop(nextTop);
      return;
    }
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
    setScrollTop(0);
  }, [query, layout.sectionOffsets]);

  const activeSection = useMemo(
    () => findActiveSectionAtScrollTop(layout.sectionOffsets, scrollTop),
    [layout.sectionOffsets, scrollTop],
  );
  const visible = useMemo(
    () => findVisibleRowRange(layout.offsets, layout.rows, scrollTop, viewportH, 5),
    [layout.offsets, layout.rows, scrollTop, viewportH],
  );

  const handleScroll = useCallback(() => {
    if (rafRef.current !== null) return;
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null;
      if (scrollRef.current) setScrollTop(scrollRef.current.scrollTop);
    });
  }, []);

  const jumpToSection = useCallback(
    (id: EmojiSectionId) => {
      if (query) {
        pendingJumpRef.current = id;
        setQuery('');
        return;
      }
      const target = layout.sectionOffsets.find((s) => s.id === id) ?? layout.sectionOffsets[0];
      if (!target || !scrollRef.current) return;
      scrollRef.current.scrollTop = target.top;
      setScrollTop(target.top);
    },
    [layout.sectionOffsets, query],
  );

  const updateFooter = useCallback(
    (entry: EmojiEntry | null) => {
      if (footerGlyphRef.current) {
        footerGlyphRef.current.textContent = entry?.glyph ?? (highlightedEmoji ?? '');
      }
      if (footerNameRef.current) {
        footerNameRef.current.textContent = entry
          ? entry.name
          : highlightedEmoji
            ? 'Active emoji · Click chart to place'
            : 'Click any emoji to place on chart';
      }
    },
    [highlightedEmoji],
  );

  const isSearching = query.trim().length > 0;
  const visibleRows = visible.end >= visible.start
    ? layout.rows.slice(visible.start, visible.end + 1)
    : [];

  return (
    <div className="flex flex-col">
      <EmojiShortcutBar
        activeSection={activeSection}
        hasRecents={recentEmojis.length > 0}
        isSearching={isSearching}
        onJump={jumpToSection}
      />

      <EmojiSearchHeader
        query={query}
        placeholder={catalogReady ? `Search ${catalog.length.toLocaleString()} emojis…` : 'Search emojis…'}
        onQueryChange={setQuery}
        starred={starred}
        onToggleFavorite={onToggleFavorite}
      />

      <div
        ref={scrollRef}
        onScroll={handleScroll}
        onMouseLeave={() => updateFooter(null)}
        style={{ height: viewportH }}
        className="relative overflow-y-auto px-2.5 [contain:strict]"
      >
        {layout.totalHeight > 0 && visibleRows.length > 0 ? (
          <div style={{ height: layout.totalHeight }} className="relative w-full">
            {visibleRows.map((row, idx) => {
              const top = layout.offsets[visible.start + idx];
              if (row.type === 'header') {
                return (
                  <div
                    key={row.key}
                    style={{ top, height: row.height }}
                    className="absolute inset-x-0 flex items-end pb-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-ink-muted"
                  >
                    {row.label}
                  </div>
                );
              }
              return (
                <EmojiGridRow
                  key={row.key}
                  top={top}
                  height={row.height}
                  items={row.items}
                  highlightedEmoji={highlightedEmoji}
                  onPick={onPick}
                  onHover={updateFooter}
                />
              );
            })}
          </div>
        ) : (
          <div className="py-12 text-center text-[11.5px] text-ink-muted">
            No emojis match &ldquo;{query.trim()}&rdquo;
          </div>
        )}
      </div>

      <div className="flex h-[28px] items-center gap-2 border-t border-line bg-surface-deep px-2.5 text-[11px] text-ink-secondary">
        <span ref={footerGlyphRef} className="font-emoji text-[15px] leading-none empty:hidden">
          {highlightedEmoji ?? ''}
        </span>
        <span ref={footerNameRef} className="truncate">
          {highlightedEmoji ? 'Active emoji · Click chart to place' : 'Click any emoji to place on chart'}
        </span>
      </div>
    </div>
  );
}

interface EmojiPickerPopoverProps {
  highlightedEmoji?: string | null;
  recentEmojis: readonly string[];
  starred: boolean;
  topOffset: number;
  onSelectEmoji: (emoji: string) => void;
  onToggleFavorite: () => void;
}

export function EmojiPickerPopover({
  highlightedEmoji = null, recentEmojis, starred, topOffset, onSelectEmoji, onToggleFavorite,
}: EmojiPickerPopoverProps) {
  if (typeof document === 'undefined') return null;
  const maxTop = typeof window !== 'undefined' ? Math.max(8, window.innerHeight - 414) : topOffset;
  const clampedTop = Math.max(8, Math.min(topOffset, maxTop));

  return createPortal(
    <motion.div
      data-rail-popover="true"
      initial={{ opacity: 0, x: -5 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -5 }}
      transition={{ duration: 0.1, ease: 'easeOut' }}
      style={{ top: clampedTop, willChange: 'transform, opacity' }}
      onPointerDown={(e) => e.stopPropagation()}
      className="fixed left-[52px] z-[90] w-[324px] overflow-hidden rounded-[6px] border border-line bg-elevated shadow-[0_18px_48px_rgba(0,0,0,0.94)]"
    >
      <EmojiPickerPanel highlightedEmoji={highlightedEmoji} recentEmojis={recentEmojis} starred={starred} onPick={onSelectEmoji} onToggleFavorite={onToggleFavorite} />
    </motion.div>,
    document.body,
  );
}
