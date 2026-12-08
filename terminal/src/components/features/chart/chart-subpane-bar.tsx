import { Code2, Eye, EyeOff, Maximize2, Minimize2, Settings, Trash2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { ScriptInputDef } from '@/lib/script/script.types';

export interface SubpaneRect {
  top: number;
  height: number;
  rightInset: number;
}

export function fmtSubpaneValue(v: number): string {
  const abs = Math.abs(v);
  if (abs >= 1e9) return `${(v / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${(v / 1e6).toFixed(2)}M`;
  if (abs >= 1e4) return `${(v / 1e3).toFixed(1)}K`;
  return v.toFixed(2);
}

export function summarizeSubpaneInputs(inputs: readonly ScriptInputDef[] | undefined): string {
  if (!inputs || inputs.length === 0) return '';
  return inputs.filter((i) => i.kind !== 'color' && i.kind !== 'bool').slice(0, 3).map((i) => String(i.value)).join(' ');
}

interface SubpaneHeaderBarProps {
  rect: SubpaneRect;
  title: string;
  inputsText: string;
  badge?: string;
  hidden: boolean;
  isExpanded: boolean;
  valueNode: React.ReactNode;
  onToggleHide: () => void;
  onOpenSettings: () => void;
  onOpenCode?: () => void;
  onToggleExpand: () => void;
  onRemove: () => void;
}

/** Interactive top-left legend pill and top-right pane controls anchored to a lower indicator sub-pane. */
export function SubpaneHeaderBar({
  rect, title, inputsText, badge, hidden, isExpanded, valueNode,
  onToggleHide, onOpenSettings, onOpenCode, onToggleExpand, onRemove,
}: SubpaneHeaderBarProps) {
  return (
    <div
      style={{ top: rect.top + 3, left: 8, right: rect.rightInset + 8 }}
      className="pointer-events-none absolute z-20 flex items-center justify-between gap-2 font-num text-[10.5px]"
    >
      {/* Top-left TradingView-style sub-pane legend pill */}
      <div
        className={cn(
          'group pointer-events-auto inline-flex max-w-[72%] items-center gap-1.5 rounded-[4px] border border-transparent px-1.5 py-0.5 transition-colors hover:border-line hover:bg-[#0e0e0e]/95',
          hidden && 'opacity-55',
        )}
      >
        <span className="truncate font-sans text-[11px] font-medium text-ink">{title}</span>
        {inputsText && <span className="truncate text-[10px] text-ink-muted">{inputsText}</span>}
        {badge && <span className="rounded-[2px] border border-amber-500/40 bg-amber-500/10 px-1 text-[8px] font-semibold text-amber-300">{badge}</span>}
        {valueNode && <span className="ml-0.5 shrink-0">{valueNode}</span>}
        <span className="ml-0.5 hidden shrink-0 items-center gap-0.5 group-hover:inline-flex">
          <PaneIconBtn title={hidden ? 'Show indicator' : 'Hide indicator'} onClick={onToggleHide}>
            {hidden ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
          </PaneIconBtn>
          <PaneIconBtn title="Settings" onClick={onOpenSettings}>
            <Settings className="h-3 w-3" />
          </PaneIconBtn>
          {onOpenCode && (
            <PaneIconBtn title="Source code" onClick={onOpenCode}>
              <Code2 className="h-3 w-3" />
            </PaneIconBtn>
          )}
          <PaneIconBtn title={`Remove ${title}`} danger onClick={onRemove}>
            <Trash2 className="h-3 w-3" />
          </PaneIconBtn>
        </span>
      </div>

      {/* Top-right TradingView-style pane action buttons */}
      <div className="pointer-events-auto flex items-center gap-1 opacity-75 transition-opacity hover:opacity-100">
        <PaneChipBtn title={`${title} settings`} onClick={onOpenSettings}>
          <Settings className="h-3 w-3" />
        </PaneChipBtn>
        <PaneChipBtn title={isExpanded ? 'Restore pane size' : 'Expand pane'} onClick={onToggleExpand}>
          {isExpanded ? <Minimize2 className="h-3 w-3" /> : <Maximize2 className="h-3 w-3" />}
        </PaneChipBtn>
        <PaneChipBtn title={`Remove ${title}`} danger onClick={onRemove}>
          <Trash2 className="h-3 w-3" />
        </PaneChipBtn>
      </div>
    </div>
  );
}

function PaneIconBtn({ title, danger, onClick, children }: { title: string; danger?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button" title={title} onClick={onClick}
      className={cn(
        'flex h-[18px] w-[18px] items-center justify-center rounded-[3px] text-ink-muted transition-colors cursor-pointer',
        danger ? 'hover:bg-bear/20 hover:text-bear-bright' : 'hover:bg-white/10 hover:text-ink',
      )}
    >
      {children}
    </button>
  );
}

function PaneChipBtn({ title, danger, onClick, children }: { title: string; danger?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button" title={title} onClick={onClick}
      className={cn(
        'flex h-[22px] w-[22px] items-center justify-center rounded-[4px] border border-line bg-[#111111]/90 text-ink-secondary transition-colors cursor-pointer',
        danger ? 'hover:border-bear/60 hover:bg-bear/15 hover:text-bear-bright' : 'hover:border-line-focus hover:bg-hover hover:text-ink',
      )}
    >
      {children}
    </button>
  );
}
