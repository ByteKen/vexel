import { MAX_EMOJI_SIZE, MIN_EMOJI_SIZE } from '@/constants/drawing-emojis';
import { EXTENDED_COLOR_SWATCHES } from '@/lib/drawings/drawing-style-utils';
import { resolveDrawingLabelStyle } from '@/lib/drawings/drawing-label-render-utils';
import { resolveEmojiOpacity, resolveEmojiRotationDeg, resolveEmojiSizePx } from '@/lib/drawings/emoji-geometry-utils';
import { resolveTextFontSize, TEXT_FONT_SIZES } from '@/lib/drawings/text-geometry-utils';
import { normalizeHexInput } from '@/lib/script/script-colors';
import { cn } from '@/lib/utils';
import { PositionStyleEditor, VpStyleEditor } from './drawing-vp-pos-style-tabs';
import type { DrawingItem, LabelAlignH, LabelAlignV, LineStrokeStyle } from '@/lib/drawings/drawing.types';
import type { DrawingToolFamily } from '@/lib/drawings/drawing-style-utils';

interface DrawingStyleTabProps {
  drawing: DrawingItem;
  family: Exclude<DrawingToolFamily, 'fib'>;
  onPatch: (patch: Partial<DrawingItem>) => void;
}

const INPUT_CLS = 'h-[30px] w-full rounded-[5px] border border-line bg-elevated px-2.5 font-num text-[11.5px] text-ink outline-none focus:border-buy';
const WIDTHS = [1, 1.5, 2, 3] as const;
const STYLES: { id: LineStrokeStyle; label: string }[] = [
  { id: 'solid', label: 'Solid' },
  { id: 'dashed', label: 'Dashed' },
  { id: 'dotted', label: 'Dotted' },
];

/** Tool-family-aware Style tab for non-Fib drawings inside the universal Drawing Settings modal. */
export function DrawingStyleTab({ drawing, family, onPatch }: DrawingStyleTabProps) {
  if (family === 'volume-profile') return <VpStyleEditor drawing={drawing} onPatch={onPatch} />;
  if (family === 'position') return <PositionStyleEditor drawing={drawing} onPatch={onPatch} />;
  if (family === 'text') return <TextStyleEditor drawing={drawing} onPatch={onPatch} />;
  if (family === 'emoji') return <EmojiStyleEditor drawing={drawing} onPatch={onPatch} />;

  const showOpacity = family === 'zone' || drawing.kind === 'highlighter';
  const showExtend =
    drawing.kind === 'trendline' || drawing.kind === 'rectangle' ||
    drawing.kind === 'order-block' || drawing.kind === 'fvg';
  const opacityPct = Math.round(Math.max(0, Math.min(1, drawing.opacity)) * 100);
  const lblStyle = resolveDrawingLabelStyle(drawing);
  const ALIGN_H: { id: LabelAlignH; label: string }[] = [
    { id: 'left', label: 'Left' }, { id: 'center', label: 'Center' }, { id: 'right', label: 'Right' },
  ];
  const ALIGN_V: { id: LabelAlignV; label: string }[] = [
    { id: 'top', label: 'Top' }, { id: 'middle', label: 'Mid' }, { id: 'bottom', label: 'Bottom' },
  ];

  return (
    <div className="space-y-4 text-[12px] text-ink">
      <ColorRow label="Color" value={drawing.color} onChange={(color) => onPatch({ color })} />
      <Row label="Line width">
        <div className="grid grid-cols-4 gap-1.5">
          {WIDTHS.map((w) => (
            <button
              key={w} type="button" onClick={() => onPatch({ lineWidth: w })}
              className={cn(
                'h-[28px] rounded-[4px] border font-num text-[11px] cursor-pointer',
                Math.abs(drawing.lineWidth - w) < 0.3
                  ? 'border-white bg-white font-semibold text-black'
                  : 'border-line bg-elevated text-ink-secondary hover:text-ink',
              )}
            >
              {w}px
            </button>
          ))}
        </div>
      </Row>
      <Row label="Line style">
        <div className="grid grid-cols-3 gap-1.5">
          {STYLES.map((st) => (
            <button
              key={st.id} type="button" onClick={() => onPatch({ lineStyle: st.id })}
              className={cn(
                'h-[28px] rounded-[4px] border text-[11px] cursor-pointer',
                drawing.lineStyle === st.id
                  ? 'border-white bg-white font-semibold text-black'
                  : 'border-line bg-elevated text-ink-secondary hover:text-ink',
              )}
            >
              {st.label}
            </button>
          ))}
        </div>
      </Row>
      {showOpacity && (
        <Row label={`Fill opacity (${opacityPct}%)`}>
          <input
            type="range" min={0} max={60} step={2} value={Math.min(60, opacityPct)}
            onChange={(e) => onPatch({ opacity: Number(e.target.value) / 100 })}
            className="h-1 w-full cursor-pointer accent-white"
          />
        </Row>
      )}
      {showExtend && (
        <CheckRow label="Extend right" checked={drawing.extendRight} onChange={(extendRight) => onPatch({ extendRight })} />
      )}
      <div className="space-y-3 border-t border-line pt-3">
        <Row label="Label">
          <input
            type="text" value={drawing.label} placeholder="Optional chart label…"
            onChange={(e) => onPatch({ label: e.target.value })}
            className={INPUT_CLS}
          />
        </Row>
        <Row label="Align horizontal">
          <div className="grid grid-cols-3 gap-1.5">
            {ALIGN_H.map((a) => (
              <button
                key={a.id} type="button" onClick={() => onPatch({ labelAlignH: a.id })}
                className={cn('h-[26px] rounded-[4px] border text-[11px] cursor-pointer', lblStyle.alignH === a.id ? 'border-white bg-white font-semibold text-black' : 'border-line bg-elevated text-ink-secondary hover:text-ink')}
              >
                {a.label}
              </button>
            ))}
          </div>
        </Row>
        <Row label="Align vertical">
          <div className="grid grid-cols-3 gap-1.5">
            {ALIGN_V.map((a) => (
              <button
                key={a.id} type="button" onClick={() => onPatch({ labelAlignV: a.id })}
                className={cn('h-[26px] rounded-[4px] border text-[11px] cursor-pointer', lblStyle.alignV === a.id ? 'border-white bg-white font-semibold text-black' : 'border-line bg-elevated text-ink-secondary hover:text-ink')}
              >
                {a.label}
              </button>
            ))}
          </div>
        </Row>
        <CheckRow label="Label background box" checked={lblStyle.showBg} onChange={(labelBg) => onPatch({ labelBg })} />
      </div>
    </div>
  );
}

