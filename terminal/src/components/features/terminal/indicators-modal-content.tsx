import { Code2, Plus, Star } from 'lucide-react';
import { BuiltinIndicatorRow, ScriptIndicatorRow } from './indicators-modal-rows';
import type { SavedScript } from '@/lib/script/script.types';
import type { ScriptDiagnostic } from '@/stores/script-state';
import type { BuiltinIndicatorItem, IndicatorLibraryTab } from './indicators-modal-rows';

interface IndicatorsModalContentProps {
  tab: IndicatorLibraryTab;
  query: string;
  title: string;
  subtitle: string;
  coreBuiltins: readonly BuiltinIndicatorItem[];
  libraryScripts: readonly SavedScript[];
  myScripts: readonly SavedScript[];
  favCore: readonly BuiltinIndicatorItem[];
  favScripts: readonly SavedScript[];
  favSet: ReadonlySet<string>;
  summaries: ReadonlyMap<string, string>;
  diagnostics: Record<string, ScriptDiagnostic>;
  jumpTab?: { id: IndicatorLibraryTab; label: string };
  jumpCount: number;
  onJumpTab: (tab: IndicatorLibraryTab) => void;
  onToggleFavorite: (id: string) => void;
  onToggleScript: (id: string) => void;
  onConfigureBuiltin: (id: BuiltinIndicatorItem['id']) => void;
  onConfigureScript: (id: string) => void;
  onEditScript: (id: string) => void;
  onRenameScript: (id: string, name: string) => void;
  onDeleteScript: (id: string) => void;
  onNewScript: () => void;
}

