import { getSymbolSpec } from '@/constants/symbols';
import {
  applyPositionTargetRr,
  matchVpPaletteId,
  POSITION_RR_PRESETS,
  resolvePositionStyle,
  resolveVpStyle,
  VP_PALETTE_PRESETS,
  VP_ROW_OPTIONS,
} from '@/lib/drawings/drawing-style-utils';
import { normalizeHexInput } from '@/lib/script/script-colors';
import { cn } from '@/lib/utils';
import type { DrawingItem } from '@/lib/drawings/drawing.types';

const INPUT_CLS = 'h-[30px] w-full rounded-[5px] border border-line bg-elevated px-2.5 font-num text-[11.5px] text-ink outline-none focus:border-buy';

export function VpStyleEditor({ drawing, onPatch }: { drawing: DrawingItem; onPatch: (p: Partial<DrawingItem>) => void }) {
  const vp = resolveVpStyle(drawing);
  const activeId = matchVpPaletteId(vp);
  const setVp = (patch: Partial<typeof vp>) => onPatch({ vpConfig: { ...vp, ...patch } });

  return (
    <div className="space-y-3.5 text-[12px] text-ink">
      <div className="space-y-1.5">
        <span className="text-[11px] text-ink-secondary">Color Palette</span>
        <div className="grid grid-cols-3 gap-1.5">
          {VP_PALETTE_PRESETS.map((p) => (
            <button
              key={p.id} type="button"
              onClick={() => setVp({ upColor: p.upColor, downColor: p.downColor, pocColor: p.pocColor })}
              className={cn(
                'flex h-[30px] items-center justify-center gap-1.5 rounded-[5px] border px-2 text-[11px] cursor-pointer',
                activeId === p.id
                  ? 'border-white bg-white/12 font-medium text-white'
                  : 'border-line bg-elevated text-ink-secondary hover:text-ink',
              )}
            >
              <span className="flex -space-x-1">
                <span className="h-2.5 w-2.5 rounded-full border border-surface" style={{ backgroundColor: p.upColor }} />
                <span className="h-2.5 w-2.5 rounded-full border border-surface" style={{ backgroundColor: p.downColor }} />
              </span>
              <span className="truncate">{p.label}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <label className="space-y-1">
          <span className="text-[11px] text-ink-secondary">Rows</span>
          <select value={vp.rows} onChange={(e) => setVp({ rows: Number(e.target.value) })} className={INPUT_CLS}>
            {VP_ROW_OPTIONS.map((n) => <option key={n} value={n} className="bg-elevated">{n} rows</option>)}
          </select>
        </label>
        <label className="space-y-1">
          <span className="text-[11px] text-ink-secondary">Value Area (%)</span>
          <input
            type="number" min={40} max={95} step={5} value={vp.valueAreaPct}
            onChange={(e) => { const n = Math.round(Number(e.target.value)); if (Number.isFinite(n) && n >= 40 && n <= 95) setVp({ valueAreaPct: n }); }}
            className={INPUT_CLS}
          />
        </label>
      </div>

      <div className="grid grid-cols-2 gap-2.5 pt-0.5">
        <MiniColor label="Up volume" value={vp.upColor} onChange={(upColor) => setVp({ upColor })} />
        <MiniColor label="Down volume" value={vp.downColor} onChange={(downColor) => setVp({ downColor })} />
        <MiniColor label="POC line" value={vp.pocColor} onChange={(pocColor) => setVp({ pocColor })} />
        <MiniColor label="VAH / VAL" value={vp.vaLineColor} onChange={(vaLineColor) => setVp({ vaLineColor })} />
      </div>

      <div className="space-y-1.5 border-t border-line pt-2.5">
        <CheckRow label="Show POC line" checked={vp.showPoc} onChange={(showPoc) => setVp({ showPoc })} />
        <CheckRow label="Show VAH / VAL lines" checked={vp.showVaLines} onChange={(showVaLines) => setVp({ showVaLines })} />
        <CheckRow label="Show range backdrop" checked={vp.showVaShade} onChange={(showVaShade) => setVp({ showVaShade })} />
        {drawing.kind === 'frvp' && (
          <CheckRow label="Extend POC / VA right" checked={drawing.extendRight} onChange={(extendRight) => onPatch({ extendRight })} />
        )}
      </div>
    </div>
  );
}

export function PositionStyleEditor({ drawing, onPatch }: { drawing: DrawingItem; onPatch: (p: Partial<DrawingItem>) => void }) {
  const ps = resolvePositionStyle(drawing);
  const spec = getSymbolSpec(drawing.symbol);
  const setPs = (patch: Partial<typeof ps>) => onPatch({ positionConfig: { ...ps, ...patch } });
  const applyRatio = (rr: number) => {
    const nextTp = applyPositionTargetRr(drawing, rr, spec.precision);
    onPatch({
      positionConfig: { ...ps, defaultRr: rr },
      ...(nextTp !== null ? { tpPrice: nextTp } : {}),
    });
  };
  const opacityPct = Math.round(ps.zoneOpacity * 100);

  return (
    <div className="space-y-3.5 text-[12px] text-ink">
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <span className="text-[11px] text-ink-secondary">Default Risk : Reward Ratio</span>
          <span className="font-num text-[11px] text-ink">1 : {ps.defaultRr}</span>
        </div>
        <div className="grid grid-cols-5 gap-1.5">
          {POSITION_RR_PRESETS.map((rr) => (
            <button
              key={rr} type="button" onClick={() => applyRatio(rr)}
              className={cn(
                'h-[28px] rounded-[4px] border font-num text-[11px] cursor-pointer',
                Math.abs(ps.defaultRr - rr) < 0.05
                  ? 'border-white bg-white font-semibold text-black'
                  : 'border-line bg-elevated text-ink-secondary hover:text-ink',
              )}
            >
              1:{rr}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2">
        <MiniColor label="Target (TP)" value={ps.tpColor} onChange={(tpColor) => setPs({ tpColor })} />
        <MiniColor label="Stop (SL)" value={ps.slColor} onChange={(slColor) => setPs({ slColor })} />
        <MiniColor label="Entry line" value={ps.entryColor} onChange={(entryColor) => setPs({ entryColor })} />
      </div>
      <div className="grid grid-cols-[120px_1fr] items-center gap-3">
        <span className="truncate text-[11.5px] text-ink-secondary">Zone opacity ({opacityPct}%)</span>
        <input
          type="range" min={4} max={40} step={2} value={opacityPct}
          onChange={(e) => setPs({ zoneOpacity: Number(e.target.value) / 100 })}
          className="h-1 w-full cursor-pointer accent-white"
        />
      </div>
      <CheckRow label="Show historical price trail" checked={ps.showTrail} onChange={(showTrail) => setPs({ showTrail })} />
    </div>
  );
}

function MiniColor({ label, value, onChange }: { label: string; value: string; onChange: (hex: string) => void }) {
  const hex = normalizeHexInput(value);
  return (
    <label className="flex items-center justify-between gap-2 rounded-[5px] border border-line bg-elevated px-2 py-1.5 cursor-pointer">
      <span className="truncate text-[11px] text-ink-secondary">{label}</span>
      <input type="color" value={hex} onChange={(e) => onChange(e.target.value)} className="h-[20px] w-[24px] shrink-0 cursor-pointer rounded-[3px] border border-line bg-transparent p-0" />
    </label>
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
