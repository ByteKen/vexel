import { useEffect, useRef, useState } from 'react';
import { Eye, EyeOff, Lock, Magnet, Star, Trash2, Unlock } from 'lucide-react';
import { AnimatePresence } from 'motion/react';
import { loadFullEmojiCatalog } from '@/constants/drawing-emojis';
import { ALL_TOOL_ITEMS, TOOL_RAIL_GROUPS } from '@/constants/drawing-tools';
import { cn } from '@/lib/utils';
import { useDrawingPrefsStore } from '@/stores/drawing-prefs-state';
import { useDrawingStore } from '@/stores/drawing-state';
import { useWorkspaceStore } from '@/stores/workspace-state';
import { EmojiPickerPopover } from './emoji-picker-popover';
import { RailIconBtn, RailToolSlot, RailTooltip } from './rail-slot-buttons';
import { ToolFlyoutMenu } from './tool-flyout-menu';
import { StayInDrawingIcon, TvToolIcon } from './tv-tool-icons';
import type { DrawingToolId } from '@/lib/market/market.types';

export function DrawingRailView() {
  const symbol = useWorkspaceStore((s) => s.symbol);
  const activeTool = useWorkspaceStore((s) => s.activeTool);
  const magnetSnap = useWorkspaceStore((s) => s.magnetSnap);
  const drawingsLocked = useWorkspaceStore((s) => s.drawingsLocked);
  const drawingsVisible = useWorkspaceStore((s) => s.drawingsVisible);
  const setActiveTool = useWorkspaceStore((s) => s.setActiveTool);
  const toggleMagnet = useWorkspaceStore((s) => s.toggleMagnet);
  const toggleDrawingsLocked = useWorkspaceStore((s) => s.toggleDrawingsLocked);
  const toggleDrawingsVisible = useWorkspaceStore((s) => s.toggleDrawingsVisible);
  const clearSymbol = useDrawingStore((s) => s.clearSymbol);

  const stayInDrawingMode = useDrawingPrefsStore((s) => s.stayInDrawingMode);
  const showFavoritesBar = useDrawingPrefsStore((s) => s.showFavoritesBar);
  const favorites = useDrawingPrefsStore((s) => s.favorites);
  const groupLastTool = useDrawingPrefsStore((s) => s.groupLastTool);
  const selectedEmoji = useDrawingPrefsStore((s) => s.selectedEmoji);
  const recentEmojis = useDrawingPrefsStore((s) => s.recentEmojis);
  const toggleStayInDrawingMode = useDrawingPrefsStore((s) => s.toggleStayInDrawingMode);
  const toggleFavoritesBar = useDrawingPrefsStore((s) => s.toggleFavoritesBar);
  const toggleFavoriteTool = useDrawingPrefsStore((s) => s.toggleFavoriteTool);
  const setGroupLastTool = useDrawingPrefsStore((s) => s.setGroupLastTool);
  const setSelectedEmoji = useDrawingPrefsStore((s) => s.setSelectedEmoji);

  const [openGroupId, setOpenGroupId] = useState<string | null>(null);
  const [flyoutTop, setFlyoutTop] = useState(48);
  const railRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const id = window.setTimeout(() => { void loadFullEmojiCatalog(); }, 900);
    return () => window.clearTimeout(id);
  }, []);

  useEffect(() => {
    if (!openGroupId) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (railRef.current?.contains(target) || target?.closest('[data-rail-popover="true"]')) return;
      setOpenGroupId(null);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpenGroupId(null); };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('mousedown', onDown); window.removeEventListener('keydown', onKey); };
  }, [openGroupId]);

  const openGroup = TOOL_RAIL_GROUPS.find((g) => g.id === openGroupId) ?? null;
  const openFlyoutFor = (groupId: string, anchor: HTMLElement) => {
    if (openGroupId === groupId) { setOpenGroupId(null); return; }
    setFlyoutTop(Math.min(anchor.getBoundingClientRect().top, Math.max(44, window.innerHeight - 310)));
    setOpenGroupId(groupId);
  };
  const selectFromGroup = (groupId: string, tool: DrawingToolId) => {
    setGroupLastTool(groupId, tool); setActiveTool(tool); setOpenGroupId(null);
  };
  const selectEmoji = (emoji: string) => {
    setSelectedEmoji(emoji); setActiveTool('emoji'); setOpenGroupId(null);
  };

  return (
    <aside
      ref={railRef}
      aria-label="Drawing tools"
      className="relative z-40 flex w-[50px] shrink-0 flex-col items-center justify-between border-r border-line bg-surface py-2 select-none"
    >
      <div className="flex flex-col items-center gap-0.5">
        <RailIconBtn
          active={activeTool === 'crosshair'}
          label="Crosshair"
          shortcut="Esc"
          onClick={() => { setActiveTool('crosshair'); setOpenGroupId(null); }}
        >
          <TvToolIcon id="crosshair" className="h-[20px] w-[20px]" />
        </RailIconBtn>

        {TOOL_RAIL_GROUPS.map((group) => {
          const currentTool = groupLastTool[group.id] ?? group.defaultTool;
          const active = group.items.some((i) => i.id === activeTool);
          const hasFlyout = group.items.length > 1;
          const meta = ALL_TOOL_ITEMS[currentTool];
          return (
            <RailToolSlot
              key={group.id}
              toolId={currentTool}
              label={meta.label}
              shortcut={meta.shortcut}
              groupTitle={group.title}
              active={active}
              isOpen={openGroupId === group.id}
              hasFlyout={hasFlyout}
              onPrimaryClick={(anchor) => {
                if (active && hasFlyout) openFlyoutFor(group.id, anchor);
                else { setActiveTool(currentTool); setOpenGroupId(null); }
              }}
              onFlyoutClick={(anchor) => openFlyoutFor(group.id, anchor)}
            />
          );
        })}

        {/* TradingView-style Emoji & Stickers picker slot */}
        <RailToolSlot
          toolId="emoji"
          label={activeTool === 'emoji' ? `Emoji ${selectedEmoji}` : 'Emoji'}
          groupTitle="Emoji"
          active={activeTool === 'emoji'}
          isOpen={openGroupId === 'emoji'}
          hasFlyout
          onMouseEnter={() => { void loadFullEmojiCatalog(); }}
          onPrimaryClick={(anchor) => openFlyoutFor('emoji', anchor)}
          onFlyoutClick={(anchor) => openFlyoutFor('emoji', anchor)}
        />

        <span className="my-1.5 h-px w-5 bg-line" />

        <RailIconBtn
          active={activeTool === 'measure'}
          label="Measure"
          shortcut="Shift"
          onClick={() => { setActiveTool(activeTool === 'measure' ? 'crosshair' : 'measure'); setOpenGroupId(null); }}
        >
          <TvToolIcon id="measure" className="h-[19px] w-[19px]" />
        </RailIconBtn>

        <span className="my-1.5 h-px w-6 bg-line" />

        <RailIconBtn active={magnetSnap} label={magnetSnap ? 'Magnet Mode: ON' : 'Magnet Mode: OFF'} shortcut="Hold Shift" onClick={toggleMagnet}>
          <Magnet className="h-[17px] w-[17px] stroke-[1.55]" />
        </RailIconBtn>
        <RailIconBtn active={stayInDrawingMode} label={stayInDrawingMode ? 'Stay in Drawing Mode: ON' : 'Stay in Drawing Mode: OFF'} onClick={toggleStayInDrawingMode}>
          <StayInDrawingIcon className="h-[19px] w-[19px]" />
        </RailIconBtn>
        <RailIconBtn active={drawingsLocked} label={drawingsLocked ? 'Unlock All Drawings' : 'Lock All Drawings'} onClick={toggleDrawingsLocked}>
          {drawingsLocked ? <Lock className="h-[16px] w-[16px]" /> : <Unlock className="h-[16px] w-[16px]" />}
        </RailIconBtn>
        <RailIconBtn active={!drawingsVisible} label={drawingsVisible ? 'Hide All Drawings' : 'Show All Drawings'} onClick={toggleDrawingsVisible}>
          {drawingsVisible ? <Eye className="h-[16px] w-[16px]" /> : <EyeOff className="h-[16px] w-[16px]" />}
        </RailIconBtn>

        <button
          type="button"
          onClick={() => clearSymbol(symbol)}
          aria-label={`Remove unlocked ${symbol} drawings`}
          title={`Remove unlocked ${symbol} drawings`}
          className="group/btn relative flex h-[34px] w-[36px] items-center justify-center rounded-[5px] text-ink-muted transition-colors hover:bg-bear/14 hover:text-bear-bright focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-line-focus cursor-pointer"
        >
          <Trash2 className="h-[16px] w-[16px]" />
          <RailTooltip label={`Remove ${symbol} Drawings`} />
        </button>
      </div>

      <div className="border-t border-line pt-2">
        <button
          type="button"
          onClick={toggleFavoritesBar}
          aria-label={showFavoritesBar ? 'Hide favorite bar' : 'Show favorite bar'}
          aria-pressed={showFavoritesBar}
          title={showFavoritesBar ? 'Hide favorite bar (Hold Q for radial menu)' : 'Show favorite bar (Hold Q for radial menu)'}
          className={cn(
            'group/btn relative flex h-[34px] w-[36px] items-center justify-center rounded-[5px] transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-line-focus cursor-pointer',
            showFavoritesBar
              ? 'bg-active text-accent-bright ring-1 ring-inset ring-line-focus/70 hover:bg-hover'
              : 'text-ink-muted hover:bg-hover hover:text-ink',
          )}
        >
          <Star className={cn('h-[16px] w-[16px]', showFavoritesBar && 'fill-current')} />
          <RailTooltip label={showFavoritesBar ? 'Hide Favorites Bar (Q = Radial)' : 'Show Favorites Bar (Q = Radial)'} />
        </button>
      </div>

      <AnimatePresence>
        {openGroup && (
          <ToolFlyoutMenu
            group={openGroup}
            activeTool={activeTool}
            favorites={favorites}
            topOffset={flyoutTop}
            onSelectTool={(tool) => selectFromGroup(openGroup.id, tool)}
            onToggleFavorite={toggleFavoriteTool}
          />
        )}
        {openGroupId === 'emoji' && (
          <EmojiPickerPopover
            highlightedEmoji={activeTool === 'emoji' ? selectedEmoji : null}
            recentEmojis={recentEmojis}
            starred={favorites.includes('emoji')}
            topOffset={flyoutTop}
            onSelectEmoji={selectEmoji}
            onToggleFavorite={() => toggleFavoriteTool('emoji')}
          />
        )}
      </AnimatePresence>
    </aside>
  );
}
