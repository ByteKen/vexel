import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Pipette } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { resolveDrawingLabelStyle } from '@/lib/drawings/drawing-label-render-utils';
import { EXTENDED_COLOR_SWATCHES } from '@/lib/drawings/drawing-style-utils';
import { normalizeHexInput } from '@/lib/script/script-colors';
import { cn } from '@/lib/utils';
import { useDrawingStore } from '@/stores/drawing-state';
import type { DrawingItem, LabelAlignH, LabelAlignV, LineStrokeStyle } from '@/lib/drawings/drawing.types';

interface DrawingStylePopoverProps {
  drawing: DrawingItem;
  showOpacity?: boolean;
  colorOnly?: boolean;
}

const WIDTHS = [1, 1.5, 2, 3] as const;
const STYLES: { id: LineStrokeStyle; glyph: string; title: string }[] = [
  { id: 'solid', glyph: '───', title: 'Solid' },
  { id: 'dashed', glyph: '- - -', title: 'Dashed' },
  { id: 'dotted', glyph: '···', title: 'Dotted' },
];

/** Single compact swatch trigger opening an upward style popover (color + custom hex + width + style + opacity). */
export function DrawingStylePopover({ drawing, showOpacity = false, colorOnly = false }: DrawingStylePopoverProps) {
  const updateDrawing = useDrawingStore((s) => s.updateDrawing);
  const snapshotForUndo = useDrawingStore((s) => s.snapshotForUndo);
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => { setOpen(false); }, [drawing.id]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); }
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [open]);

  const activeHex = normalizeHexInput(drawing.color || '#ffffff');
  const opacityPct = Math.round(Math.max(0, Math.min(1, drawing.opacity)) * 100);
  const lblStyle = resolveDrawingLabelStyle(drawing);
  const hasLabel = drawing.label.trim().length > 0;

  return (
    <div ref={wrapRef} className="relative flex items-center">
      <button
        type="button"
        title={colorOnly ? 'Text color' : 'Color, stroke & opacity'}
        aria-label={colorOnly ? 'Text color' : 'Color, stroke and opacity'}
        aria-expanded={open}
        onMouseDown={(e) => { if (colorOnly) e.preventDefault(); }}
        onClick={() => setOpen((v) => !v)}
        className={cn(
          'flex h-[30px] items-center gap-1.5 rounded-[4px] border px-2 transition-colors cursor-pointer',
          open
            ? 'border-white/55 bg-active text-white'
            : 'border-line bg-elevated text-ink-secondary hover:border-line-focus hover:text-ink',
        )}
      >
        <span
          className="h-[14px] w-[14px] shrink-0 rounded-full border border-white/30"
          style={{ backgroundColor: activeHex }}
        />
        {!colorOnly && (
          <span className="font-num text-[10px] text-ink-secondary">
            {drawing.lineStyle === 'solid' ? '──' : drawing.lineStyle === 'dashed' ? '--' : '··'}
          </span>
        )}
        <ChevronDown className={cn('h-3 w-3 text-ink-muted transition-transform', open && 'rotate-180')} />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 6, scale: 0.98 }}
            transition={{ duration: 0.11 }}
            onPointerDown={(e) => e.stopPropagation()}
            className="absolute bottom-[calc(100%+10px)] left-0 z-50 w-[232px] space-y-3 rounded-[7px] border border-line bg-surface p-3 shadow-[0_18px_48px_rgba(0,0,0,0.92)]"
          >
            {/* Swatches + Custom Color Picker */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[9.5px] font-semibold uppercase tracking-[0.07em] text-ink-muted">
                <span>Color</span>
                <span className="font-num text-ink-secondary">{activeHex.toUpperCase()}</span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {EXTENDED_COLOR_SWATCHES.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    aria-label={`Color ${hex}`}
                    onMouseDown={(e) => { if (colorOnly) e.preventDefault(); }}
                    onClick={() => updateDrawing(drawing.id, { color: hex }, true)}
                    className={cn(
                      'h-[20px] w-[20px] rounded-full border transition-transform hover:scale-110 cursor-pointer',
                      activeHex.toLowerCase() === hex ? 'border-white scale-110 ring-1 ring-white/50' : 'border-white/25',
                    )}
                    style={{ backgroundColor: hex }}
                  />
                ))}
                <label
                  title="Custom color"
                  className="relative flex h-[20px] w-[20px] items-center justify-center rounded-full border border-dashed border-line-focus bg-elevated text-ink-secondary hover:border-white hover:text-white cursor-pointer"
                >
                  <Pipette className="h-2.5 w-2.5" />
                  <input
                    type="color"
                    value={activeHex}
                    aria-label="Custom hex color"
                    onChange={(e) => updateDrawing(drawing.id, { color: e.target.value })}
                    className="absolute inset-0 h-full w-full opacity-0 cursor-pointer"
                  />
                </label>
              </div>
            </div>

            {!colorOnly && (
              <>
                {/* Line Width */}
                <div className="space-y-1">
                  <span className="block text-[9.5px] font-semibold uppercase tracking-[0.07em] text-ink-muted">Stroke</span>
                  <div className="grid grid-cols-4 gap-1">
                    {WIDTHS.map((w) => {
                      const active = Math.abs(drawing.lineWidth - w) < 0.3;
                      return (
                        <button
                          key={w}
                          type="button"
                          onClick={() => updateDrawing(drawing.id, { lineWidth: w }, true)}
                          className={cn(
                            'h-[26px] rounded-[4px] border font-num text-[10.5px] transition-colors cursor-pointer',
                            active
                              ? 'border-white bg-white font-semibold text-black'
                              : 'border-line bg-elevated text-ink-secondary hover:border-line-focus hover:text-ink',
                          )}
                        >
                          {w}px
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Line Style */}
                <div className="grid grid-cols-3 gap-1">
                  {STYLES.map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      title={st.title}
                      onClick={() => updateDrawing(drawing.id, { lineStyle: st.id }, true)}
                      className={cn(
                        'h-[26px] rounded-[4px] border font-num text-[10.5px] transition-colors cursor-pointer',
                        drawing.lineStyle === st.id
                          ? 'border-white bg-white font-semibold text-black'
                          : 'border-line bg-elevated text-ink-secondary hover:border-line-focus hover:text-ink',
                      )}
                    >
                      {st.glyph}
                    </button>
                  ))}
                </div>
              </>
            )}

            {showOpacity && !colorOnly && (
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[9.5px] font-semibold uppercase tracking-[0.07em] text-ink-muted">
                  <span>Fill Opacity</span>
                  <span className="font-num text-ink-secondary">{opacityPct}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={60}
                  step={2}
                  value={Math.min(60, opacityPct)}
                  aria-label="Fill opacity"
                  onPointerDown={() => snapshotForUndo()}
                  onChange={(e) => updateDrawing(drawing.id, { opacity: Number(e.target.value) / 100 })}
                  className="h-1 w-full cursor-pointer accent-white"
                />
              </div>
            )}

            {hasLabel && !colorOnly && (
              <div className="space-y-1.5 border-t border-line pt-2.5">
                <div className="flex items-center justify-between text-[9.5px] font-semibold uppercase tracking-[0.07em] text-ink-muted">
                  <span>Label Position</span>
                  <button
                    type="button"
                    onClick={() => updateDrawing(drawing.id, { labelBg: !lblStyle.showBg }, true)}
                    className={cn(
                      'rounded-[3px] border px-1.5 py-0.5 text-[9px] font-semibold cursor-pointer',
                      lblStyle.showBg ? 'border-white bg-white text-black' : 'border-line text-ink-muted hover:text-ink',
                    )}
                  >
                    BG {lblStyle.showBg ? 'ON' : 'OFF'}
                  </button>
                </div>
                <div className="grid grid-cols-3 gap-1">
                  {(['left', 'center', 'right'] as LabelAlignH[]).map((a) => (
                    <button
                      key={a} type="button" onClick={() => updateDrawing(drawing.id, { labelAlignH: a }, true)}
                      className={cn('h-[24px] rounded-[4px] border text-[10px] capitalize cursor-pointer', lblStyle.alignH === a ? 'border-white bg-white font-semibold text-black' : 'border-line bg-elevated text-ink-secondary hover:text-ink')}
                    >
                      {a}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-3 gap-1">
                  {(['top', 'middle', 'bottom'] as LabelAlignV[]).map((a) => (
                    <button
                      key={a} type="button" onClick={() => updateDrawing(drawing.id, { labelAlignV: a }, true)}
                      className={cn('h-[24px] rounded-[4px] border text-[10px] capitalize cursor-pointer', lblStyle.alignV === a ? 'border-white bg-white font-semibold text-black' : 'border-line bg-elevated text-ink-secondary hover:text-ink')}
                    >
                      {a === 'middle' ? 'Mid' : a}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
