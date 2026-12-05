import { Keyboard } from 'lucide-react';

interface ShortcutGroup {
  title: string;
  items: { keys: string[]; action: string }[];
}

const GROUPS: ShortcutGroup[] = [
  {
    title: 'Navigation & Execution',
    items: [
      { keys: ['Ctrl', 'K'], action: 'Open Command Palette (search symbols, timeframes, watchlist)' },
      { keys: ['Shift', 'B'], action: 'Instant Market BUY (0.50 lots default — respects risk guards)' },
      { keys: ['Shift', 'S'], action: 'Instant Market SELL (0.50 lots default — respects risk guards)' },
      { keys: ['Esc'], action: 'Close modal, exit active drawing tool, or deselect drawing' },
      { keys: ['Ctrl', 'Z'], action: 'Undo last drawing change' },
      { keys: ['Ctrl', 'Shift', 'Z'], action: 'Redo drawing change (also Ctrl + Y)' },
      { keys: ['Del'], action: 'Delete selected unlocked drawing (also Backspace)' },
    ],
  },
  {
    title: 'Chart & Price Axis Gestures',
    items: [
      { keys: ['Wheel'], action: 'Zoom candles horizontally on chart; hover price axis + scroll to zoom Y height' },
      { keys: ['Drag'], action: 'Pan time in Fixed mode; drag freely in 2D (X & Y) in Free Pan mode' },
      { keys: ['Dbl-Click Axis'], action: 'Reset right price scale back to Fixed Auto-Fit' },
      { keys: ['Shift + Draw'], action: 'Temporarily invert OHLC Magnet Snap while placing anchor points' },
      { keys: ['Right-Click'], action: 'Cancel in-progress drawing draft' },
      { keys: ['Dbl-Click Bar'], action: 'Double-click the top window bar to maximize / restore VEXEL' },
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

export function HotkeysCard() {
  return (
    <div className="flex flex-col gap-3">
      {GROUPS.map((group) => (
        <section key={group.title} className="rounded-[6px] border border-line bg-surface">
          <div className="flex items-center gap-1.5 border-b border-line px-3.5 py-2.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-ink-secondary">
            <Keyboard className="h-3.5 w-3.5 text-ink" />
            {group.title}
          </div>
          <div className="divide-y divide-line-muted">
            {group.items.map((row) => (
              <div key={row.action} className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 text-[11px]">
                <span className="text-ink-secondary">{row.action}</span>
                <div className="flex items-center gap-1">
                  {row.keys.map((k) => (
                    <kbd
                      key={k}
                      className="rounded-[3px] border border-line bg-surface-deep px-1.5 py-0.5 font-num text-[9.5px] font-medium text-ink"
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
