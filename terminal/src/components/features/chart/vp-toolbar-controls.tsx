import { useEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import {
  matchVpPaletteId,
  resolveVpStyle,
  VP_PALETTE_PRESETS,
  VP_ROW_OPTIONS,
} from '@/lib/drawings/drawing-style-utils';
import { cn } from '@/lib/utils';
import { useDrawingStore } from '@/stores/drawing-state';
import type { DrawingItem } from '@/lib/drawings/drawing.types';

interface VpToolbarControlsProps {
  drawing: DrawingItem;
}

/** Tool-aware Volume Profile floating controls: dual-swatch palette switcher + row count selector. */
export function VpToolbarControls({ drawing }: VpToolbarControlsProps) {
  const updateDrawing = useDrawingStore((s) => s.updateDrawing);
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

  const vp = resolveVpStyle(drawing);
  const activePreset = matchVpPaletteId(vp);
  const activeLabel = VP_PALETTE_PRESETS.find((p) => p.id === activePreset)?.label ?? 'Custom';

  const patchVp = (patch: Partial<typeof vp>) => {
    updateDrawing(drawing.id, { vpConfig: { ...vp, ...patch } }, true);
  };

  return (
    <div ref={wrapRef} className="relative flex items-center gap-1.5">
      <button
        type="button"
        title="Volume Profile color palette"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={cn(
          'flex h-[30px] items-center gap-1.5 rounded-[4px] border px-2 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap',
          open
            ? 'border-white/55 bg-active text-white'
            : 'border-line bg-elevated text-ink-secondary hover:border-line-focus hover:text-ink',
        )}
      >
        <span className="flex items-center -space-x-1">
          <span className="h-3 w-3 rounded-full border border-surface" style={{ backgroundColor: vp.upColor }} />
          <span className="h-3 w-3 rounded-full border border-surface" style={{ backgroundColor: vp.downColor }} />
        </span>
        <span>{activeLabel}</span>
        <ChevronDown className={cn('h-3 w-3 text-ink-muted transition-transform', open && 'rotate-180')} />
      </button>

      <select
        aria-label="Volume Profile row count"
        title="Histogram row count"
        value={VP_ROW_OPTIONS.includes(vp.rows as (typeof VP_ROW_OPTIONS)[number]) ? vp.rows : 24}
        onChange={(e) => patchVp({ rows: Number(e.target.value) })}
        className="h-[30px] rounded-[4px] border border-line bg-elevated px-2 font-num text-[11px] text-ink outline-none hover:border-line-focus cursor-pointer"
      >
        {VP_ROW_OPTIONS.map((r) => (
          <option key={r} value={r} className="bg-elevated text-ink">
            {r} rows
          </option>
        ))}
      </select>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 6, scale: 0.98 }}
            transition={{ duration: 0.11 }}
            onPointerDown={(e) => e.stopPropagation()}
            className="absolute bottom-[calc(100%+10px)] left-0 z-50 w-[184px] space-y-1 rounded-[7px] border border-line bg-surface p-1.5 shadow-[0_18px_48px_rgba(0,0,0,0.92)]"
          >
            {VP_PALETTE_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => {
                  patchVp({ upColor: preset.upColor, downColor: preset.downColor, pocColor: preset.pocColor });
                  setOpen(false);
                }}
                className={cn(
                  'flex w-full items-center justify-between gap-2 rounded-[4px] px-2 py-1.5 text-left text-[11.5px] transition-colors cursor-pointer',
                  activePreset === preset.id
                    ? 'bg-white/12 font-medium text-white'
                    : 'text-ink-secondary hover:bg-hover hover:text-ink',
                )}
              >
                <span className="flex items-center gap-2">
                  <span className="flex items-center -space-x-1">
                    <span className="h-3 w-3 rounded-full border border-surface" style={{ backgroundColor: preset.upColor }} />
                    <span className="h-3 w-3 rounded-full border border-surface" style={{ backgroundColor: preset.downColor }} />
                  </span>
                  <span>{preset.label}</span>
                </span>
                <span className="h-1.5 w-3 rounded-full" style={{ backgroundColor: preset.pocColor }} title="POC color" />
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
