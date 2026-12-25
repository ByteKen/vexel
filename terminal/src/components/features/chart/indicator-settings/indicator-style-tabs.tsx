import { ALL_TIMEFRAME_VISIBILITY } from '@/lib/market/indicator-settings-utils';
import { normalizeHexInput } from '@/lib/script/script-colors';
import { FieldRow } from './indicator-inputs-tab';
import type {
  IndicatorLineStyle,
  IndicatorVisibility,
  ScriptPlotStyleOverride,
  ScriptUiPrefs,
  VolumeIndicatorConfig,
} from '@/lib/market/indicator-settings-utils';
import type { ScriptPlotMeta } from '@/stores/script-state';

const LINE_STYLES: ReadonlyArray<{ value: IndicatorLineStyle; label: string }> = [
  { value: 'solid', label: 'Solid' },
  { value: 'dashed', label: 'Dashed' },
  { value: 'dotted', label: 'Dotted' },
];

const VIS_ROWS: ReadonlyArray<{ key: keyof IndicatorVisibility; label: string }> = [
  { key: 'minutes', label: 'Minutes (1m – 45m, custom)' },
  { key: 'hours', label: 'Hours (1H – 12H, custom)' },
  { key: 'days', label: 'Days (1D, custom)' },
  { key: 'weeks', label: 'Weeks (1W, custom)' },
  { key: 'months', label: 'Months (1M, custom)' },
];

export function SingleLineStyleTab({
  label, visible, color, lineWidth, lineStyle, priceScaleLabel, statusLineValue, statusLineInputs, onChange,
}: {
  label: string; visible: boolean; color: string; lineWidth: 1 | 2 | 3 | 4; lineStyle: IndicatorLineStyle;
  priceScaleLabel: boolean; statusLineValue: boolean; statusLineInputs: boolean;
  onChange: (p: { hidden?: boolean; color?: string; lineWidth?: 1 | 2 | 3 | 4; lineStyle?: IndicatorLineStyle; priceScaleLabel?: boolean; statusLineValue?: boolean; statusLineInputs?: boolean }) => void;
}) {
  return (
    <div className="space-y-4">
      <PlotStyleRow
        label={label} checked={visible} color={color} lineWidth={lineWidth} lineStyle={lineStyle}
        onToggle={(v) => onChange({ hidden: !v })}
        onColor={(c) => onChange({ color: c })}
        onWidth={(w) => onChange({ lineWidth: w })}
        onStyle={(s) => onChange({ lineStyle: s })}
      />
      <StatusFlagsSection
        priceScaleLabel={priceScaleLabel} statusLineValue={statusLineValue} statusLineInputs={statusLineInputs}
        onPriceScale={(v) => onChange({ priceScaleLabel: v })}
        onStatusVal={(v) => onChange({ statusLineValue: v })}
        onStatusInputs={(v) => onChange({ statusLineInputs: v })}
      />
    </div>
  );
}

export function VolumeStyleTab({ cfg, onChange }: { cfg: VolumeIndicatorConfig; onChange: (p: Partial<VolumeIndicatorConfig>) => void }) {
  return (
    <div className="space-y-3.5">
      <FieldRow label="Growing bar">
        <div className="flex items-center gap-2">
          <input type="color" value={normalizeHexInput(cfg.upColor)} onChange={(e) => onChange({ upColor: e.target.value })} className="h-[26px] w-[36px] cursor-pointer rounded-[4px] border border-line bg-transparent p-0.5" />
          <span className="font-num text-[10.5px] text-ink-muted">{cfg.upColor}</span>
        </div>
      </FieldRow>
      <FieldRow label="Falling bar">
        <div className="flex items-center gap-2">
          <input type="color" value={normalizeHexInput(cfg.downColor)} onChange={(e) => onChange({ downColor: e.target.value })} className="h-[26px] w-[36px] cursor-pointer rounded-[4px] border border-line bg-transparent p-0.5" />
          <span className="font-num text-[10.5px] text-ink-muted">{cfg.downColor}</span>
        </div>
      </FieldRow>
      <StatusFlagsSection
        priceScaleLabel={cfg.priceScaleLabel} statusLineValue={cfg.statusLineValue}
        onPriceScale={(v) => onChange({ priceScaleLabel: v })}
        onStatusVal={(v) => onChange({ statusLineValue: v })}
      />
    </div>
  );
}

