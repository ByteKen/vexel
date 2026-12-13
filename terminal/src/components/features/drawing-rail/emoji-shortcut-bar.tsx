import { memo } from 'react';
import {
  Clock,
  Coffee,
  Flag,
  Heart,
  Lightbulb,
  PawPrint,
  Rocket,
  Search,
  Smile,
  Star,
  TrendingUp,
  Trophy,
  X,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import type { EmojiEntry, EmojiSectionId } from '@/constants/drawing-emojis';

interface ShortcutTab {
  id: EmojiSectionId;
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
}

const SHORTCUT_TABS: readonly ShortcutTab[] = [
  { id: 'recent', label: 'Recently Used', Icon: Clock },
  { id: 'trading', label: 'Trading', Icon: TrendingUp },
  { id: 'smileys', label: 'Smileys & People', Icon: Smile },
  { id: 'animals', label: 'Animals & Nature', Icon: PawPrint },
  { id: 'food', label: 'Food & Drink', Icon: Coffee },
  { id: 'activities', label: 'Activities', Icon: Trophy },
  { id: 'travel', label: 'Travel & Places', Icon: Rocket },
  { id: 'objects', label: 'Objects', Icon: Lightbulb },
  { id: 'symbols', label: 'Symbols', Icon: Heart },
  { id: 'flags', label: 'Flags', Icon: Flag },
];

interface EmojiShortcutBarProps {
  activeSection: EmojiSectionId;
  hasRecents: boolean;
  isSearching: boolean;
  onJump: (id: EmojiSectionId) => void;
}

export function EmojiShortcutBar({
  activeSection,
  hasRecents,
  isSearching,
  onJump,
}: EmojiShortcutBarProps) {
  return (
    <div className="grid grid-cols-10 border-b border-[#242424] bg-[#0f0f0f] px-1 pt-1">
      {SHORTCUT_TABS.map(({ id, label, Icon }) => {
        const disabled = id === 'recent' && !hasRecents;
        const active = !isSearching && activeSection === id;
        return (
          <button
            key={id}
            type="button"
            title={label}
            aria-label={label}
            disabled={disabled}
            onClick={() => onJump(id)}
            className={cn(
              'relative flex h-[32px] items-center justify-center rounded-t-[4px] transition-colors',
              disabled
                ? 'text-ink-muted/35 cursor-default'
                : active
                  ? 'text-white cursor-pointer'
                  : 'text-ink-muted hover:text-ink cursor-pointer',
            )}
          >
            <Icon className="h-[15px] w-[15px] stroke-[1.7]" />
            {active && (
              <span className="absolute inset-x-1 bottom-0 h-[2px] rounded-full bg-white" />
            )}
          </button>
        );
      })}
    </div>
  );
}

interface EmojiSearchHeaderProps {
  query: string;
  placeholder: string;
  onQueryChange: (next: string) => void;
  starred?: boolean;
  onToggleFavorite?: () => void;
}

export function EmojiSearchHeader({
  query,
  placeholder,
  onQueryChange,
  starred,
  onToggleFavorite,
}: EmojiSearchHeaderProps) {
  return (
    <div className="flex items-center gap-1.5 border-b border-[#222222] px-2.5 py-2">
      <div className="relative flex flex-1 items-center">
        <Search className="pointer-events-none absolute left-2 h-3.5 w-3.5 text-ink-muted" />
        <input
          type="text"
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          placeholder={placeholder}
          aria-label="Search emojis"
          className="h-[28px] w-full rounded-[4px] border border-[#2b2b2b] bg-[#191919] pl-7 pr-6 text-[11.5px] text-ink placeholder:text-ink-muted outline-none focus:border-white/40"
        />
        {query && (
          <button
            type="button"
            aria-label="Clear search"
            onClick={() => onQueryChange('')}
            className="absolute right-1.5 flex h-4 w-4 items-center justify-center rounded text-ink-muted hover:text-white cursor-pointer"
          >
            <X className="h-3 w-3" />
          </button>
        )}
      </div>
      {onToggleFavorite && (
        <button
          type="button"
          aria-label={starred ? 'Remove Emoji from favorites' : 'Add Emoji to favorites'}
          title={starred ? 'Remove from favorites toolbar' : 'Pin Emoji to favorites toolbar'}
          onClick={onToggleFavorite}
          className={cn(
            'flex h-[28px] w-[28px] shrink-0 items-center justify-center rounded-[4px] border transition-colors cursor-pointer',
            starred
              ? 'border-white/40 bg-white/10 text-white'
              : 'border-[#2b2b2b] bg-[#191919] text-ink-muted hover:text-white',
          )}
        >
          <Star className={cn('h-3.5 w-3.5', starred && 'fill-white')} />
        </button>
      )}
    </div>
  );
}

interface EmojiGridRowProps {
  top: number;
  height: number;
  items: readonly EmojiEntry[];
  highlightedEmoji: string | null;
  onPick: (emoji: string) => void;
  onHover: (entry: EmojiEntry) => void;
}

export const EmojiGridRow = memo(function EmojiGridRow({
  top,
  height,
  items,
  highlightedEmoji,
  onPick,
  onHover,
}: EmojiGridRowProps) {
  return (
    <div style={{ top, height }} className="absolute inset-x-0 grid grid-cols-8 items-center gap-0.5">
      {items.map((item) => {
        const active = highlightedEmoji !== null && highlightedEmoji === item.glyph;
        return (
          <button
            key={item.glyph}
            type="button"
            title={item.name}
            aria-label={item.name}
            onMouseEnter={() => onHover(item)}
            onClick={() => onPick(item.glyph)}
            className={cn(
              'flex h-[34px] w-[34px] items-center justify-center rounded-[5px] text-[20px] leading-none transition-colors cursor-pointer',
              active ? 'bg-white/15 ring-1 ring-white/75' : 'hover:bg-[#232323]',
            )}
          >
            {item.glyph}
          </button>
        );
      })}
    </div>
  );
});
