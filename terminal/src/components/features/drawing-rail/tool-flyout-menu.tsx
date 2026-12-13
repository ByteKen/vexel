import { createPortal } from 'react-dom';
import { Star } from 'lucide-react';
import { motion } from 'motion/react';
import { cn } from '@/lib/utils';
import { TvToolIcon } from './tv-tool-icons';
import type { ToolRailGroup } from '@/constants/drawing-tools';
import type { DrawingToolId } from '@/lib/market/market.types';

interface ToolFlyoutMenuProps {
  group: ToolRailGroup;
  activeTool: DrawingToolId;
  favorites: DrawingToolId[];
  topOffset: number;
  onSelectTool: (tool: DrawingToolId) => void;
  onToggleFavorite: (tool: DrawingToolId) => void;
}

export function ToolFlyoutMenu({
  group,
  activeTool,
  favorites,
  topOffset,
  onSelectTool,
  onToggleFavorite,
}: ToolFlyoutMenuProps) {
  const sections: Array<{ name: string; items: ToolRailGroup['items'] }> = [];
  for (const item of group.items) {
    const existing = sections.find((s) => s.name === item.section);
    if (existing) existing.items.push(item);
    else sections.push({ name: item.section, items: [item] });
  }

  const estHeight = sections.length * 30 + group.items.length * 33 + 18;
  const maxTop = typeof window !== 'undefined' ? Math.max(8, window.innerHeight - estHeight - 8) : topOffset;
  const clampedTop = Math.max(8, Math.min(topOffset, maxTop));

  if (typeof document === 'undefined') return null;

  return createPortal(
    <motion.div
      data-rail-popover="true"
      initial={{ opacity: 0, x: -4 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -4 }}
      transition={{ duration: 0.12 }}
      style={{ top: clampedTop }}
      className="fixed left-[52px] z-[90] max-h-[calc(100vh-16px)] w-[268px] overflow-y-auto rounded-[6px] border border-[#2b2b2b] bg-[#121212] py-1.5 shadow-[0_18px_48px_rgba(0,0,0,0.94)]"
    >
      {sections.map((sec, sIdx) => (
        <div key={sec.name} className={cn(sIdx > 0 && 'mt-1 border-t border-[#242424] pt-1')}>
          <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.09em] text-ink-muted">
            {sec.name}
          </div>
          {sec.items.map((item) => {
            const active = activeTool === item.id;
            const starred = favorites.includes(item.id);
            return (
              <div
                key={item.id}
                className={cn(
                  'group flex items-center justify-between px-2 py-0.5 transition-colors',
                  active ? 'bg-white/12 text-white' : 'text-ink-secondary hover:bg-[#1f1f1f] hover:text-white',
                )}
              >
                <button
                  type="button"
                  onClick={() => onSelectTool(item.id)}
                  className="flex min-w-0 flex-1 items-center gap-2.5 rounded-[3px] px-1 py-1.5 text-left text-[12px] cursor-pointer"
                >
                  <TvToolIcon id={item.id} className="h-[17px] w-[17px] shrink-0" />
                  <span className="truncate font-normal">{item.label}</span>
                  {item.shortcut && (
                    <span className="ml-auto pr-1 font-num text-[9.5px] text-ink-muted">
                      {item.shortcut}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  aria-label={starred ? `Remove ${item.label} from favorites` : `Add ${item.label} to favorites`}
                  title={starred ? 'Remove from favorites toolbar' : 'Pin to favorites toolbar'}
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleFavorite(item.id);
                  }}
                  className={cn(
                    'flex h-6 w-6 shrink-0 items-center justify-center rounded-[3px] transition-opacity cursor-pointer',
                    starred ? 'opacity-100 text-white' : 'opacity-0 group-hover:opacity-75 text-ink-muted hover:text-white',
                  )}
                >
                  <Star className={cn('h-3.5 w-3.5', starred && 'fill-white')} />
                </button>
              </div>
            );
          })}
        </div>
      ))}
    </motion.div>,
    document.body,
  );
}