/** Scrollable active-tab content pane for Library, My Scripts, and Favorites inside IndicatorsModal. */
export function IndicatorsModalContent({
  tab, query, title, subtitle, coreBuiltins, libraryScripts, myScripts, favCore, favScripts,
  favSet, summaries, diagnostics, jumpTab, jumpCount, onJumpTab, onToggleFavorite,
  onToggleScript, onConfigureBuiltin, onConfigureScript, onEditScript, onRenameScript, onDeleteScript, onNewScript,
}: IndicatorsModalContentProps) {
  const hasQuery = query.length > 0;

  return (
    <main className="min-w-0 flex-1 overflow-y-auto p-3.5">
      <div className="mb-3 px-1">
        <h2 className="text-[13px] font-semibold tracking-tight text-ink">{title}</h2>
        <p className="mt-0.5 text-[11px] text-ink-muted">{subtitle}</p>
      </div>

      {tab === 'library' && (
        <div className="space-y-4">
          {coreBuiltins.length > 0 && (
            <section>
              <SectionLabel label="Core Indicators" count={coreBuiltins.length} />
              <div className="space-y-0.5">
                {coreBuiltins.map((item) => (
                  <BuiltinIndicatorRow
                    key={item.id}
                    item={item}
                    favorite={favSet.has(item.favId)}
                    onToggleFavorite={() => onToggleFavorite(item.favId)}
                    onConfigure={() => onConfigureBuiltin(item.id)}
                  />
                ))}
              </div>
            </section>
          )}
          {libraryScripts.length > 0 && (
            <section>
              <SectionLabel label="Built-in Scripts" count={libraryScripts.length} />
              <div className="space-y-0.5">
                {libraryScripts.map((scr) => (
                  <ScriptIndicatorRow
                    key={scr.id}
                    script={scr}
                    hint={summaries.get(scr.id)}
                    diag={diagnostics[scr.id]}
                    favorite={favSet.has(scr.id)}
                    onToggleFavorite={() => onToggleFavorite(scr.id)}
                    onToggle={() => onToggleScript(scr.id)}
                    onConfigure={() => onConfigureScript(scr.id)}
                    onEdit={() => onEditScript(scr.id)}
                  />
                ))}
              </div>
            </section>
          )}
          {coreBuiltins.length === 0 && libraryScripts.length === 0 && (
            <EmptySearch query={query} jumpTab={jumpTab} jumpCount={jumpCount} onJump={onJumpTab} />
          )}
        </div>
      )}

      {tab === 'my-scripts' && (
        myScripts.length > 0 ? (
          <div className="space-y-0.5">
            {myScripts.map((scr) => (
              <ScriptIndicatorRow
                key={scr.id}
                script={scr}
                diag={diagnostics[scr.id]}
                favorite={favSet.has(scr.id)}
                onToggleFavorite={() => onToggleFavorite(scr.id)}
                onToggle={() => onToggleScript(scr.id)}
                onConfigure={() => onConfigureScript(scr.id)}
                onEdit={() => onEditScript(scr.id)}
                onRename={(name) => onRenameScript(scr.id, name)}
                onDelete={() => onDeleteScript(scr.id)}
              />
            ))}
          </div>
        ) : hasQuery ? (
          <EmptySearch query={query} jumpTab={jumpTab} jumpCount={jumpCount} onJump={onJumpTab} />
        ) : (
          <div className="flex flex-col items-center justify-center rounded-[6px] border border-dashed border-line bg-surface-deep/40 px-6 py-10 text-center">
            <Code2 className="h-5 w-5 text-ink-muted" />
            <p className="mt-2 text-[12px] font-medium text-ink">No custom scripts yet</p>
            <p className="mt-1 max-w-[280px] text-[11px] text-ink-muted">
              Create a Pine Script v5 indicator or import one from AI Chat to see it here.
            </p>
            <button
              type="button"
              onClick={onNewScript}
              className="mt-3 inline-flex items-center gap-1.5 rounded-[5px] border border-line-focus bg-elevated px-3 py-1.5 text-[11.5px] font-medium text-ink transition-colors hover:bg-hover cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>New Script</span>
            </button>
          </div>
        )
      )}

      {tab === 'favorites' && (
        favCore.length + favScripts.length > 0 ? (
          <div className="space-y-0.5">
            {favCore.map((item) => (
              <BuiltinIndicatorRow
                key={item.id}
                item={item}
                favorite
                onToggleFavorite={() => onToggleFavorite(item.favId)}
                onConfigure={() => onConfigureBuiltin(item.id)}
              />
            ))}
            {favScripts.map((scr) => (
              <ScriptIndicatorRow
                key={scr.id}
                script={scr}
                hint={summaries.get(scr.id)}
                diag={diagnostics[scr.id]}
                favorite
                onToggleFavorite={() => onToggleFavorite(scr.id)}
                onToggle={() => onToggleScript(scr.id)}
                onConfigure={() => onConfigureScript(scr.id)}
                onEdit={() => onEditScript(scr.id)}
                onRename={scr.builtin ? undefined : (name) => onRenameScript(scr.id, name)}
                onDelete={scr.builtin ? undefined : () => onDeleteScript(scr.id)}
              />
            ))}
          </div>
        ) : hasQuery ? (
          <EmptySearch query={query} jumpTab={jumpTab} jumpCount={jumpCount} onJump={onJumpTab} />
        ) : (
          <div className="flex flex-col items-center justify-center rounded-[6px] border border-dashed border-line bg-surface-deep/40 px-6 py-10 text-center">
            <Star className="h-5 w-5 text-amber-400/70" />
            <p className="mt-2 text-[12px] font-medium text-ink">No favorite indicators yet</p>
            <p className="mt-1 max-w-[290px] text-[11px] text-ink-muted">
              Click the star icon next to any indicator or script in Library or My Scripts to pin it here.
            </p>
            <button
              type="button"
              onClick={() => onJumpTab('library')}
              className="mt-3 rounded-[5px] border border-line bg-elevated px-3 py-1.5 text-[11.5px] font-medium text-ink-secondary transition-colors hover:bg-hover hover:text-ink cursor-pointer"
            >
              Browse Library
            </button>
          </div>
        )
      )}
    </main>
  );
}

function SectionLabel({ label, count }: { label: string; count: number }) {
  return (
    <div className="mb-1 flex items-center gap-1.5 px-2">
      <span className="text-[10px] font-semibold uppercase tracking-[0.08em] text-ink-muted">{label}</span>
      <span className="font-num text-[9.5px] text-ink-muted">{count}</span>
    </div>
  );
}

function EmptySearch({
  query, jumpTab, jumpCount, onJump,
}: {
  query: string; jumpTab?: { id: IndicatorLibraryTab; label: string }; jumpCount: number; onJump: (t: IndicatorLibraryTab) => void;
}) {
  return (
    <div className="py-10 text-center">
      <p className="text-[11.5px] text-ink-muted">No matches for &ldquo;{query}&rdquo; in this tab.</p>
      {jumpTab && (
        <button
          type="button"
          onClick={() => onJump(jumpTab.id)}
          className="mt-2.5 rounded-[5px] border border-line bg-elevated px-3 py-1.5 text-[11px] font-medium text-ink transition-colors hover:bg-hover cursor-pointer"
        >
          View {jumpCount} {jumpCount === 1 ? 'match' : 'matches'} in {jumpTab.label}
        </button>
      )}
    </div>
  );
}
