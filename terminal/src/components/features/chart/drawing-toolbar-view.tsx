import { ArrowRight, Copy, Lock, MoveRight, Settings, Sparkles, Trash2, Type, Unlock } from 'lucide-react';
import { motion } from 'motion/react';
import { DRAWING_SWATCHES } from '@/lib/drawings/drawing.types';
import { isEditableLabelKind } from '@/lib/drawings/drawing-label-utils';
import { isFibOrGannKind, resolveFibConfig, supportsFibExtend } from '@/lib/drawings/fib-presets';
import { isInlineTextKind } from '@/lib/drawings/text-geometry-utils';
import { timeframeSeconds } from '@/lib/market/market-series-utils';
import { cn } from '@/lib/utils';
import { useDrawingStore } from '@/stores/drawing-state';
import { useFibTemplatesStore } from '@/stores/fib-templates-state';
import { useWorkspaceStore } from '@/stores/workspace-state';
import { EmojiToolbarControls } from './emoji-toolbar-controls';
import { TextToolbarControls } from './text-toolbar-controls';
import type { DrawingItem, LineStrokeStyle } from '@/lib/drawings/drawing.types';
import type { SymbolSpec } from '@/lib/market/market.types';

interface DrawingToolbarViewProps {
  drawing: DrawingItem;
  spec: SymbolSpec;
}

const STYLES: LineStrokeStyle[] = ['solid', 'dashed', 'dotted'];

export function DrawingToolbarView({ drawing, spec }: DrawingToolbarViewProps) {
  const timeframe = useWorkspaceStore((s) => s.timeframe);
  const loadTicketPreset = useWorkspaceStore((s) => s.loadTicketPreset);
  const updateDrawing = useDrawingStore((s) => s.updateDrawing);
  const startEditingText = useDrawingStore((s) => s.startEditingText);
  const duplicateDrawing = useDrawingStore((s) => s.duplicateDrawing);
  const deleteDrawing = useDrawingStore((s) => s.deleteDrawing);
  const openFibSettings = useFibTemplatesStore((s) => s.openSettings);

  const isEmojiTool = drawing.kind === 'emoji';
  const isTextTool = isInlineTextKind(drawing.kind);
  const isFibTool = isFibOrGannKind(drawing.kind);
  const supportsExtend =
    drawing.kind === 'trendline' ||
    drawing.kind === 'rectangle' ||
    drawing.kind === 'order-block' ||
    drawing.kind === 'fvg' ||
    drawing.kind === 'frvp' ||
    supportsFibExtend(drawing.kind);
  const isPositionTool =
    drawing.kind === 'position-rr' ||
    drawing.kind === 'long-position' ||
    drawing.kind === 'short-position';

  const nextStyle = (): LineStrokeStyle => {
    const idx = STYLES.indexOf(drawing.lineStyle);
    return STYLES[(idx + 1) % STYLES.length];
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 6, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 6, scale: 0.98 }}
      transition={{ duration: 0.14 }}
      data-text-editor-keep="true"
      onPointerDown={(e) => e.stopPropagation()}
      className="pointer-events-auto absolute bottom-10 left-1/2 z-30 flex -translate-x-1/2 items-center gap-2 rounded-[7px] border border-[#343434] bg-[#0a0a0a]/95 px-3 py-2 shadow-[0_14px_36px_rgba(0,0,0,0.88)] backdrop-blur-md"
    >
      {isEmojiTool ? (
        <EmojiToolbarControls drawing={drawing} />
      ) : isTextTool ? (
        <TextToolbarControls drawing={drawing} />
      ) : (
        <>
          {/* Swatches */}
          <div className="flex items-center gap-1.5 border-r border-line pr-2">
            {DRAWING_SWATCHES.map((hex) => (
              <button
                key={hex}
                type="button"
                aria-label={`Color ${hex}`}
                onClick={() => {
                  if (isFibTool) {
                    const cfg = resolveFibConfig(drawing);
                    updateDrawing(drawing.id, { color: hex, fibConfig: { ...cfg, levels: cfg.levels.map((l) => ({ ...l, color: hex })) } }, true);
                  } else {
                    updateDrawing(drawing.id, { color: hex }, true);
                  }
                }}
                className={cn(
                  'h-[18px] w-[18px] rounded-full border transition-transform hover:scale-110 cursor-pointer',
                  drawing.color.toLowerCase() === hex ? 'border-white scale-110' : 'border-white/25',
                )}
                style={{ backgroundColor: hex }}
              />
            ))}
          </div>

          {/* Inline Label + On-Chart Edit Shortcut */}
          <input
            type="text"
            value={drawing.label}
            placeholder="Label…"
            aria-label="Drawing label"
            onChange={(e) => updateDrawing(drawing.id, { label: e.target.value })}
            className="h-[30px] w-32 rounded-[4px] border border-line bg-elevated px-2.5 font-num text-[11.5px] text-ink placeholder:text-ink-muted outline-none focus:border-line-focus"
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

          {/* Stroke Style */}
          <button
            type="button"
            title={`Line style: ${drawing.lineStyle}`}
            onClick={() => {
              const ns = nextStyle();
              if (isFibTool) {
                const cfg = resolveFibConfig(drawing);
                updateDrawing(drawing.id, { lineStyle: ns, fibConfig: { ...cfg, levelsLineStyle: ns } }, true);
              } else {
                updateDrawing(drawing.id, { lineStyle: ns }, true);
              }
            }}
            className="flex h-[30px] items-center justify-center rounded-[4px] border border-line bg-elevated px-2.5 font-num text-[11px] uppercase text-ink-secondary hover:text-ink cursor-pointer"
          >
            {drawing.lineStyle === 'solid' ? '───' : drawing.lineStyle === 'dashed' ? '- - -' : '···'}
          </button>
        </>
      )}

      {/* Extend Right */}
      {supportsExtend && (
        <button
          type="button"
          title="Extend right"
          onClick={() => {
            const nextExt = !drawing.extendRight;
            if (isFibTool) {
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

      {/* Fib / Gann Settings Modal */}
      {isFibTool && (
        <button
          type="button"
          title="Settings (or double-click drawing)"
          onClick={() => openFibSettings(drawing.id)}
          className="flex h-[30px] w-[30px] items-center justify-center rounded-[4px] border border-line bg-elevated text-ink-secondary transition-colors hover:border-line-focus hover:text-white cursor-pointer"
        >
          <Settings className="h-4 w-4" />
        </button>
      )}

      {/* Load Long / Short Position directly into trade ticket */}
      {isPositionTool &&
        drawing.slPrice !== undefined &&
        drawing.tpPrice !== undefined && (
          <button
            type="button"
            onClick={() =>
              loadTicketPreset({
                symbol: drawing.symbol,
                side: drawing.tpPrice! >= drawing.p1.price ? 'LONG' : 'SHORT',
                orderType: 'LIMIT',
                entry: drawing.p1.price,
                sl: drawing.slPrice!,
                tp: drawing.tpPrice!,
                lots: 0.5,
              })
            }
            className="inline-flex h-[30px] items-center gap-1.5 rounded-[4px] bg-white px-2.5 text-[11px] font-semibold text-black hover:bg-neutral-200 cursor-pointer whitespace-nowrap"
          >
            <span>To Ticket</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        )}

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
        <span>{drawing.pinnedToAgent ? 'Pinned to Agent' : 'Pin to Agent'}</span>
      </button>

      {/* Lock */}
      <button
        type="button"
        title={drawing.locked ? 'Unlock' : 'Lock'}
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
        title="Duplicate"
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
