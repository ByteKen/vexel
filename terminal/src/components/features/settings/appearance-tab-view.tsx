import { RotateCcw } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  CHART_APPEARANCE_PRESETS,
  CHART_TIMEZONE_OPTIONS,
  useChartAppearanceStore,
} from '@/stores/chart-appearance-state';
import { CheckOption, ColorSwatch, SegmentedPills } from './appearance-controls';
import { SETTINGS_FOCUS_RING, SETTINGS_INPUT_CLASS, SettingsSection } from './settings-primitives';
import type { ChartBgType, ChartGridMode, ChartLineStyleKind, ChartTimezoneId } from '@/stores/chart-appearance-state';

export function AppearanceTabView() {
  const cfg = useChartAppearanceStore((s) => s.appearance);
  const update = useChartAppearanceStore((s) => s.updateAppearance);
  const applyPreset = useChartAppearanceStore((s) => s.applyPreset);
  const reset = useChartAppearanceStore((s) => s.resetAppearance);

  return (
    <div className="flex flex-col gap-3.5">
      <SettingsSection
        title="Templates"
        trailing={
          <button
            type="button"
            onClick={reset}
            className={cn(
              'inline-flex h-[26px] items-center gap-1 rounded-[4px] border border-line bg-elevated px-2.5 text-[10.5px] text-ink-secondary transition-colors hover:border-line-focus hover:text-ink cursor-pointer',
              SETTINGS_FOCUS_RING,
            )}
          >
            <RotateCcw className="h-3 w-3" /> Reset Defaults
          </button>
        }
      >
        <div className="flex flex-wrap gap-1.5">
          {CHART_APPEARANCE_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => applyPreset(preset.id)}
              className={cn(
                'inline-flex min-h-[28px] items-center gap-1.5 rounded-[4px] border border-line bg-surface px-2.5 py-1 text-[11px] font-medium text-ink-secondary transition-colors hover:border-line-focus hover:text-ink cursor-pointer',
                SETTINGS_FOCUS_RING,
              )}
            >
              <span className="flex items-center gap-0.5" aria-hidden="true">
                <span className="h-2.5 w-2.5 rounded-[2px]" style={{ backgroundColor: preset.patch.bullBody }} />
                <span className="h-2.5 w-2.5 rounded-[2px]" style={{ backgroundColor: preset.patch.bearBody }} />
              </span>
              <span>{preset.label}</span>
            </button>
          ))}
        </div>
      </SettingsSection>

      <SettingsSection title="Candles">
        <div className="flex flex-col gap-2.5">
          <div className="flex items-center justify-between gap-3">
            <CheckOption checked={cfg.showBody} label="Body" onChange={(showBody) => update({ showBody })} />
            <div className="flex items-center gap-1.5">
              <ColorSwatch value={cfg.bullBody} label="Bullish body" disabled={!cfg.showBody} onChange={(bullBody) => update({ bullBody })} />
              <ColorSwatch value={cfg.bearBody} label="Bearish body" disabled={!cfg.showBody} onChange={(bearBody) => update({ bearBody })} />
            </div>
          </div>

          <div className="flex items-center justify-between gap-3">
            <CheckOption checked={cfg.showBorders} label="Borders" onChange={(showBorders) => update({ showBorders })} />
            <div className="flex items-center gap-1.5">
              <ColorSwatch value={cfg.bullBorder} label="Bullish border" disabled={!cfg.showBorders} onChange={(bullBorder) => update({ bullBorder })} />
              <ColorSwatch value={cfg.bearBorder} label="Bearish border" disabled={!cfg.showBorders} onChange={(bearBorder) => update({ bearBorder })} />
            </div>
          </div>

          <div className="flex items-center justify-between gap-3">
            <CheckOption checked={cfg.showWicks} label="Wick" onChange={(showWicks) => update({ showWicks })} />
            <div className="flex items-center gap-1.5">
              <ColorSwatch value={cfg.bullWick} label="Bullish wick" disabled={!cfg.showWicks} onChange={(bullWick) => update({ bullWick })} />
              <ColorSwatch value={cfg.bearWick} label="Bearish wick" disabled={!cfg.showWicks} onChange={(bearWick) => update({ bearWick })} />
            </div>
          </div>

          <div className="flex flex-wrap gap-x-5 gap-y-2 border-t border-line-muted pt-2.5">
            <CheckOption checked={cfg.showPriceLine} label="Last price horizontal line" onChange={(showPriceLine) => update({ showPriceLine })} />
            <CheckOption checked={cfg.showPositionZones} label="Live position R:R zones" onChange={(showPositionZones) => update({ showPositionZones })} />
          </div>
        </div>
      </SettingsSection>

      <SettingsSection title="Canvas & Scales">
        <div className="flex flex-col gap-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11.5px] text-ink">Background</span>
            <div className="flex items-center gap-2">
              <SegmentedPills<ChartBgType>
                ariaLabel="Chart background style"
                value={cfg.bgType}
                options={[{ id: 'gradient', label: 'Gradient' }, { id: 'solid', label: 'Solid' }]}
                onChange={(bgType) => update({ bgType })}
              />
              <ColorSwatch value={cfg.bgTop} label={cfg.bgType === 'gradient' ? 'Top background' : 'Background'} onChange={(bgTop) => update({ bgTop })} />
              {cfg.bgType === 'gradient' && (
                <ColorSwatch value={cfg.bgBottom} label="Bottom background" onChange={(bgBottom) => update({ bgBottom })} />
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11.5px] text-ink">Grid lines</span>
            <div className="flex items-center gap-2">
              <SegmentedPills<ChartGridMode>
                ariaLabel="Chart grid line visibility"
                value={cfg.gridMode}
                options={[
                  { id: 'both', label: 'Both' },
                  { id: 'horizontal', label: 'Horz' },
                  { id: 'vertical', label: 'Vert' },
                  { id: 'none', label: 'Off' },
                ]}
                onChange={(gridMode) => update({ gridMode })}
              />
              <ColorSwatch value={cfg.gridColor} label="Grid color" disabled={cfg.gridMode === 'none'} onChange={(gridColor) => update({ gridColor })} />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11.5px] text-ink">Crosshair</span>
            <div className="flex items-center gap-2">
              <SegmentedPills<ChartLineStyleKind>
                ariaLabel="Crosshair line style"
                value={cfg.crosshairStyle}
                options={[
                  { id: 'dashed', label: 'Dashed' },
                  { id: 'solid', label: 'Solid' },
                  { id: 'dotted', label: 'Dotted' },
                ]}
                onChange={(crosshairStyle) => update({ crosshairStyle })}
              />
              <ColorSwatch value={cfg.crosshairColor} label="Crosshair color" onChange={(crosshairColor) => update({ crosshairColor })} />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11.5px] text-ink">Scale text</span>
            <div className="flex items-center gap-2">
              <SegmentedPills<'11' | '12' | '13'>
                ariaLabel="Price scale font size"
                value={String(cfg.scaleFontSize) as '11' | '12' | '13'}
                options={[{ id: '11', label: '11px' }, { id: '12', label: '12px' }, { id: '13', label: '13px' }]}
                onChange={(v) => update({ scaleFontSize: Number(v) as 11 | 12 | 13 })}
              />
              <ColorSwatch value={cfg.scaleTextColor} label="Scale text color" onChange={(scaleTextColor) => update({ scaleTextColor })} />
            </div>
          </div>

          <div className="flex items-center justify-between gap-2">
            <CheckOption checked={cfg.showWatermark} label="Symbol watermark" onChange={(showWatermark) => update({ showWatermark })} />
            <ColorSwatch value={cfg.watermarkColor} label="Watermark color" disabled={!cfg.showWatermark} onChange={(watermarkColor) => update({ watermarkColor })} />
          </div>
        </div>
      </SettingsSection>

      <SettingsSection title="Status Line & Timezone">
        <div className="flex flex-col gap-2.5">
          <div className="flex flex-wrap gap-x-5 gap-y-2">
            <CheckOption checked={cfg.showOhlc} label="OHLC values" onChange={(showOhlc) => update({ showOhlc })} />
            <CheckOption checked={cfg.showOhlcVolume} label="Bar volume" onChange={(showOhlcVolume) => update({ showOhlcVolume })} />
            <CheckOption checked={cfg.showIndicatorValues} label="EMA / VWAP readout" onChange={(showIndicatorValues) => update({ showIndicatorValues })} />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line-muted pt-2.5">
            <label htmlFor="settings-chart-timezone" className="text-[11.5px] text-ink">
              Timezone
            </label>
            <select
              id="settings-chart-timezone"
              value={cfg.timezone}
              onChange={(e) => update({ timezone: e.target.value as ChartTimezoneId })}
              className={cn(SETTINGS_INPUT_CLASS, 'font-num cursor-pointer')}
            >
              {CHART_TIMEZONE_OPTIONS.map((tz) => (
                <option key={tz.id} value={tz.id} className="bg-elevated text-ink">
                  {tz.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </SettingsSection>
    </div>
  );
}
