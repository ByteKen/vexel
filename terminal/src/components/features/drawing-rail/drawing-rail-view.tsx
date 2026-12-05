import { useEffect, useRef, useState } from 'react';
import { ChevronRight, Eye, EyeOff, Lock, Magnet, Star, Trash2, Unlock } from 'lucide-react';
import { AnimatePresence } from 'motion/react';
import { ALL_TOOL_ITEMS, TOOL_RAIL_GROUPS } from '@/constants/drawing-tools';
import { cn } from '@/lib/utils';
import { useDrawingPrefsStore } from '@/stores/drawing-prefs-state';
import { useDrawingStore } from '@/stores/drawing-state';
import { useWorkspaceStore } from '@/stores/workspace-state';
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
  const toggleStayInDrawingMode = useDrawingPrefsStore((s) => s.toggleStayInDrawingMode);
  const toggleFavoritesBar = useDrawingPrefsStore((s) => s.toggleFavoritesBar);
  const toggleFavoriteTool = useDrawingPrefsStore((s) => s.toggleFavoriteTool);
  const setGroupLastTool = useDrawingPrefsStore((s) => s.setGroupLastTool);

  const [openGroupId, setOpenGroupId] = useState<string | null>(null);
  const [flyoutTop, setFlyoutTop] = useState(48);
  const railRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!openGroupId) return;
    const onDown = (e: MouseEvent) => { if (railRef.current && !railRef.current.contains(e.target as Node)) setOpenGroupId(null); };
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

  return (
    <aside
      ref={railRef}
      aria-label="Drawing tools"
      className="relative z-30 flex w-[50px] shrink-0 flex-col items-center justify-between border-r border-line bg-surface py-2 select-none"
    >
      <div className="flex flex-col items-center gap-0.5">
        {/* Crosshair cursor */}
        <RailIconBtn
          active={activeTool === 'crosshair'}
          label="Crosshair"
          shortcut="Esc"
          onClick={() => { setActiveTool('crosshair'); setOpenGroupId(null); }}
        >
          <TvToolIcon id="crosshair" className="h-[20px] w-[20px]" />
        </RailIconBtn>

        {/* Grouped TradingView tool slots with flyout chevrons */}
        {TOOL_RAIL_GROUPS.map((group) => {
          const currentTool = groupLastTool[group.id] ?? group.defaultTool;
          const active = group.items.some((i) => i.id === activeTool);
          const hasFlyout = group.items.length > 1;
          const meta = ALL_TOOL_ITEMS[currentTool];
          const isOpen = openGroupId === group.id;

          return (
            <div key={group.id} className="group/slot relative flex items-center">
              <button
                type="button"
                onClick={(e) => {
                  if (active && hasFlyout) openFlyoutFor(group.id, e.currentTarget);
                  else { setActiveTool(currentTool); setOpenGroupId(null); }
                }}
                title={meta.shortcut ? `${meta.label} (${meta.shortcut})` : meta.label}
                className={cn(
                  'relative flex h-[36px] w-[36px] items-center justify-center rounded-[5px] transition-colors cursor-pointer',
                  active
                    ? 'bg-[#2a2a2a] text-white'
                    : 'text-ink-secondary hover:bg-hover hover:text-white',
                )}
              >
                <TvToolIcon id={currentTool} className="h-[20px] w-[20px]" />
                {hasFlyout && !isOpen && (
                  <span className="pointer-events-none absolute bottom-[3px] right-[3px] h-0 w-0 border-b-[4px] border-l-[4px] border-b-ink-muted/70 border-l-transparent group-hover/slot:border-b-white" />
                )}
              </button>

              {hasFlyout && (
                <button
                  type="button"
                  aria-label={`Open ${group.title} tools`}
                  onClick={(e) => openFlyoutFor(group.id, e.currentTarget)}
                  className={cn(
                    'absolute -right-[6px] top-1/2 flex h-[22px] w-[10px] -translate-y-1/2 items-center justify-center rounded-r-[3px] bg-[#1e1e1e] text-ink-secondary transition-opacity hover:bg-[#323232] hover:text-white cursor-pointer',
                    isOpen ? 'opacity-100 text-white' : 'opacity-0 group-hover/slot:opacity-100',
                  )}
                >
                  <ChevronRight className={cn('h-2.5 w-2.5 transition-transform', isOpen && 'rotate-180')} />
                </button>
              )}

              {!isOpen && <RailTooltip label={meta.label} shortcut={meta.shortcut} />}
            </div>
          );
        })}

        <span className="my-1.5 h-px w-5 bg-line" />

        {/* Measure ruler (one-shot) */}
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

        {/* Clear unlocked symbol drawings */}
        <button
          type="button"
          onClick={() => clearSymbol(symbol)}
          title={`Remove unlocked ${symbol} drawings`}
          className="group/btn relative flex h-[34px] w-[36px] items-center justify-center rounded-[5px] text-ink-muted transition-colors hover:bg-bear/14 hover:text-bear-bright cursor-pointer"
        >
          <Trash2 className="h-[16px] w-[16px]" />
          <RailTooltip label={`Remove ${symbol} Drawings`} />
        </button>
      </div>

      {/* Bottom Favorite Drawing Toolbar Toggle (★ — exact TradingView style) */}
      <div className="border-t border-line pt-2">
        <button
          type="button"
          onClick={toggleFavoritesBar}
          title={showFavoritesBar ? 'Hide favorite drawings bar' : 'Show favorite drawings bar'}
          className={cn(
            'group/btn relative flex h-[34px] w-[36px] items-center justify-center rounded-[5px] transition-colors cursor-pointer',
            showFavoritesBar
              ? 'bg-white text-black hover:bg-neutral-200'
              : 'text-ink-muted hover:bg-hover hover:text-white',
          )}
        >
          <Star className={cn('h-[16px] w-[16px]', showFavoritesBar && 'fill-black')} />
          <RailTooltip label={showFavoritesBar ? 'Hide Favorites Bar' : 'Show Favorites Bar'} />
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
      </AnimatePresence>
    </aside>
  );
}

function RailIconBtn({
  active, label, shortcut, onClick, children,
}: {
  active: boolean; label: string; shortcut?: string; onClick: () => void; children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={shortcut ? `${label} (${shortcut})` : label}
      className={cn(
        'group/btn relative flex h-[36px] w-[36px] items-center justify-center rounded-[5px] transition-colors cursor-pointer',
        active ? 'bg-[#2a2a2a] text-white' : 'text-ink-secondary hover:bg-hover hover:text-white',
      )}
    >
      {children}
      <RailTooltip label={label} shortcut={shortcut} />
    </button>
  );
}

function RailTooltip({ label, shortcut }: { label: string; shortcut?: string }) {
  return (
    <span className="pointer-events-none absolute left-[48px] z-40 hidden items-center gap-2 rounded-[4px] border border-[#2f2f2f] bg-[#141414] px-2.5 py-1 text-[11.5px] font-medium text-ink shadow-lg whitespace-nowrap group-hover/slot:flex group-hover/btn:flex">
      <span>{label}</span>
      {shortcut && <span className="font-num text-[10.5px] text-ink-muted">{shortcut}</span>}
    </span>
  );
}
