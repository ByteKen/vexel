import { useEffect, useRef, useState } from 'react';
import { Activity, AlertCircle, BarChart3, Check, Clock, Code2, Pencil, Settings, Star, Trash2, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { SavedScript } from '@/lib/script/script.types';
import type { ScriptDiagnostic } from '@/stores/script-state';

export type IndicatorLibraryTab = 'my-scripts' | 'favorites' | 'library';

export interface BuiltinIndicatorItem {
  id: 'ema' | 'vwap' | 'vol' | 'sessions';
  favId: string;
  label: string;
  hint: string;
  badge: 'Overlay' | 'Pane';
  active: boolean;
  tone: 'accent' | 'ice';
  toggle: () => void;
}

interface BuiltinRowProps {
  item: BuiltinIndicatorItem;
  favorite: boolean;
  onToggleFavorite: () => void;
  onConfigure: () => void;
}

/** Single row for a core built-in chart indicator (EMA, VWAP, Volume). */
export function BuiltinIndicatorRow({ item, favorite, onToggleFavorite, onConfigure }: BuiltinRowProps) {
  const Icon = item.id === 'vol' ? BarChart3 : item.id === 'sessions' ? Clock : Activity;
  const iconTone = item.active
    ? (item.tone === 'ice' ? 'text-accent-ice' : 'text-accent-bright')
    : 'text-ink-muted';

  return (
    <div
      className={cn(
        'group flex items-center gap-1 rounded-[5px] border px-1.5 py-1 transition-colors',
        item.active
          ? 'border-white/12 bg-white/[0.06] text-ink'
          : 'border-transparent text-ink-secondary hover:bg-hover/70 hover:text-ink',
      )}
    >
      <StarButton active={favorite} label={item.label} onClick={onToggleFavorite} />
      <button
        type="button"
        onClick={item.toggle}
        className="flex min-w-0 flex-1 items-center justify-between gap-3 rounded-[4px] px-1.5 py-1 text-left focus:outline-none focus-visible:ring-1 focus-visible:ring-white/30 cursor-pointer"
      >
        <span className="flex min-w-0 items-center gap-2.5">
          <Icon className={cn('h-3.5 w-3.5 shrink-0', iconTone)} />
          <span className="min-w-0">
            <span className="block truncate text-[12px] font-medium text-ink">{item.label}</span>
            <span className="block truncate text-[10.5px] text-ink-muted">{item.hint}</span>
          </span>
        </span>
        <span className="flex shrink-0 items-center gap-2">
          <BadgeTag label={item.badge} />
          <ToggleBox active={item.active} tone={item.tone} />
        </span>
      </button>
      <RowIconBtn title={`${item.label} settings`} onClick={onConfigure}>
        <Settings className="h-3.5 w-3.5" />
      </RowIconBtn>
    </div>
  );
}

interface ScriptRowProps {
  script: SavedScript;
  hint?: string;
  diag?: ScriptDiagnostic;
  favorite: boolean;
  onToggleFavorite: () => void;
  onToggle: () => void;
  onConfigure: () => void;
  onEdit: () => void;
  onRename?: (nextName: string) => void;
  onDelete?: () => void;
}

/** Single row for a built-in library script or user custom Pine script. */
export function ScriptIndicatorRow({
  script, hint, diag, favorite, onToggleFavorite, onToggle, onConfigure, onEdit, onRename, onDelete,
}: ScriptRowProps) {
  const [renaming, setRenaming] = useState(false);
  const [draft, setDraft] = useState(script.name);
  const renameRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!renaming) return;
    setDraft(script.name);
    requestAnimationFrame(() => { renameRef.current?.focus(); renameRef.current?.select(); });
  }, [renaming, script.name]);

  const commitRename = () => {
    const clean = draft.trim();
    if (clean && clean !== script.name) onRename?.(clean);
    setRenaming(false);
  };
  const cancelRename = () => { setDraft(script.name); setRenaming(false); };

  const hasErr = Boolean(diag && !diag.ok);
  const isStrategy = Boolean(diag?.isStrategy || /\bstrategy\s*\(/.test(script.code));

  return (
    <div
      className={cn(
        'group flex items-center gap-1 rounded-[5px] border px-1.5 py-1 transition-colors',
        renaming
          ? 'border-line-focus bg-elevated text-ink'
          : script.enabled
            ? 'border-white/12 bg-white/[0.06] text-ink'
            : 'border-transparent text-ink-secondary hover:bg-hover/70 hover:text-ink',
      )}
    >
      <StarButton active={favorite} label={script.name} onClick={onToggleFavorite} />
      {renaming ? (
        <div className="flex min-w-0 flex-1 items-center gap-1.5 px-1 py-0.5">
          <input
            ref={renameRef}
            type="text"
            value={draft}
            aria-label="Rename script"
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commitRename}
            onKeyDown={(e) => {
              if (e.key === 'Enter') { e.preventDefault(); commitRename(); }
              else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cancelRename(); }
            }}
            className="h-[24px] min-w-0 flex-1 rounded-[4px] border border-line-focus bg-surface-deep px-2 text-[12px] font-medium text-ink outline-none"
          />
          <button
            type="button"
            title="Save name"
            aria-label="Save name"
            onMouseDown={(e) => e.preventDefault()}
            onClick={commitRename}
            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[4px] bg-white/12 text-ink hover:bg-white/20 cursor-pointer"
          >
            <Check className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="Cancel rename"
            aria-label="Cancel rename"
            onMouseDown={(e) => e.preventDefault()}
            onClick={cancelRename}
            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[4px] text-ink-muted hover:bg-white/10 hover:text-ink cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : (
        <>
          <button
            type="button"
            onClick={onToggle}
            className="flex min-w-0 flex-1 items-center justify-between gap-3 rounded-[4px] px-1.5 py-1 text-left focus:outline-none focus-visible:ring-1 focus-visible:ring-white/30 cursor-pointer"
          >
            <span className="min-w-0">
              <span className="flex items-center gap-1.5">
                {hasErr && <AlertCircle className="h-3.5 w-3.5 shrink-0 text-bear-bright" />}
                <span className="truncate text-[12px] font-medium text-ink">{script.name}</span>
              </span>
              {hint && <span className="block truncate text-[10.5px] text-ink-muted">{hint}</span>}
            </span>
            <span className="flex shrink-0 items-center gap-1.5">
              {isStrategy && (
                <span className="rounded-[3px] border border-amber-500/40 bg-amber-500/12 px-1.5 py-0.5 font-num text-[8.5px] font-semibold uppercase text-amber-300">
                  Strategy
                </span>
              )}
              <BadgeTag label={script.overlay ? 'Overlay' : 'Pane'} />
              <ToggleBox active={script.enabled} tone="accent" />
            </span>
          </button>
          <div className="flex shrink-0 items-center gap-0.5">
            {onRename && (
              <RowIconBtn title="Rename script" onClick={() => setRenaming(true)}>
                <Pencil className="h-3.5 w-3.5" />
              </RowIconBtn>
            )}
            <RowIconBtn title="Indicator settings" onClick={onConfigure}>
              <Settings className="h-3.5 w-3.5" />
            </RowIconBtn>
            <RowIconBtn title={script.builtin ? 'View source in Script Editor' : 'Edit in Script Editor'} onClick={onEdit}>
              <Code2 className="h-3.5 w-3.5" />
            </RowIconBtn>
            {onDelete && (
              <RowIconBtn title="Delete script" danger onClick={onDelete}>
                <Trash2 className="h-3.5 w-3.5" />
              </RowIconBtn>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function StarButton({ active, label, onClick }: { active: boolean; label: string; onClick: () => void }) {
  return (
    <button
      type="button" aria-pressed={active} onClick={onClick}
      aria-label={active ? `Remove ${label} from favorites` : `Add ${label} to favorites`}
      title={active ? 'Remove from Favorites' : 'Add to Favorites'}
      className={cn(
        'flex h-6 w-6 shrink-0 items-center justify-center rounded-[4px] transition-all cursor-pointer',
        active ? 'text-amber-400 hover:bg-amber-400/12' : 'text-ink-muted/50 opacity-50 group-hover:opacity-100 hover:bg-white/8 hover:text-amber-300',
      )}
    >
      <Star className={cn('h-3.5 w-3.5', active && 'fill-amber-400')} />
    </button>
  );
}

function RowIconBtn({ title, danger, onClick, children }: { title: string; danger?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button" title={title} aria-label={title} onClick={onClick}
      className={cn(
        'flex h-6 w-6 shrink-0 items-center justify-center rounded-[4px] text-ink-muted opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100 cursor-pointer',
        danger ? 'hover:bg-bear/15 hover:text-bear-bright' : 'hover:bg-white/10 hover:text-ink',
      )}
    >
      {children}
    </button>
  );
}

function BadgeTag({ label }: { label: string }) {
  return <span className="rounded-[3px] border border-line bg-surface-deep/70 px-1.5 py-0.5 font-num text-[9px] uppercase tracking-[0.04em] text-ink-muted">{label}</span>;
}

function ToggleBox({ active, tone }: { active: boolean; tone: 'accent' | 'ice' }) {
  return (
    <span className={cn('flex h-4 w-4 items-center justify-center rounded-[3px] border transition-colors', active ? (tone === 'ice' ? 'border-accent-ice/60 bg-accent-ice/20 text-accent-ice' : 'border-accent/60 bg-accent/20 text-accent-bright') : 'border-line bg-transparent')}>
      {active && <Check className="h-2.5 w-2.5 stroke-[2.75]" />}
    </span>
  );
}
