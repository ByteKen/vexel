import { RotateCcw } from 'lucide-react';
import { normalizeHexInput } from '@/lib/script/script-colors';
import { SCRIPT_REF_GROUPS } from '@/lib/script/script-templates';
import type { ScriptInputDef, ScriptInputValue } from '@/lib/script/script.types';

interface ScriptInputsBarProps {
  inputs: readonly ScriptInputDef[];
  hasOverrides: boolean;
  onChange: (inputId: string, value: ScriptInputValue) => void;
  onReset: () => void;
}

export function ScriptInputsBar({ inputs, hasOverrides, onChange, onReset }: ScriptInputsBarProps) {
  if (inputs.length === 0) {
    return (
      <div className="border-b border-line bg-surface-deep px-3 py-1.5 text-[10px] text-ink-muted">
        No <code className="font-num text-ink-secondary">input.*()</code> parameters declared in this script.
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-line bg-surface-deep px-3 py-1.5 text-[10px]">
      {inputs.map((inp) => (
        <label key={inp.id} className="inline-flex items-center gap-1.5 text-ink-secondary">
          <span className="max-w-[110px] truncate text-[9.5px] text-ink-muted" title={inp.title}>
            {inp.title}
          </span>
          {(inp.kind === 'int' || inp.kind === 'float') && (
            <input
              type="number"
              value={Number(inp.value)}
              min={inp.min}
              max={inp.max}
              step={inp.step ?? (inp.kind === 'int' ? 1 : 0.1)}
              onChange={(e) => {
                const n = Number(e.target.value);
                if (Number.isFinite(n)) onChange(inp.id, inp.kind === 'int' ? Math.round(n) : n);
              }}
              className="h-[21px] w-[58px] rounded-[3px] border border-line bg-elevated px-1.5 font-num text-[10px] text-ink outline-none focus:border-line-focus"
            />
          )}
          {inp.kind === 'bool' && (
            <input
              type="checkbox"
              checked={Boolean(inp.value)}
              onChange={(e) => onChange(inp.id, e.target.checked)}
              className="h-3.5 w-3.5 accent-white cursor-pointer"
            />
          )}
          {inp.kind === 'color' && (
            <input
              type="color"
              value={normalizeHexInput(String(inp.value))}
              onChange={(e) => onChange(inp.id, e.target.value)}
              className="h-[20px] w-[24px] cursor-pointer rounded-[2px] border border-line bg-transparent p-0"
            />
          )}
          {(inp.kind === 'source' || (inp.kind === 'string' && inp.options)) && (
            <select
              value={String(inp.value)}
              onChange={(e) => onChange(inp.id, e.target.value)}
              className="h-[21px] rounded-[3px] border border-line bg-elevated px-1 font-num text-[10px] text-ink outline-none focus:border-line-focus"
            >
              {(inp.options ?? []).map((opt) => (
                <option key={opt} value={opt}>{opt}</option>
              ))}
            </select>
          )}
          {inp.kind === 'string' && !inp.options && (
            <input
              type="text"
              value={String(inp.value)}
              onChange={(e) => onChange(inp.id, e.target.value)}
              className="h-[21px] w-[88px] rounded-[3px] border border-line bg-elevated px-1.5 text-[10px] text-ink outline-none focus:border-line-focus"
            />
          )}
        </label>
      ))}
      {hasOverrides && (
        <button
          type="button"
          onClick={onReset}
          className="ml-auto inline-flex h-[20px] items-center gap-1 rounded-[3px] border border-line px-1.5 text-[9.5px] text-ink-muted hover:border-line-focus hover:text-ink cursor-pointer"
        >
          <RotateCcw className="h-2.5 w-2.5" /> Reset
        </button>
      )}
    </div>
  );
}

export function ScriptSyntaxRefBar() {
  return (
    <div className="max-h-[120px] overflow-y-auto border-b border-line bg-surface-deep px-3 py-2 text-[9.5px] leading-relaxed text-ink-muted">
      <div className="mb-1 flex flex-wrap items-center justify-between gap-2 text-[9.5px] text-ink-secondary">
        <span className="font-semibold">Quick Reference · Read-only local indicator interpreter</span>
        <span className="text-[9px] text-ink-muted">Compatible with common Pine Script v5 syntax (independent of TradingView)</span>
      </div>
      <div className="grid grid-cols-1 gap-x-4 gap-y-0.5 md:grid-cols-2">
        {SCRIPT_REF_GROUPS.map((g) => (
          <div key={g.heading}>
            <span className="font-semibold text-ink-secondary">{g.heading}: </span>
            <span className="font-num">{g.items}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
