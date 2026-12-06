import { Keyboard } from 'lucide-react';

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
      { keys: ['Ctrl', '+ / - / 0'], action: 'Zoom UI scale up, down, or reset to 100%' },
      { keys: ['Shift', 'B'], action: 'Instant Market BUY (respects risk guards)' },
      { keys: ['Shift', 'S'], action: 'Instant Market SELL (respects risk guards)' },
      { keys: ['Esc'], action: 'Close modal, exit active drawing tool, or deselect drawing' },
      { keys: ['Ctrl', 'Z'], action: 'Undo last drawing change (Ctrl+Shift+Z or Ctrl+Y to redo)' },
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
    <div className="flex flex-col gap-3">
      {GROUPS.map((group) => (
        <section key={group.title} className="rounded-[6px] border border-line bg-surface-deep">
          <div className="flex items-center gap-1.5 border-b border-line px-3.5 py-2 text-[10px] font-semibold uppercase tracking-[0.08em] text-ink-secondary">
            <Keyboard className="h-3.5 w-3.5 text-ink" />
            {group.title}
          </div>
          <div className="divide-y divide-line-muted">
            {group.items.map((row) => (
              <div key={row.action} className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-1.5 text-[11px]">
                <span className="text-ink-secondary">{row.action}</span>
                <div className="flex items-center gap-1">
                  {row.keys.map((k) => (
                    <kbd
                      key={k}
                      className="rounded-[3px] border border-line bg-surface px-1.5 py-0.5 font-num text-[9.5px] font-medium text-ink"
                    >
                      {k}
                    </kbd>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
