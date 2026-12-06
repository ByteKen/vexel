import { supportsFibExtend, supportsFibPrices } from '@/lib/drawings/fib-presets';
import { FIB_EXTEND_OPTIONS } from '@/lib/drawings/fib.types';
import { FibColorPopover } from './fib-color-popover';
import { BoxCheck, FibLevelsGrid } from './fib-levels-grid';
import type { DrawingKind, LineStrokeStyle } from '@/lib/drawings/drawing.types';
import type { FibConfig, FibExtendMode, FibLabelAlign, FibLabelFormat, FibLevelConfig } from '@/lib/drawings/fib.types';

interface FibStyleTabProps {
  kind: DrawingKind;
  config: FibConfig;
  onChange: (next: FibConfig) => void;
}

const LINE_STYLES: readonly LineStrokeStyle[] = ['solid', 'dashed', 'dotted'];
const LINE_WIDTHS = [1, 1.5, 2, 3] as const;

function nextStrokeStyle(cur: LineStrokeStyle): LineStrokeStyle {
  return LINE_STYLES[(LINE_STYLES.indexOf(cur) + 1) % LINE_STYLES.length];
}

function nextWidth(cur: number): number {
  const idx = LINE_WIDTHS.findIndex((w) => Math.abs(w - cur) < 0.15);
  return LINE_WIDTHS[(idx + 1) % LINE_WIDTHS.length];
}

function StrokePreview({ style, width = 1.5 }: { style: LineStrokeStyle; width?: number }) {
  const dash = style === 'dashed' ? '4 3' : style === 'dotted' ? '1.5 2.5' : undefined;
  return (
    <svg viewBox="0 0 38 10" className="h-[10px] w-[38px]" aria-hidden="true">
      <line x1="1" y1="5" x2="37" y2="5" stroke="currentColor" strokeWidth={width} strokeDasharray={dash} strokeLinecap="round" />
    </svg>
  );
}

