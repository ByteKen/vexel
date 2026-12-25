import { useEffect, useRef, useState } from 'react';
import { ChevronDown, RotateCw } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { EmojiPickerPanel } from '@/components/features/drawing-rail/emoji-picker-popover';
import { MAX_EMOJI_SIZE, MIN_EMOJI_SIZE } from '@/constants/drawing-emojis';
import {
  normalizeEmojiRotationDeg,
  resolveEmojiGlyph,
  resolveEmojiOpacity,
  resolveEmojiRotationDeg,
  resolveEmojiSizePx,
} from '@/lib/drawings/emoji-geometry-utils';
import { cn } from '@/lib/utils';
import { useDrawingPrefsStore } from '@/stores/drawing-prefs-state';
import { useDrawingStore } from '@/stores/drawing-state';
import type { DrawingItem } from '@/lib/drawings/drawing.types';

interface EmojiToolbarControlsProps {
  drawing: DrawingItem;
}

const OPACITY_STEPS = [1, 0.75, 0.5] as const;

export function EmojiToolbarControls({ drawing }: EmojiToolbarControlsProps) {
  const updateDrawing = useDrawingStore((s) => s.updateDrawing);
  const snapshotForUndo = useDrawingStore((s) => s.snapshotForUndo);
  const recentEmojis = useDrawingPrefsStore((s) => s.recentEmojis);
  const setSelectedEmoji = useDrawingPrefsStore((s) => s.setSelectedEmoji);

  const [pickerOpen, setPickerOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setPickerOpen(false);
  }, [drawing.id]);

  useEffect(() => {
    if (!pickerOpen) return;
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setPickerOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPickerOpen(false);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [pickerOpen]);

  const glyph = resolveEmojiGlyph(drawing);
  const sizePx = resolveEmojiSizePx(drawing);
  const opacity = resolveEmojiOpacity(drawing);
  const rotationDeg = resolveEmojiRotationDeg(drawing);

  const cycleOpacity = () => {
    const idx = OPACITY_STEPS.findIndex((step) => Math.abs(step - opacity) < 0.08);
    const next = OPACITY_STEPS[(idx + 1) % OPACITY_STEPS.length];
    updateDrawing(drawing.id, { opacity: next }, true);
  };

  return (
    <div ref={wrapRef} className="relative flex items-center gap-2">
      {/* Swap Emoji */}
      <button
        type="button"
        title="Change emoji"
        aria-label="Change emoji"
        onClick={() => setPickerOpen((v) => !v)}
        className={cn(
          'flex h-[30px] items-center gap-1 rounded-[4px] border px-2 transition-colors cursor-pointer',
          pickerOpen
            ? 'border-white/50 bg-active text-white'
            : 'border-line bg-elevated text-ink hover:border-line-focus',
        )}
      >
        <span className="font-emoji text-[16px] leading-none">{glyph}</span>
        <ChevronDown className={cn('h-3 w-3 text-ink-muted transition-transform', pickerOpen && 'rotate-180')} />
      </button>

      {/* Dynamic Size Slider (also draggable via the 4 corner handles on chart) */}
      <div
        title="Drag slider or drag any corner handle on chart to resize"
        className="flex h-[30px] items-center gap-2 rounded-[4px] border border-line bg-elevated px-2.5"
      >
        <input
          type="range"
          min={MIN_EMOJI_SIZE}
          max={MAX_EMOJI_SIZE}
          step={2}
          value={sizePx}
          aria-label="Emoji size"
          onPointerDown={() => snapshotForUndo()}
          onChange={(e) => updateDrawing(drawing.id, { emojiSize: Number(e.target.value) })}
          className="h-1 w-20 cursor-pointer accent-white"
        />
        <span className="w-[34px] text-right font-num text-[10.5px] text-ink-secondary">
          {sizePx}px
        </span>
      </div>

      {/* Rotate +45° & Quick 0° Reset */}
      <div className="flex items-center gap-1">
        <button
          type="button"
          title="Rotate +45° (or drag top handle on chart, [/] for ±15°)"
          aria-label="Rotate emoji"
          onClick={() => updateDrawing(drawing.id, { emojiRotation: normalizeEmojiRotationDeg(rotationDeg + 45) }, true)}
          className="flex h-[30px] w-[30px] items-center justify-center rounded-[4px] border border-line bg-elevated text-ink-secondary hover:border-line-focus hover:text-ink cursor-pointer"
        >
          <RotateCw className="h-3.5 w-3.5" />
        </button>
        {rotationDeg !== 0 && (
          <button
            type="button"
            title="Reset rotation to 0°"
            onClick={() => updateDrawing(drawing.id, { emojiRotation: 0 }, true)}
            className="h-[30px] rounded-[4px] border border-line bg-elevated px-1.5 font-num text-[10.5px] text-ink-secondary hover:border-line-focus hover:text-ink cursor-pointer"
          >
            {rotationDeg}°
          </button>
        )}
      </div>

      {/* Opacity Cycle */}
      <button
        type="button"
        title="Cycle emoji opacity"
        onClick={cycleOpacity}
        className="flex h-[30px] min-w-[44px] items-center justify-center rounded-[4px] border border-line bg-elevated px-2 font-num text-[11px] text-ink-secondary hover:border-line-focus hover:text-ink cursor-pointer"
      >
        {Math.round(opacity * 100)}%
      </button>

      <AnimatePresence>
        {pickerOpen && (
          <motion.div
            initial={{ opacity: 0, y: 6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 6, scale: 0.98 }}
            transition={{ duration: 0.12 }}
            className="absolute bottom-[calc(100%+10px)] left-0 z-50 w-[320px] overflow-hidden rounded-[6px] border border-line bg-elevated shadow-[0_18px_48px_rgba(0,0,0,0.94)]"
          >
            <EmojiPickerPanel
              compact
              highlightedEmoji={glyph}
              recentEmojis={recentEmojis}
              onPick={(next) => {
                updateDrawing(drawing.id, { label: next }, true);
                setSelectedEmoji(next);
                setPickerOpen(false);
              }}
            />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
