import { Activity, AlertCircle, BarChart3, Check, Code2, Settings, Trash2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { SavedScript } from '@/lib/script/script.types';
import type { ScriptDiagnostic } from '@/stores/script-state';

export interface BuiltinIndicatorItem {
  id: 'ema' | 'vwap' | 'vol';
  label: string;
  hint: string;
  badge: 'Overlay' | 'Pane';
  active: boolean;
  tone: 'accent' | 'ice';
  toggle: () => void;
}

interface IndicatorsPopoverListProps {
  query: string;
  activeCount: number;
  builtins: readonly BuiltinIndicatorItem[];
  builtinScripts: readonly SavedScript[];
  builtinSummaries: ReadonlyMap<string, string>;
  myScripts: readonly SavedScript[];
  diagnostics: Record<string, ScriptDiagnostic>;
  onHideAll: () => void;
  onConfigureBuiltin: (id: BuiltinIndicatorItem['id']) => void;
  onToggleScript: (id: string) => void;
  onConfigureScript: (id: string) => void;
  onEditScript: (id: string) => void;
  onDeleteScript: (id: string) => void;
}

/** Scrollable Built-in and My Scripts sections inside the topbar Indicators popover. */
export function IndicatorsPopoverList({
  query, activeCount, builtins, builtinScripts, builtinSummaries, myScripts, diagnostics,
  onHideAll, onConfigureBuiltin, onToggleScript, onConfigureScript, onEditScript, onDeleteScript,
}: IndicatorsPopoverListProps) {
  const builtinTotal = builtins.length + builtinScripts.length;
  const noMatches = builtinTotal === 0 && myScripts.length === 0;

  return (
    <div className="max-h-[400px] overflow-y-auto p-1.5 space-y-2.5">
      {builtinTotal > 0 && (
        <div>
          <div className="flex items-center justify-between px-2 pb-1">
            <span className="inline-flex items-center gap-1.5">
              <span className="text-[9.5px] font-semibold uppercase tracking-[0.08em] text-ink-muted">Built-in</span>
              <span className="font-num text-[9px] text-ink-muted">{builtinTotal}</span>
            </span>
            {activeCount > 0 && !query && (
              <button
                type="button"
                onClick={onHideAll}
                className="text-[9.5px] text-ink-muted transition-colors hover:text-ink cursor-pointer"
              >
                Hide all
              </button>
            )}
          </div>
          <div className="space-y-0.5">
            {builtins.map((item) => {
              const Icon = item.id === 'vol' ? BarChart3 : Activity;
              const iconTone = item.active
                ? (item.tone === 'ice' ? 'text-accent-ice' : 'text-accent-bright')
                : 'text-ink-muted';
              return (
                <div
                  key={item.id}
                  className={cn(
                    'group flex items-center gap-1 rounded-[4px] pr-1.5 transition-colors',
                    item.active ? 'bg-hover/90 text-ink' : 'text-ink-secondary hover:bg-hover/60 hover:text-ink',
                  )}
                >
                  <button type="button" onClick={item.toggle} className="flex min-w-0 flex-1 items-center justify-between gap-2 px-2 py-1.5 text-left cursor-pointer">
                    <span className="flex min-w-0 items-center gap-2">
                      <Icon className={cn('h-3.5 w-3.5 shrink-0', iconTone)} />
                      <span className="min-w-0">
                        <span className="block truncate text-[11.5px] font-medium text-ink">{item.label}</span>
                        <span className="block truncate text-[9.5px] text-ink-muted">{item.hint}</span>
                      </span>
                    </span>
                    <span className="flex shrink-0 items-center gap-1.5">
                      <BadgeTag label={item.badge} />
                      <ToggleBox active={item.active} tone={item.tone} />
                    </span>
                  </button>
                  <RowIconBtn title={`${item.label} settings`} onClick={() => onConfigureBuiltin(item.id)}>
                    <Settings className="h-3 w-3" />
                  </RowIconBtn>
                </div>
              );
            })}

            {builtinScripts.map((scr) => (
              <ScriptIndicatorRow
                key={scr.id}
                script={scr}
                hint={builtinSummaries.get(scr.id)}
                diag={diagnostics[scr.id]}
                onToggle={() => onToggleScript(scr.id)}
                onConfigure={() => onConfigureScript(scr.id)}
                onEdit={() => onEditScript(scr.id)}
              />
            ))}
          </div>
        </div>
      )}

      {myScripts.length > 0 && (
        <div>
          <div className="flex items-center justify-between px-2 pb-1">
            <span className="text-[9.5px] font-semibold uppercase tracking-[0.08em] text-ink-muted">My Scripts</span>
            <span className="font-num text-[9px] text-ink-muted">{myScripts.length}</span>
          </div>
          <div className="space-y-0.5">
            {myScripts.map((scr) => (
              <ScriptIndicatorRow
                key={scr.id}
                script={scr}
                diag={diagnostics[scr.id]}
                onToggle={() => onToggleScript(scr.id)}
                onConfigure={() => onConfigureScript(scr.id)}
                onEdit={() => onEditScript(scr.id)}
                onDelete={() => onDeleteScript(scr.id)}
              />
            ))}
          </div>
        </div>
      )}

      {noMatches && (
        <div className="px-3 py-5 text-center text-[11px] text-ink-muted">
          No indicators matching &ldquo;{query}&rdquo;
        </div>
      )}
    </div>
  );
}

function ScriptIndicatorRow({
  script, hint, diag, onToggle, onConfigure, onEdit, onDelete,
}: {
  script: SavedScript; hint?: string; diag?: ScriptDiagnostic;
  onToggle: () => void; onConfigure: () => void; onEdit: () => void; onDelete?: () => void;
}) {
  const hasErr = Boolean(diag && !diag.ok);
  return (
    <div
      className={cn(
        'group flex items-center gap-1 rounded-[4px] pr-1.5 transition-colors',
        script.enabled ? 'bg-hover/90 text-ink' : 'text-ink-secondary hover:bg-hover/60 hover:text-ink',
      )}
    >
      <button type="button" onClick={onToggle} className="flex min-w-0 flex-1 items-center justify-between gap-2 px-2 py-1.5 text-left cursor-pointer">
        <span className="min-w-0">
          <span className="flex items-center gap-1.5">
            {hasErr && <AlertCircle className="h-3 w-3 shrink-0 text-bear-bright" />}
            <span className="truncate text-[11.5px] font-medium text-ink">{script.name}</span>
          </span>
          {hint && <span className="block truncate text-[9.5px] text-ink-muted">{hint}</span>}
        </span>
        <span className="flex shrink-0 items-center gap-1.5">
          {diag?.isStrategy && (
            <span className="rounded-[2px] border border-amber-500/40 bg-amber-500/12 px-1 font-num text-[8px] font-semibold uppercase text-amber-300">SIM</span>
          )}
          <BadgeTag label={script.overlay ? 'Overlay' : 'Pane'} />
          <ToggleBox active={script.enabled} tone="accent" />
        </span>
      </button>
      <RowIconBtn title="Indicator settings" onClick={onConfigure}>
        <Settings className="h-3 w-3" />
      </RowIconBtn>
      <RowIconBtn title={script.builtin ? 'View source in Script tab' : 'Edit in Script tab'} onClick={onEdit}>
        <Code2 className="h-3 w-3" />
      </RowIconBtn>
      {onDelete && (
        <RowIconBtn title="Delete script" danger onClick={onDelete}>
          <Trash2 className="h-3 w-3" />
        </RowIconBtn>
      )}
    </div>
  );
}

function RowIconBtn({ title, danger, onClick, children }: { title: string; danger?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button" title={title} onClick={onClick}
      className={cn(
        'flex h-5 w-5 shrink-0 items-center justify-center rounded-[3px] text-ink-muted opacity-0 transition-opacity group-hover:opacity-100 cursor-pointer',
        danger ? 'hover:bg-bear/15 hover:text-bear-bright' : 'hover:bg-white/10 hover:text-ink',
      )}
    >
      {children}
    </button>
  );
}

function BadgeTag({ label }: { label: string }) {
  return <span className="rounded-[2px] border border-line px-1 font-num text-[8.5px] uppercase text-ink-muted">{label}</span>;
}

function ToggleBox({ active, tone }: { active: boolean; tone: 'accent' | 'ice' }) {
  return (
    <span
      className={cn(
        'flex h-3.5 w-3.5 items-center justify-center rounded-[3px] border transition-colors',
        active
          ? tone === 'ice' ? 'border-accent-ice/60 bg-accent-ice/20 text-accent-ice' : 'border-accent/60 bg-accent/20 text-accent-bright'
          : 'border-line bg-transparent',
      )}
    >
      {active && <Check className="h-2.5 w-2.5 stroke-[2.75]" />}
    </span>
  );
}