function TextStyleEditor({ drawing, onPatch }: { drawing: DrawingItem; onPatch: (p: Partial<DrawingItem>) => void }) {
  return (
    <div className="space-y-3.5 text-[12px] text-ink">
      <ColorRow label="Text color" value={drawing.color} onChange={(color) => onPatch({ color })} />
      <Row label="Font size">
        <select value={resolveTextFontSize(drawing)} onChange={(e) => onPatch({ fontSize: Number(e.target.value) })} className={INPUT_CLS}>
          {TEXT_FONT_SIZES.map((sz) => <option key={sz} value={sz} className="bg-elevated">{sz}px</option>)}
        </select>
      </Row>
      <CheckRow label="Bold" checked={Boolean(drawing.fontBold)} onChange={(fontBold) => onPatch({ fontBold })} />
      <CheckRow label="Italic" checked={Boolean(drawing.fontItalic)} onChange={(fontItalic) => onPatch({ fontItalic })} />
      <Row label="Text">
        <input type="text" value={drawing.label} onChange={(e) => onPatch({ label: e.target.value })} className={INPUT_CLS} />
      </Row>
    </div>
  );
}

function EmojiStyleEditor({ drawing, onPatch }: { drawing: DrawingItem; onPatch: (p: Partial<DrawingItem>) => void }) {
  const size = resolveEmojiSizePx(drawing);
  const pct = Math.round(resolveEmojiOpacity(drawing) * 100);
  const rot = resolveEmojiRotationDeg(drawing);
  return (
    <div className="space-y-4 text-[12px] text-ink">
      <Row label={`Size (${size}px)`}>
        <input type="range" min={MIN_EMOJI_SIZE} max={MAX_EMOJI_SIZE} step={2} value={size} onChange={(e) => onPatch({ emojiSize: Number(e.target.value) })} className="h-1 w-full cursor-pointer accent-white" />
      </Row>
      <Row label={`Rotation (${rot}°)`}>
        <div className="flex items-center gap-2">
          <input type="range" min={-180} max={180} step={5} value={rot} onChange={(e) => onPatch({ emojiRotation: Number(e.target.value) })} className="h-1 flex-1 cursor-pointer accent-white" />
          {rot !== 0 && (
            <button type="button" onClick={() => onPatch({ emojiRotation: 0 })} className="rounded-[4px] border border-line px-1.5 py-0.5 font-num text-[10px] text-ink-secondary hover:text-ink cursor-pointer">
              0°
            </button>
          )}
        </div>
      </Row>
      <Row label={`Opacity (${pct}%)`}>
        <input type="range" min={25} max={100} step={5} value={pct} onChange={(e) => onPatch({ opacity: Number(e.target.value) / 100 })} className="h-1 w-full cursor-pointer accent-white" />
      </Row>
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[120px_1fr] items-center gap-3">
      <span className="truncate text-[11.5px] text-ink-secondary">{label}</span>
      <div>{children}</div>
    </div>
  );
}

function ColorRow({ label, value, onChange }: { label: string; value: string; onChange: (hex: string) => void }) {
  const hex = normalizeHexInput(value || '#ffffff');
  return (
    <Row label={label}>
      <div className="flex flex-wrap items-center gap-1.5">
        {EXTENDED_COLOR_SWATCHES.map((sw) => (
          <button
            key={sw} type="button" onClick={() => onChange(sw)}
            className={cn('h-[18px] w-[18px] rounded-full border cursor-pointer', hex.toLowerCase() === sw ? 'border-white scale-110' : 'border-white/25')}
            style={{ backgroundColor: sw }}
          />
        ))}
        <input type="color" value={hex} onChange={(e) => onChange(e.target.value)} className="h-[22px] w-[28px] cursor-pointer rounded-[4px] border border-line bg-transparent p-0.5" />
      </div>
    </Row>
  );
}

function CheckRow({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-center justify-between gap-3 py-0.5 cursor-pointer">
      <span className="text-[11.5px] text-ink-secondary">{label}</span>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="h-3.5 w-3.5 accent-white cursor-pointer" />
    </label>
  );
}
