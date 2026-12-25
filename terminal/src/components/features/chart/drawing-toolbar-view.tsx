import { ArrowRight, Copy, Lock, MoveRight, Settings, Sparkles, Trash2, Type, Unlock } from 'lucide-react';
import { motion } from 'motion/react';
import { isEditableLabelKind } from '@/lib/drawings/drawing-label-utils';
import {
  applyPositionTargetRr,
  classifyDrawingFamily,
  POSITION_RR_PRESETS,
  resolvePositionStyle,
} from '@/lib/drawings/drawing-style-utils';
import { resolveFibConfig, supportsFibExtend } from '@/lib/drawings/fib-presets';
import { timeframeSeconds } from '@/lib/market/market-series-utils';
import { tickBus } from '@/lib/market/tick-bus';
import { buildPositionTicketPreset } from '@/lib/risk/position-to-ticket-utils';
import { loadTicketLots } from '@/lib/risk/ticket-storage';
import { cn } from '@/lib/utils';
import { useDrawingStore } from '@/stores/drawing-state';
import { useFibTemplatesStore } from '@/stores/fib-templates-state';
import { getReplaySimulatedQuote, useReplayStore } from '@/stores/replay-state';
import { useWorkspaceStore } from '@/stores/workspace-state';
import { DrawingStylePopover } from './drawing-style-popover';
import { EmojiToolbarControls } from './emoji-toolbar-controls';
import { TextToolbarControls } from './text-toolbar-controls';
import { VpToolbarControls } from './vp-toolbar-controls';
import type { DrawingItem } from '@/lib/drawings/drawing.types';
import type { SymbolSpec } from '@/lib/market/market.types';

interface DrawingToolbarViewProps {
  drawing: DrawingItem;
  spec: SymbolSpec;
}

