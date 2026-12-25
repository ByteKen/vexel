import { INDICATOR_SOURCES } from '@/lib/market/indicator-settings-utils';
import { normalizeHexInput } from '@/lib/script/script-colors';
import type {
  EmaIndicatorConfig,
  IndicatorSource,
  VwapAnchor,
  VwapIndicatorConfig,
} from '@/lib/market/indicator-settings-utils';
import type { ScriptInputDef, ScriptInputValue } from '@/lib/script/script.types';

const FIELD_CLS = 'h-[28px] w-full rounded-[4px] border border-line bg-surface-deep px-2 font-num text-[11.5px] text-ink outline-none focus:border-line-focus';

export function BuiltinEmaInputs({ cfg, onChange }: { cfg: EmaIndicatorConfig; onChange: (p: Partial<EmaIndicatorConfig>) => void }) {
  return (
    <div className="space-y-3">
      <FieldRow label="Length">
        <input
          type="number" min={1} max={500} value={cfg.length}
          onChange={(e) => { const n = Math.round(Number(e.target.value)); if (Number.isFinite(n) && n >= 1 && n <= 500) onChange({ length: n }); }}
          className={FIELD_CLS}
        />
      </FieldRow>
      <FieldRow label="Source">
        <select value={cfg.source} onChange={(e) => onChange({ source: e.target.value as IndicatorSource })} className={FIELD_CLS}>
          {INDICATOR_SOURCES.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      </FieldRow>
      <FieldRow label="Offset">
        <input
          type="number" min={-200} max={200} value={cfg.offset}
          onChange={(e) => { const n = Math.round(Number(e.target.value)); if (Number.isFinite(n) && n >= -200 && n <= 200) onChange({ offset: n }); }}
          className={FIELD_CLS}
        />
      </FieldRow>
    </div>
  );
}

export function BuiltinVwapInputs({ cfg, onChange }: { cfg: VwapIndicatorConfig; onChange: (p: Partial<VwapIndicatorConfig>) => void }) {
  return (
    <div className="space-y-3">
      <FieldRow label="Anchor Period">
        <select value={cfg.anchor} onChange={(e) => onChange({ anchor: e.target.value as VwapAnchor })} className={FIELD_CLS}>
          <option value="session">Session (Daily)</option>
          <option value="weekly">Weekly</option>
        </select>
      </FieldRow>
      <FieldRow label="Source">
        <select value={cfg.source} onChange={(e) => onChange({ source: e.target.value as IndicatorSource })} className={FIELD_CLS}>
          {INDICATOR_SOURCES.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      </FieldRow>
    </div>
  );
}

export function ScriptInputsTab({
  inputs, onChange,
}: { inputs: readonly ScriptInputDef[]; onChange: (id: string, val: ScriptInputValue) => void }) {
  if (inputs.length === 0) {
    return (
      <p className="py-4 text-[11px] text-ink-muted">
        This script does not declare any <code className="font-num text-ink-secondary">input.*()</code> parameters.
      </p>
    );
  }
  return (
    <div className="space-y-2.5">
      {inputs.map((inp) => (
        <FieldRow key={inp.id} label={inp.title}>
          {(inp.kind === 'int' || inp.kind === 'float') && (
            <input
              type="number" value={Number(inp.value)} min={inp.min} max={inp.max} step={inp.step ?? (inp.kind === 'int' ? 1 : 0.1)}
              onChange={(e) => { const n = Number(e.target.value); if (Number.isFinite(n)) onChange(inp.id, inp.kind === 'int' ? Math.round(n) : n); }}
              className={FIELD_CLS}
            />
          )}
          {inp.kind === 'bool' && (
            <label className="inline-flex h-[28px] items-center">
              <input type="checkbox" checked={Boolean(inp.value)} onChange={(e) => onChange(inp.id, e.target.checked)} className="h-3.5 w-3.5 accent-white cursor-pointer" />
            </label>
          )}
          {inp.kind === 'color' && (
            <div className="flex items-center gap-2">
              <input
                type="color" value={normalizeHexInput(String(inp.value))}
                onChange={(e) => onChange(inp.id, e.target.value)}
                className="h-[26px] w-[36px] cursor-pointer rounded-[4px] border border-line bg-transparent p-0.5"
              />
              <span className="font-num text-[10.5px] text-ink-muted">{String(inp.value)}</span>
            </div>
          )}
          {(inp.kind === 'source' || (inp.kind === 'string' && inp.options)) && (
            <select value={String(inp.value)} onChange={(e) => onChange(inp.id, e.target.value)} className={FIELD_CLS}>
              {(inp.options ?? []).map((opt) => <option key={opt} value={opt}>{opt}</option>)}
            </select>
          )}
          {inp.kind === 'string' && !inp.options && (
            <input type="text" value={String(inp.value)} onChange={(e) => onChange(inp.id, e.target.value)} className={FIELD_CLS} />
          )}
        </FieldRow>
      ))}
    </div>
  );
}

export function FieldRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[124px_1fr] items-center gap-3">
      <span className="truncate text-[11.5px] text-ink-secondary" title={label}>{label}</span>
      <div>{children}</div>
    </div>
  );
}
