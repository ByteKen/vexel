import { useEffect, useMemo, useRef } from 'react';
import { AlarmClockPlus, ArrowRight, CalendarClock, Check, Copy, Crosshair, Move, RotateCcw, Settings, Trash2 } from 'lucide-react';
import { motion } from 'motion/react';
import { agentClient } from '@/lib/bridge/agent-client';
import { isSameLocalDay, normalizeImpact, parseEventTimeMs, symbolCurrencies } from '@/lib/history/economic-calendar-utils';
import { tickBus } from '@/lib/market/tick-bus';
import { formatShortcut } from '@/lib/platform';
import { buildPositionTicketPreset, isPositionDrawingKind } from '@/lib/risk/position-to-ticket-utils';
import { formatPrice } from '@/lib/risk/risk-utils';
import { loadTicketLots } from '@/lib/risk/ticket-storage';
import { cn } from '@/lib/utils';
import { useAgentStore } from '@/stores/agent-state';
import { useAlertStore } from '@/stores/alert-state';
import { useDrawingStore } from '@/stores/drawing-state';
import { useEconomicCalendarStore } from '@/stores/economic-calendar-state';
import { useFibTemplatesStore } from '@/stores/fib-templates-state';
import { getReplaySimulatedQuote, useReplayStore } from '@/stores/replay-state';
import { useWorkspaceStore } from '@/stores/workspace-state';
import type { SymbolSpec } from '@/lib/market/market.types';

export interface ChartContextMenuState {
  x: number;
  y: number;
  price: number | null;
}

interface ChartContextMenuProps {
  menu: ChartContextMenuState;
  boundsWidth: number;
  boundsHeight: number;
  spec: SymbolSpec;
  onClose: () => void;
}

const MENU_W = 282;
const MENU_EST_H = 316;
const PAD = 8;

