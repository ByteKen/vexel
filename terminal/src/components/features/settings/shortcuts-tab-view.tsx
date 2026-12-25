import { Keyboard } from 'lucide-react';
import { formatShortcutKeys } from '@/lib/platform';
import { SettingsSection } from './settings-primitives';

interface ShortcutGroup {
  title: string;
  items: { keys: string[]; action: string }[];
}

const GROUPS: ShortcutGroup[] = [
  {
    title: 'Navigation & Execution',
    items: [
      { keys: ['Ctrl', 'K'], action: 'Open Command Palette (search symbols, timeframes, commands)' },
      { keys: ['Ctrl', ','], action: 'Open Workspace Settings modal' },
      { keys: ['Ctrl', 'B'], action: 'Toggle right sidebar drawer (Agent / Execution / Watchlist / Objects)' },
      { keys: ['Ctrl', 'J'], action: 'Open Trade Journal modal' },
      { keys: ['Q'], action: 'Open Radial Favorites drawing dial (hold or tap to pin)' },
      { keys: ['Ctrl', '+ / - / 0'], action: 'Zoom UI scale up, down, or reset to 100%' },
      { keys: ['Shift', 'B'], action: 'Instant Market BUY (respects risk guards)' },
      { keys: ['Shift', 'S'], action: 'Instant Market SELL (respects risk guards)' },
      { keys: ['Esc'], action: 'Close modal, exit active drawing tool, or deselect drawing' },
      { keys: ['Ctrl', 'Z'], action: 'Undo last drawing change (Ctrl+Shift+Z or Ctrl+Y to redo)' },
      { keys: ['Ctrl', 'D'], action: 'Duplicate selected drawing' },
      { keys: ['Ctrl', 'C / V'], action: 'Copy and paste selected drawing' },
      { keys: ['Ctrl', 'L'], action: 'Lock or unlock selected drawing' },
      { keys: ['Ctrl', 'E'], action: 'Open Settings for selected drawing' },
      { keys: ['Ctrl', 'Shift', 'H'], action: 'Toggle visibility of all chart drawings' },
      { keys: ['Alt', 'M'], action: 'Toggle OHLC Magnet Snap' },
      { keys: ['Alt', 'A'], action: 'Create price alert on active symbol' },
      { keys: ['[ / ]'], action: 'Rotate selected emoji by -15° / +15° (or drag top handle)' },
      { keys: ['Del'], action: 'Delete selected unlocked drawing' },
    ],
  },
  {
    title: 'Chart & Price Axis Gestures',
    items: [
      { keys: ['Wheel'], action: 'Zoom candles horizontally; hover price axis + scroll to zoom Y' },
      { keys: ['Ctrl', 'Shift', 'R'], action: 'Reset / fit chart viewport' },
      { keys: ['Ctrl', 'Shift', 'F'], action: 'Toggle Fixed (Auto Y) vs Free Pan (2D)' },
      { keys: ['Dbl-Click Axis'], action: 'Reset right price scale back to Fixed Auto-Fit' },
      { keys: ['Shift + Draw'], action: 'Temporarily invert OHLC Magnet Snap while placing points' },
      { keys: ['Right-Click'], action: 'Open chart context menu or cancel active drawing draft' },
    ],
  },
  {
    title: 'Drawing Tools',
    items: [
      { keys: ['Alt', 'T'], action: 'Trendline' },
      { keys: ['Alt', 'H'], action: 'Horizontal Line' },
      { keys: ['Alt', 'J'], action: 'Horizontal Ray' },
      { keys: ['Alt', 'V'], action: 'Vertical Line' },
      { keys: ['Alt', 'C'], action: 'Cross Line' },
      { keys: ['Alt', 'F'], action: 'Fibonacci Retracement' },
      { keys: ['Alt', 'R'], action: 'Rectangle / Zone' },
      { keys: ['Alt', 'G'], action: 'Fair Value Gap (FVG)' },
      { keys: ['Alt', 'L'], action: 'Long Position R:R Tool (also Alt + P)' },
      { keys: ['Alt', 'S'], action: 'Short Position R:R Tool' },
      { keys: ['Alt', 'B'], action: 'Freehand Brush' },
      { keys: ['Alt', 'N'], action: 'Text Annotation' },
    ],
  },
];

export function ShortcutsTabView() {
  return (
    <div className="flex flex-col gap-3.5">
      {GROUPS.map((group) => (
        <SettingsSection
          key={group.title}
          title={group.title}
          icon={<Keyboard className="h-3.5 w-3.5 text-ink" />}
          padded={false}
        >
          <div className="divide-y divide-line-muted">
            {group.items.map((row) => (
              <div key={row.action} className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 text-[11px]">
                <span className="text-ink-secondary">{row.action}</span>
                <div className="flex items-center gap-1">
                  {formatShortcutKeys(row.keys).map((k) => (
                    <kbd
                      key={k}
                      className="rounded-[3px] border border-line bg-surface px-1.5 py-0.5 font-num text-[10px] font-medium text-ink"
                    >
                      {k}
                    </kbd>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </SettingsSection>
      ))}
    </div>
  );
}