export function FibStyleTab({ kind, config, onChange }: FibStyleTabProps) {
  const patch = (p: Partial<FibConfig>) => onChange({ ...config, ...p });

  const updateLevel = (idx: number, next: Partial<FibLevelConfig>) => {
    patch({ levels: config.levels.map((l, i) => (i === idx ? { ...l, ...next } : l)) });
  };

  const removeLevel = (idx: number) => {
    if (config.levels.length <= 1) return;
    patch({ levels: config.levels.filter((_, i) => i !== idx) });
  };

  const addLevel = () => {
    const maxRatio = config.levels.reduce((m, l) => Math.max(m, l.ratio), 0);
    const nextRatio = Number((maxRatio + (kind === 'fib-time-zone' ? 1 : 0.25)).toFixed(3));
    patch({ levels: [...config.levels, { ratio: nextRatio, color: '#2962ff', enabled: true }] });
  };

  const showExtend = supportsFibExtend(kind);
  const showPrices = supportsFibPrices(kind);
  const isSpiral = kind === 'fib-spiral';

  return (
    <div className="space-y-3.5 text-[12px] text-[#d6d6d6]">
      {/* Trend line */}
      <div className="grid grid-cols-[120px_1fr] items-center gap-2">
        <label className="flex items-center gap-2.5 cursor-pointer select-none" onClick={() => patch({ showTrendLine: !config.showTrendLine })}>
          <BoxCheck checked={config.showTrendLine} onToggle={() => {}} label="Toggle trend line" />
          <span>Trend line</span>
        </label>
        <div className="flex items-center gap-1.5">
          <FibColorPopover
            color={config.trendLineColor}
            disabled={!config.showTrendLine}
            onChange={(c) => patch({ trendLineColor: c })}
            ariaLabel="Trend line color"
          />
          <button
            type="button"
            title={`Trend line style: ${config.trendLineStyle}`}
            onClick={() => patch({ trendLineStyle: nextStrokeStyle(config.trendLineStyle) })}
            className="flex h-[28px] items-center justify-center rounded-[5px] border border-[#323232] bg-[#141414] px-2.5 text-[#c8c8c8] hover:border-[#555555] cursor-pointer"
          >
            <StrokePreview style={config.trendLineStyle} />
          </button>
        </div>
      </div>

      {/* Levels line */}
      <div className="grid grid-cols-[120px_1fr] items-center gap-2">
        <span className="text-[#c8c8c8]">{isSpiral ? 'Spiral line' : 'Levels line'}</span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            title={`Levels line style: ${config.levelsLineStyle}`}
            onClick={() => patch({ levelsLineStyle: nextStrokeStyle(config.levelsLineStyle) })}
            className="flex h-[28px] items-center justify-center rounded-[5px] border border-[#323232] bg-[#141414] px-2.5 text-[#e5e5e5] hover:border-[#555555] cursor-pointer"
          >
            <StrokePreview style={config.levelsLineStyle} width={config.levelsLineWidth} />
          </button>
          <button
            type="button"
            title={`Line thickness: ${config.levelsLineWidth}px`}
            onClick={() => patch({ levelsLineWidth: nextWidth(config.levelsLineWidth) })}
            className="flex h-[28px] min-w-[44px] items-center justify-center rounded-[5px] border border-[#323232] bg-[#141414] px-2 font-num text-[10.5px] text-[#c8c8c8] hover:border-[#555555] cursor-pointer"
          >
            {config.levelsLineWidth}px
          </button>
        </div>
      </div>

      {/* Extend */}
      {showExtend && (
        <div className="grid grid-cols-[120px_1fr] items-center gap-2">
          <span className="text-[#c8c8c8]">Extend</span>
          <select
            value={config.extendMode}
            onChange={(e) => patch({ extendMode: e.target.value as FibExtendMode })}
            aria-label="Extend lines"
            className="h-[30px] max-w-[186px] rounded-[5px] border border-[#323232] bg-[#141414] px-2.5 text-[12px] text-ink outline-none focus:border-[#2962ff] cursor-pointer"
          >
            {FIB_EXTEND_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value} className="bg-[#121212] text-ink">
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      )}

      {/* 2-Column TradingView Levels Grid */}
      <FibLevelsGrid
        levels={config.levels}
        allowAddRemove={!isSpiral}
        onUpdate={updateLevel}
        onRemove={removeLevel}
        onAdd={addLevel}
      />

      {/* Bottom style toggles */}
      <div className="space-y-2.5 border-t border-[#242424] pt-3">
        {!isSpiral && (
          <div className="grid grid-cols-[120px_1fr] items-center gap-2">
            <label className="flex items-center gap-2.5 cursor-pointer select-none" onClick={() => patch({ showBackground: !config.showBackground })}>
              <BoxCheck checked={config.showBackground} onToggle={() => {}} label="Toggle background fill" />
              <span>Background</span>
            </label>
            <div className="flex items-center gap-2">
              <input
                type="range"
                min={0}
                max={40}
                value={Math.round(config.backgroundOpacity * 100)}
                disabled={!config.showBackground}
                onChange={(e) => patch({ backgroundOpacity: Number(e.target.value) / 100 })}
                className="h-1 flex-1 accent-white disabled:opacity-40 cursor-pointer"
              />
              <span className="w-8 text-right font-num text-[10.5px] text-ink-muted">
                {Math.round(config.backgroundOpacity * 100)}%
              </span>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <label className="flex items-center gap-2 cursor-pointer select-none" onClick={() => patch({ reverse: !config.reverse })}>
            <BoxCheck checked={config.reverse} onToggle={() => {}} label="Reverse direction" />
            <span>Reverse</span>
          </label>
          {showPrices && (
            <label className="flex items-center gap-2 cursor-pointer select-none" onClick={() => patch({ showPrices: !config.showPrices })}>
              <BoxCheck checked={config.showPrices} onToggle={() => {}} label="Show prices" />
              <span>Prices</span>
            </label>
          )}
          {!isSpiral && (
            <label className="flex items-center gap-2 cursor-pointer select-none" onClick={() => patch({ showLabels: !config.showLabels })}>
              <BoxCheck checked={config.showLabels} onToggle={() => {}} label="Show labels" />
              <span>Labels</span>
            </label>
          )}
        </div>

        {!isSpiral && config.showLabels && (
          <div className="grid grid-cols-2 gap-3 pt-0.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-ink-muted">Levels</span>
              <select
                value={config.labelFormat}
                onChange={(e) => patch({ labelFormat: e.target.value as FibLabelFormat })}
                className="h-[26px] rounded-[4px] border border-[#323232] bg-[#141414] px-2 text-[11px] text-ink outline-none focus:border-[#2962ff] cursor-pointer"
              >
                <option value="values">Values</option>
                <option value="percent">Percent</option>
                <option value="none">None</option>
              </select>
            </div>
            {showPrices && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-ink-muted">Align</span>
                <select
                  value={config.labelAlign}
                  onChange={(e) => patch({ labelAlign: e.target.value as FibLabelAlign })}
                  className="h-[26px] rounded-[4px] border border-[#323232] bg-[#141414] px-2 text-[11px] text-ink outline-none focus:border-[#2962ff] cursor-pointer"
                >
                  <option value="left">Left</option>
                  <option value="center">Center</option>
                  <option value="right">Right</option>
                </select>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