export function ScriptStyleTab({
  plots, prefs, onPlotChange, onPrefsChange,
}: {
  plots: readonly ScriptPlotMeta[];
  prefs: ScriptUiPrefs;
  onPlotChange: (plotId: string, patch: Partial<ScriptPlotStyleOverride>) => void;
  onPrefsChange: (patch: Partial<ScriptUiPrefs>) => void;
}) {
  return (
    <div className="space-y-4">
      {plots.length > 0 ? (
        <div className="space-y-2">
          {plots.map((pl) => {
            const ov = prefs.plotStyles[pl.id];
            return (
              <PlotStyleRow
                key={pl.id}
                label={pl.title}
                checked={ov?.visible ?? pl.visible}
                color={ov?.color ?? pl.color}
                lineWidth={(ov?.lineWidth ?? pl.linewidth) as 1 | 2 | 3 | 4}
                lineStyle={ov?.lineStyle ?? 'solid'}
                onToggle={(v) => onPlotChange(pl.id, { visible: v })}
                onColor={(c) => onPlotChange(pl.id, { color: c })}
                onWidth={(w) => onPlotChange(pl.id, { lineWidth: w })}
                onStyle={(s) => onPlotChange(pl.id, { lineStyle: s })}
              />
            );
          })}
        </div>
      ) : (
        <p className="text-[11px] text-ink-muted">No line/histogram plots (markers &amp; fills inherit script colors).</p>
      )}
      <StatusFlagsSection
        priceScaleLabel={prefs.priceScaleLabel} statusLineValue={prefs.statusLineValue} statusLineInputs={prefs.statusLineInputs}
        onPriceScale={(v) => onPrefsChange({ priceScaleLabel: v })}
        onStatusVal={(v) => onPrefsChange({ statusLineValue: v })}
        onStatusInputs={(v) => onPrefsChange({ statusLineInputs: v })}
      />
    </div>
  );
}

export function IndicatorVisibilityTab({ vis, onChange }: { vis: IndicatorVisibility; onChange: (next: IndicatorVisibility) => void }) {
  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-semibold uppercase tracking-[0.07em] text-ink-muted">Visible Timeframes</span>
        <button type="button" onClick={() => onChange({ ...ALL_TIMEFRAME_VISIBILITY })} className="text-[10px] text-ink-secondary hover:text-ink cursor-pointer">
          Show on all
        </button>
      </div>
      <div className="space-y-2 pt-0.5">
        {VIS_ROWS.map((r) => (
          <CheckRow key={r.key} label={r.label} checked={vis[r.key]} onChange={(v) => onChange({ ...vis, [r.key]: v })} />
        ))}
      </div>
    </div>
  );
}

function PlotStyleRow({ label, checked, color, lineWidth, lineStyle, onToggle, onColor, onWidth, onStyle }: {
  label: string; checked: boolean; color: string; lineWidth: 1 | 2 | 3 | 4; lineStyle: IndicatorLineStyle;
  onToggle: (v: boolean) => void; onColor: (c: string) => void; onWidth: (w: 1 | 2 | 3 | 4) => void; onStyle: (s: IndicatorLineStyle) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-2">
      <label className="flex min-w-0 flex-1 items-center gap-2 text-[11.5px] text-ink cursor-pointer">
        <input type="checkbox" checked={checked} onChange={(e) => onToggle(e.target.checked)} className="h-3.5 w-3.5 shrink-0 accent-white cursor-pointer" />
        <span className="truncate" title={label}>{label}</span>
      </label>
      <div className="flex shrink-0 items-center gap-1.5">
        <input type="color" value={normalizeHexInput(color)} onChange={(e) => onColor(e.target.value)} className="h-[24px] w-[28px] cursor-pointer rounded-[4px] border border-line bg-transparent p-0.5" />
        <select value={lineWidth} onChange={(e) => onWidth(Number(e.target.value) as 1 | 2 | 3 | 4)} aria-label="Line width" className="h-[24px] rounded-[4px] border border-line bg-surface-deep px-1 font-num text-[10.5px] text-ink outline-none">
          {[1, 2, 3, 4].map((w) => <option key={w} value={w}>{w}px</option>)}
        </select>
        <select value={lineStyle} onChange={(e) => onStyle(e.target.value as IndicatorLineStyle)} aria-label="Line style" className="h-[24px] rounded-[4px] border border-line bg-surface-deep px-1 text-[10.5px] text-ink outline-none">
          {LINE_STYLES.map((st) => <option key={st.value} value={st.value}>{st.label}</option>)}
        </select>
      </div>
    </div>
  );
}

function StatusFlagsSection({ priceScaleLabel, statusLineValue, statusLineInputs, onPriceScale, onStatusVal, onStatusInputs }: {
  priceScaleLabel: boolean; statusLineValue: boolean; statusLineInputs?: boolean;
  onPriceScale: (v: boolean) => void; onStatusVal: (v: boolean) => void; onStatusInputs?: (v: boolean) => void;
}) {
  return (
    <div className="space-y-3 border-t border-line pt-3">
      <div className="space-y-2">
        <div className="text-[9.5px] font-semibold uppercase tracking-[0.08em] text-ink-muted">Output Values</div>
        <CheckRow label="Labels on price scale" checked={priceScaleLabel} onChange={onPriceScale} />
        <CheckRow label="Values in status line" checked={statusLineValue} onChange={onStatusVal} />
      </div>
      {statusLineInputs !== undefined && onStatusInputs && (
        <div className="space-y-2">
          <div className="text-[9.5px] font-semibold uppercase tracking-[0.08em] text-ink-muted">Input Values</div>
          <CheckRow label="Inputs in status line" checked={statusLineInputs} onChange={onStatusInputs} />
        </div>
      )}
    </div>
  );
}

function CheckRow({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-center gap-2 text-[11.5px] text-ink-secondary hover:text-ink cursor-pointer">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="h-3.5 w-3.5 accent-white cursor-pointer" />
      <span>{label}</span>
    </label>
  );
}