/** Compact, tool-aware bottom floating toolbar with Style popover and universal Settings trigger. */
export function DrawingToolbarView({ drawing, spec }: DrawingToolbarViewProps) {
  const timeframe = useWorkspaceStore((s) => s.timeframe);
  const loadTicketPreset = useWorkspaceStore((s) => s.loadTicketPreset);
  const updateDrawing = useDrawingStore((s) => s.updateDrawing);
  const startEditingText = useDrawingStore((s) => s.startEditingText);
  const duplicateDrawing = useDrawingStore((s) => s.duplicateDrawing);
  const deleteDrawing = useDrawingStore((s) => s.deleteDrawing);
  const openSettings = useFibTemplatesStore((s) => s.openSettings);

  const family = classifyDrawingFamily(drawing.kind);
  const supportsExtend =
    drawing.kind === 'trendline' || drawing.kind === 'rectangle' || drawing.kind === 'order-block' ||
    drawing.kind === 'fvg' || drawing.kind === 'frvp' || supportsFibExtend(drawing.kind);

  const positionPlan = family === 'position'
    ? (() => {
        const ws = useWorkspaceStore.getState();
        const rep = useReplayStore.getState();
        const liveQuote = rep.status === 'active' ? getReplaySimulatedQuote() : (tickBus.getLatest(drawing.symbol) ?? null);
        const accountEquity = rep.status === 'active' ? rep.paper.equity : (ws.equity ?? ws.balance);
        return buildPositionTicketPreset({
          drawing, spec, liveQuote, accountEquity, maxLots: ws.riskGuards.maxLots, fallbackLots: loadTicketLots(),
        });
      })()
    : null;

  return (
    <motion.div
      initial={{ opacity: 0, y: 6, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 6, scale: 0.98 }}
      transition={{ duration: 0.14 }}
      data-text-editor-keep="true"
      onPointerDown={(e) => e.stopPropagation()}
      className="pointer-events-auto absolute bottom-14 left-1/2 z-30 flex -translate-x-1/2 items-center gap-1.5 rounded-[7px] border border-line bg-elevated/95 px-2.5 py-1.5 shadow-[0_14px_36px_rgba(0,0,0,0.88)] backdrop-blur-md"
    >
      {family === 'emoji' && <EmojiToolbarControls drawing={drawing} />}
      {family === 'text' && <TextToolbarControls drawing={drawing} />}
      {family === 'volume-profile' && <VpToolbarControls drawing={drawing} />}

      {family === 'position' && (
        <div className="flex items-center gap-1.5">
          {positionPlan && (
            <button
              type="button"
              title={positionPlan.summary}
              onClick={() => loadTicketPreset(positionPlan.preset)}
              className="inline-flex h-[30px] items-center gap-1.5 rounded-[4px] bg-white px-2.5 text-[11px] font-semibold text-black hover:bg-neutral-200 cursor-pointer whitespace-nowrap"
            >
              <span>To Execution</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}
          <div className="flex items-center gap-0.5 rounded-[4px] border border-line bg-surface-deep p-0.5" title="Snap TP to R:R ratio">
            {POSITION_RR_PRESETS.filter((r) => r >= 1 && r <= 3).map((rr) => {
              const curRisk = drawing.slPrice !== undefined ? Math.abs(drawing.p1.price - drawing.slPrice) : 0;
              const curReward = drawing.tpPrice !== undefined ? Math.abs(drawing.tpPrice - drawing.p1.price) : 0;
              const active = curRisk > 0 && Math.abs(curReward / curRisk - rr) < 0.08;
              return (
                <button
                  key={rr}
                  type="button"
                  onClick={() => {
                    const nextTp = applyPositionTargetRr(drawing, rr, spec.precision);
                    if (nextTp !== null) {
                      const ps = resolvePositionStyle(drawing);
                      updateDrawing(drawing.id, { tpPrice: nextTp, positionConfig: { ...ps, defaultRr: rr } }, true);
                    }
                  }}
                  className={cn(
                    'h-[24px] rounded-[3px] px-1.5 font-num text-[10px] font-medium transition-colors cursor-pointer',
                    active ? 'bg-white text-black font-semibold' : 'text-ink-secondary hover:bg-hover hover:text-ink',
                  )}
                >
                  1:{rr}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {(family === 'line' || family === 'zone') && (
        <>
          <DrawingStylePopover
            drawing={drawing}
            showOpacity={family === 'zone' || drawing.kind === 'highlighter'}
          />
          <input
            type="text"
            value={drawing.label}
            placeholder="Label…"
            aria-label="Drawing label"
            onChange={(e) => updateDrawing(drawing.id, { label: e.target.value })}
            className="h-[30px] w-28 rounded-[4px] border border-line bg-elevated px-2 font-num text-[11px] text-ink placeholder:text-ink-muted outline-none focus:border-line-focus"
          />
          {isEditableLabelKind(drawing.kind) && (
            <button
              type="button"
              title="Edit text directly on chart (or double-click)"
              onClick={() => startEditingText(drawing.id)}
              className="flex h-[30px] w-[30px] items-center justify-center rounded-[4px] border border-line bg-elevated text-ink-secondary hover:border-line-focus hover:text-white cursor-pointer"
            >
              <Type className="h-3.5 w-3.5" />
            </button>
          )}
        </>
      )}

      {/* Extend Right (lines, zones, FRVP POC/VA, Fibs) */}
      {supportsExtend && (
        <button
          type="button"
          title={family === 'volume-profile' ? 'Extend POC / VA lines right' : 'Extend right'}
          onClick={() => {
            const nextExt = !drawing.extendRight;
            if (family === 'fib') {
              const cfg = resolveFibConfig(drawing);
              const hasLeft = cfg.extendMode === 'left' || cfg.extendMode === 'both';
              const extendMode = nextExt ? (hasLeft ? 'both' : 'right') : (hasLeft ? 'left' : 'none');
              updateDrawing(drawing.id, { extendRight: nextExt, fibConfig: { ...cfg, extendMode } }, true);
            } else {
              updateDrawing(drawing.id, { extendRight: nextExt }, true);
            }
          }}
          className={cn(
            'flex h-[30px] w-[30px] items-center justify-center rounded-[4px] border transition-colors cursor-pointer',
            drawing.extendRight
              ? 'border-white bg-white text-black'
              : 'border-line bg-elevated text-ink-secondary hover:text-ink',
          )}
        >
          <MoveRight className="h-4 w-4" />
        </button>
      )}

      {/* Universal Drawing Settings (every tool) */}
      <button
        type="button"
        title="Drawing settings (or double-click)"
        aria-label="Drawing settings"
        onClick={() => openSettings(drawing.id)}
        className="flex h-[30px] w-[30px] items-center justify-center rounded-[4px] border border-line bg-elevated text-ink-secondary transition-colors hover:border-line-focus hover:text-white cursor-pointer"
      >
        <Settings className="h-4 w-4" />
      </button>

      <span className="h-4 w-px bg-line" />

      {/* Pin to Agent */}
      <button
        type="button"
        onClick={() => updateDrawing(drawing.id, { pinnedToAgent: !drawing.pinnedToAgent }, true)}
        className={cn(
          'inline-flex h-[30px] items-center gap-1.5 rounded-[4px] border px-2.5 text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer',
          drawing.pinnedToAgent
            ? 'border-white bg-white text-black'
            : 'border-line bg-elevated text-ink-secondary hover:border-line-focus hover:text-ink',
        )}
      >
        <Sparkles className="h-3.5 w-3.5" />
        <span>{drawing.pinnedToAgent ? 'Pinned' : 'Pin'}</span>
      </button>

      {/* Lock */}
      <button
        type="button"
        title={drawing.locked ? 'Unlock (Ctrl+L)' : 'Lock (Ctrl+L)'}
        onClick={() => updateDrawing(drawing.id, { locked: !drawing.locked }, true)}
        className={cn(
          'flex h-[30px] w-[30px] items-center justify-center rounded-[4px] border cursor-pointer',
          drawing.locked
            ? 'border-white/70 bg-hover text-white'
            : 'border-transparent text-ink-secondary hover:bg-hover hover:text-ink',
        )}
      >
        {drawing.locked ? <Lock className="h-4 w-4" /> : <Unlock className="h-4 w-4" />}
      </button>

      {/* Duplicate */}
      <button
        type="button"
        title="Duplicate (Ctrl+D)"
        onClick={() => duplicateDrawing(drawing.id, timeframeSeconds(timeframe), spec.pipSize)}
        className="flex h-[30px] w-[30px] items-center justify-center rounded-[4px] text-ink-secondary hover:bg-hover hover:text-ink cursor-pointer"
      >
        <Copy className="h-4 w-4" />
      </button>

      {/* Delete */}
      <button
        type="button"
        title="Delete (Del)"
        onClick={() => deleteDrawing(drawing.id)}
        className="flex h-[30px] w-[30px] items-center justify-center rounded-[4px] text-ink-secondary hover:bg-bear/18 hover:text-bear-bright cursor-pointer"
      >
        <Trash2 className="h-4 w-4" />
      </button>
    </motion.div>
  );
}