export function ChartContextMenu({
  menu,
  boundsWidth,
  boundsHeight,
  spec,
  onClose,
}: ChartContextMenuProps) {
  const ref = useRef<HTMLDivElement>(null);

  const symbol = useWorkspaceStore((s) => s.symbol);
  const chartPanMode = useWorkspaceStore((s) => s.chartPanMode);
  const toggleChartPanMode = useWorkspaceStore((s) => s.toggleChartPanMode);
  const requestChartViewReset = useWorkspaceStore((s) => s.requestChartViewReset);
  const drawingsLocked = useWorkspaceStore((s) => s.drawingsLocked);
  const openSettingsModal = useWorkspaceStore((s) => s.openSettingsModal);

  const showNewsOnChart = useEconomicCalendarStore((s) => s.showOnChart);
  const toggleNewsOnChart = useEconomicCalendarStore((s) => s.toggleShowOnChart);
  const thisWeekEvents = useEconomicCalendarStore((s) => s.weeks.this.events);

  const drawings = useDrawingStore((s) => s.drawings);
  const selectedId = useDrawingStore((s) => s.selectedId);
  const deleteDrawing = useDrawingStore((s) => s.deleteDrawing);
  const clearSymbol = useDrawingStore((s) => s.clearSymbol);
  const openCreateAlert = useAlertStore((s) => s.openCreateAlert);
  const proposedGhost = useAgentStore((s) => s.proposedGhost);
  const openGhostModal = useAgentStore((s) => s.openGhostModal);
  const setProposedGhost = useAgentStore((s) => s.setProposedGhost);
  const hasGhostOnSymbol = Boolean(proposedGhost && proposedGhost.symbol.toUpperCase() === symbol.toUpperCase());

  const { unlockedCount, lockedCount, selectedDrawing } = useMemo(() => {
    let unlocked = 0;
    let locked = 0;
    for (const d of drawings) {
      if (d.symbol !== symbol) continue;
      if (d.locked) locked++;
      else unlocked++;
    }
    const sel = drawings.find((d) => d.symbol === symbol && d.id === selectedId) ?? null;
    return { unlockedCount: unlocked, lockedCount: locked, selectedDrawing: sel };
  }, [drawings, symbol, selectedId]);

  const hasTodayHighNews = useMemo(() => {
    const ccys = symbolCurrencies(symbol);
    const allowed = new Set(ccys.length > 0 ? ccys : ['USD']);
    const now = Date.now();
    return thisWeekEvents.some((ev) => {
      if (normalizeImpact(ev.impact) !== 'high' || !allowed.has(ev.country.trim().toUpperCase())) return false;
      const ms = parseEventTimeMs(ev.date);
      return ms !== null && isSameLocalDay(ms, now) && ms >= now - 60_000;
    });
  }, [thisWeekEvents, symbol]);

  useEffect(() => {
    const openedAt = performance.now();
    let wheelAccum = 0;
    const onDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    const onWheel = (e: WheelEvent) => {
      wheelAccum += Math.hypot(e.deltaX, e.deltaY);
      if (performance.now() - openedAt >= 220 || wheelAccum >= 28) onClose();
    };
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('keydown', onKey);
    window.addEventListener('wheel', onWheel, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('wheel', onWheel);
    };
  }, [onClose]);

  const left = Math.max(PAD, Math.min(menu.x, Math.max(PAD, boundsWidth - MENU_W - PAD)));
  const top = Math.max(PAD, Math.min(menu.y, Math.max(PAD, boundsHeight - MENU_EST_H - PAD)));
  const priceText = menu.price !== null && menu.price > 0 ? formatPrice(menu.price, spec.precision) : null;

  const run = (fn: () => void) => { fn(); onClose(); };

  return (
    <motion.div
      ref={ref}
      role="menu"
      aria-label="Chart options"
      initial={{ opacity: 0, scale: 0.97, y: -3 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.97 }}
      transition={{ duration: 0.1 }}
      style={{ left, top, width: MENU_W }}
      onPointerDown={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
      className="pointer-events-auto absolute z-50 overflow-hidden rounded-[6px] border border-line bg-elevated/96 py-1.5 shadow-[0_18px_48px_rgba(0,0,0,0.92)] backdrop-blur-md select-none"
    >
      {priceText && (
        <>
          <MenuRow
            icon={<Copy className="h-3.5 w-3.5" />}
            label={`Copy price ${priceText}`}
            onClick={() => run(() => { void navigator.clipboard?.writeText(priceText).catch(() => {}); })}
          />
          <MenuRow
            icon={<AlarmClockPlus className="h-3.5 w-3.5 text-[#e5b84b]" />}
            label={`Add alert on ${symbol} at ${priceText}…`}
            shortcut="Alt+A"
            onClick={() => run(() => {
              const live = tickBus.getLatest(symbol)?.bid ?? null;
              openCreateAlert(symbol, menu.price!, spec.precision, live);
            })}
          />
          <MenuSep />
        </>
      )}

      <MenuRow icon={<RotateCcw className="h-3.5 w-3.5" />} label="Reset / Fit Chart View" shortcut="Ctrl+⇧R" onClick={() => run(requestChartViewReset)} />
      <MenuRow icon={<Move className="h-3.5 w-3.5" />} label="Free Pan (2D)" shortcut="Ctrl+⇧F" checked={chartPanMode === 'free'} onClick={() => run(toggleChartPanMode)} />
      <MenuSep />
      <MenuRow icon={<CalendarClock className="h-3.5 w-3.5" />} label="Economic News Pins" dot={hasTodayHighNews} checked={showNewsOnChart} onClick={() => run(toggleNewsOnChart)} />
      <MenuSep />
      {selectedDrawing && (
        <MenuRow icon={<Settings className="h-3.5 w-3.5" />} label="Drawing Settings…" onClick={() => run(() => useFibTemplatesStore.getState().openSettings(selectedDrawing.id))} />
      )}
      {selectedDrawing && isPositionDrawingKind(selectedDrawing.kind) && selectedDrawing.slPrice !== undefined && selectedDrawing.tpPrice !== undefined && (
        <MenuRow
          icon={<ArrowRight className="h-3.5 w-3.5 text-bull-bright" />}
          label="Send to Execution Ticket"
          onClick={() => run(() => {
            const ws = useWorkspaceStore.getState(); const rep = useReplayStore.getState();
            const q = rep.status === 'active' ? getReplaySimulatedQuote() : (tickBus.getLatest(selectedDrawing.symbol) ?? null);
            const plan = buildPositionTicketPreset({ drawing: selectedDrawing, spec, liveQuote: q, accountEquity: rep.status === 'active' ? rep.paper.equity : (ws.equity ?? ws.balance), maxLots: ws.riskGuards.maxLots, fallbackLots: loadTicketLots() });
            if (plan) ws.loadTicketPreset(plan.preset);
          })}
        />
      )}
      {selectedDrawing && !selectedDrawing.locked && !drawingsLocked && (
        <MenuRow icon={<Trash2 className="h-3.5 w-3.5" />} label="Delete Selected Drawing" shortcut="Del" danger onClick={() => run(() => deleteDrawing(selectedDrawing.id))} />
      )}
      <MenuRow
        icon={<Trash2 className="h-3.5 w-3.5" />}
        label={unlockedCount > 0 ? `Remove All Drawings (${unlockedCount})` : lockedCount > 0 ? `No Unlocked Drawings (${lockedCount} locked)` : 'Remove All Drawings'}
        shortcut="Ctrl+⇧X" danger={unlockedCount > 0} disabled={unlockedCount === 0} onClick={() => run(() => clearSymbol(symbol))}
      />
      {hasGhostOnSymbol && (
        <>
          <MenuSep />
          <MenuRow icon={<Crosshair className="h-3.5 w-3.5" />} label="Review Ghost Setup…" onClick={() => run(openGhostModal)} />
          <MenuRow
            icon={<Trash2 className="h-3.5 w-3.5" />}
            label="Clear Ghost Setup"
            danger
            onClick={() => run(() => { setProposedGhost(null); void agentClient.clearGhost(); })}
          />
        </>
      )}
      <MenuSep />
      <MenuRow
        icon={<Settings className="h-3.5 w-3.5" />}
        label="Settings…"
        shortcut="Ctrl+,"
        onClick={() => run(() => openSettingsModal('appearance'))}
      />
    </motion.div>
  );
}

function MenuSep() { return <div role="separator" className="my-1 h-px bg-active" />; }

function MenuRow({
  icon, label, shortcut, checked, dot, danger, disabled, onClick,
}: {
  icon: React.ReactNode; label: string; shortcut?: string;
  checked?: boolean; dot?: boolean; danger?: boolean; disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'flex w-full items-center justify-between gap-2 px-2.5 py-[6px] text-left text-[11.5px] transition-colors',
        disabled
          ? 'text-ink-muted/50 cursor-default'
          : danger
            ? 'text-bear-bright hover:bg-bear/14 cursor-pointer'
            : 'text-ink-secondary hover:bg-hover hover:text-ink cursor-pointer',
      )}
    >
      <span className="flex min-w-0 items-center gap-2">
        <span className="shrink-0 opacity-80">{icon}</span>
        <span className="truncate">{label}</span>
        {dot && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-bear-bright" title="High-impact news today" />}
      </span>
      <span className="flex shrink-0 items-center gap-1.5">
        {shortcut && <span className="font-num text-[9.5px] text-ink-muted">{formatShortcut(shortcut)}</span>}
        {checked !== undefined && (
          <Check className={cn('h-3.5 w-3.5', checked ? 'text-white opacity-100' : 'opacity-0')} />
        )}
      </span>
    </button>
  );
}
