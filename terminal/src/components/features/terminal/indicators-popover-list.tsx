import { Activity, AlertCircle, BarChart3, Check, ChevronDown, ChevronRight, Code2, Plus, Trash2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { ScriptTemplate } from '@/lib/script/script-templates';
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
  scripts: readonly SavedScript[];
  diagnostics: Record<string, ScriptDiagnostic>;
  templates: readonly ScriptTemplate[];
  showTemplates: boolean;
  onToggleTemplates: () => void;
  onHideAll: () => void;
  onToggleScript: (id: string) => void;
  onEditScript: (id: string) => void;
  onDeleteScript: (id: string) => void;
  onAddTemplate: (templateId: string) => void;
}

/** Scrollable indicator sections (Built-in, My Scripts, starter Templates) inside the header popover. */
export function IndicatorsPopoverList({
  query, activeCount, builtins, scripts, diagnostics, templates,
  showTemplates, onToggleTemplates, onHideAll, onToggleScript, onEditScript, onDeleteScript, onAddTemplate,
}: IndicatorsPopoverListProps) {
  const noMatches = builtins.length === 0 && scripts.length === 0 && templates.length === 0;

  return (
    <div className="max-h-[360px] overflow-y-auto p-1.5 space-y-2">
      {builtins.length > 0 && (
        <div>
          <div className="flex items-center justify-between px-2 pb-1">
            <span className="text-[9.5px] font-semibold uppercase tracking-[0.08em] text-ink-muted">Built-in</span>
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
                <button
                  key={item.id}
                  type="button"
                  onClick={item.toggle}
                  className={cn(
                    'flex w-full items-center justify-between gap-2 rounded-[4px] px-2 py-1.5 text-left transition-colors cursor-pointer',
                    item.active ? 'bg-hover/90 text-ink' : 'text-ink-secondary hover:bg-hover/60 hover:text-ink',
                  )}
                >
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
              );
            })}
          </div>
        </div>
      )}

      {scripts.length > 0 && (
        <div>
          <div className="flex items-center justify-between px-2 pb-1">
            <span className="text-[9.5px] font-semibold uppercase tracking-[0.08em] text-ink-muted">My Scripts</span>
            <span className="font-num text-[9px] text-ink-muted">{scripts.length}</span>
          </div>
          <div className="space-y-0.5">
            {scripts.map((scr) => {
              const diag = diagnostics[scr.id];
              const hasErr = Boolean(diag && !diag.ok);
              return (
                <div
                  key={scr.id}
                  className={cn(
                    'group flex items-center gap-1 rounded-[4px] pr-1.5 transition-colors',
                    scr.enabled ? 'bg-hover/90 text-ink' : 'text-ink-secondary hover:bg-hover/60 hover:text-ink',
                  )}
                >
                  <button
                    type="button"
                    onClick={() => onToggleScript(scr.id)}
                    className="flex min-w-0 flex-1 items-center justify-between gap-2 px-2 py-1.5 text-left cursor-pointer"
                  >
                    <span className="flex min-w-0 items-center gap-1.5">
                      {hasErr && <AlertCircle className="h-3 w-3 shrink-0 text-bear-bright" />}
                      <span className="truncate text-[11.5px] font-medium text-ink">{scr.name}</span>
                    </span>
                    <span className="flex shrink-0 items-center gap-1.5">
                      {diag?.isStrategy && (
                        <span className="rounded-[2px] border border-amber-500/40 bg-amber-500/12 px-1 font-num text-[8px] font-semibold uppercase text-amber-300">SIM</span>
                      )}
                      <BadgeTag label={scr.overlay ? 'Overlay' : 'Pane'} />
                      <ToggleBox active={scr.enabled} tone="accent" />
                    </span>
                  </button>
                  <button
                    type="button"
                    title="Edit in Script tab"
                    onClick={() => onEditScript(scr.id)}
                    className="flex h-5 w-5 shrink-0 items-center justify-center rounded-[3px] text-ink-muted opacity-0 transition-opacity hover:bg-white/10 hover:text-ink group-hover:opacity-100 cursor-pointer"
                  >
                    <Code2 className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    title="Delete script"
                    onClick={() => onDeleteScript(scr.id)}
                    className="flex h-5 w-5 shrink-0 items-center justify-center rounded-[3px] text-ink-muted opacity-0 transition-opacity hover:bg-bear/15 hover:text-bear-bright group-hover:opacity-100 cursor-pointer"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {templates.length > 0 && (
        <div>
          <button
            type="button"
            onClick={onToggleTemplates}
            className="flex w-full items-center justify-between px-2 pb-1 text-[9.5px] font-semibold uppercase tracking-[0.08em] text-ink-muted hover:text-ink-secondary cursor-pointer"
          >
            <span className="inline-flex items-center gap-1">
              {showTemplates ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
              <span>Templates</span>
            </span>
            <span className="font-num text-[9px]">{templates.length}</span>
          </button>
          {showTemplates && (
            <div className="space-y-0.5">
              {templates.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => onAddTemplate(tpl.id)}
                  className="flex w-full items-center justify-between gap-2 rounded-[4px] px-2 py-1.5 text-left text-ink-secondary transition-colors hover:bg-hover/60 hover:text-ink cursor-pointer"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-[11px] font-medium text-ink">{tpl.name}</span>
                    <span className="block truncate text-[9.5px] text-ink-muted">{tpl.summary}</span>
                  </span>
                  <span className="flex shrink-0 items-center gap-1.5">
                    <BadgeTag label={tpl.overlay ? 'Overlay' : 'Pane'} />
                    <Plus className="h-3 w-3 text-ink-muted" />
                  </span>
                </button>
              ))}
            </div>
          )}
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

function BadgeTag({ label }: { label: string }) {
  return (
    <span className="rounded-[2px] border border-line px-1 font-num text-[8.5px] uppercase text-ink-muted">
      {label}
    </span>
  );
}

function ToggleBox({ active, tone }: { active: boolean; tone: 'accent' | 'ice' }) {
  return (
    <span
      className={cn(
        'flex h-3.5 w-3.5 items-center justify-center rounded-[3px] border transition-colors',
        active
          ? tone === 'ice'
            ? 'border-accent-ice/60 bg-accent-ice/20 text-accent-ice'
            : 'border-accent/60 bg-accent/20 text-accent-bright'
          : 'border-line bg-transparent',
      )}
    >
      {active && <Check className="h-2.5 w-2.5 stroke-[2.75]" />}
    </span>
  );
}
