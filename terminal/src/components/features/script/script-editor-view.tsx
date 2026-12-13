import { useEffect, useState } from 'react';
import {
  AlertCircle, BarChart3, CheckCircle2, HelpCircle, Play, SlidersHorizontal, Square,
} from 'lucide-react';
import { getSymbolSpec } from '@/constants/symbols';
import { getMarketDataset } from '@/hooks/use-market-stream';
import { evaluateScript } from '@/lib/script/script-runtime';
import { cn } from '@/lib/utils';
import { useBacktestStore } from '@/stores/backtest-state';
import { useScriptStore } from '@/stores/script-state';
import { useWorkspaceStore } from '@/stores/workspace-state';
import { ScriptCodeEditor } from './script-code-editor';
import { ScriptInputsBar, ScriptSyntaxRefBar } from './script-inputs-bar';
import { ScriptOverflowMenu, ScriptSwitcherMenu } from './script-toolbar-menus';

export function ScriptEditorView() {
  const symbol = useWorkspaceStore((s) => s.symbol);
  const timeframe = useWorkspaceStore((s) => s.timeframe);

  const scripts = useScriptStore((s) => s.scripts);
  const activeId = useScriptStore((s) => s.activeId);
  const draftCode = useScriptStore((s) => s.draftCode);
  const diagnostics = useScriptStore((s) => s.diagnostics);
  const openInputsSeq = useScriptStore((s) => s.openInputsSeq);
  const selectScript = useScriptStore((s) => s.selectScript);
  const updateDraft = useScriptStore((s) => s.updateDraft);
  const saveScript = useScriptStore((s) => s.saveScript);
  const toggleScriptEnabled = useScriptStore((s) => s.toggleScriptEnabled);
  const createBlankScript = useScriptStore((s) => s.createBlankScript);
  const importScript = useScriptStore((s) => s.importScript);
  const duplicateScript = useScriptStore((s) => s.duplicateScript);
  const renameScript = useScriptStore((s) => s.renameScript);
  const deleteScript = useScriptStore((s) => s.deleteScript);
  const setInputOverride = useScriptStore((s) => s.setInputOverride);
  const resetInputOverrides = useScriptStore((s) => s.resetInputOverrides);
  const setDiagnostic = useScriptStore((s) => s.setDiagnostic);

  const active = scripts.find((s) => s.id === activeId) ?? scripts[0];
  const [inputsOpen, setInputsOpen] = useState(false);
  const [refOpen, setRefOpen] = useState(false);
  const [nameDraft, setNameDraft] = useState(active?.name ?? 'Script');

  useEffect(() => {
    setNameDraft(active?.name ?? 'Script');
  }, [active?.id, active?.name]);

  const evalAndRecord = (scriptId: string, code: string, overrides: Record<string, number | boolean | string>, sampleOnly: boolean) => {
    const spec = getSymbolSpec(symbol);
    const mintick = Number((1 / Math.pow(10, spec.precision)).toFixed(spec.precision));
    const bars = getMarketDataset(symbol, timeframe).bars;
    const targetBars = sampleOnly
      ? (bars.length > 0 ? bars.slice(0, Math.min(bars.length, 60)) : [{ time: 1, open: 0, high: 0, low: 0, close: 0, volume: 0 }])
      : bars;
    const res = evaluateScript(code, targetBars, { symbol, timeframe, mintick, inputOverrides: overrides });
    setDiagnostic(scriptId, {
      ok: res.ok, title: res.title, shortTitle: res.shortTitle, overlay: res.overlay,
      isStrategy: res.isStrategy, signalCount: res.signalCount, durationMs: res.durationMs,
      plotCount: res.plots.length, inputs: res.inputs, error: res.error,
    });
    return res;
  };

  useEffect(() => {
    if (openInputsSeq === 0 || !active) return;
    if (!diagnostics[active.id]?.inputs.length) evalAndRecord(active.id, active.code, active.inputOverrides, true);
    setInputsOpen(true);
    setRefOpen(false);
    useScriptStore.getState().clearOpenInputs();
  }, [openInputsSeq, active, diagnostics, symbol, timeframe, setDiagnostic]);

  if (!active) return null;
  const isDirty = draftCode !== active.code;
  const diag = diagnostics[active.id];
  const hasOverrides = Object.keys(active.inputOverrides).length > 0;

  const handleRun = () => {
    const res = evalAndRecord(active.id, draftCode, active.inputOverrides, false);
    if (!active.builtin && res.ok && /^Script \d+$/.test(active.name) && res.title && res.title !== 'Untitled Script') {
      renameScript(active.id, res.title);
    }
    saveScript(res.ok ? true : active.enabled, res.ok ? res.title : undefined);
  };

  return (
    <div className="flex h-full min-h-0 w-full flex-col overflow-hidden bg-[#080808]">
        {/* Compact toolbar */}
        <div className="flex h-[28px] shrink-0 items-center justify-between gap-2 border-b border-line bg-[#0e0e0e] px-2">
          <div className="flex min-w-0 items-center gap-1">
            <input
              type="text"
              value={nameDraft}
              readOnly={Boolean(active.builtin)}
              aria-label="Script name"
              onChange={(e) => setNameDraft(e.target.value)}
              onBlur={() => { if (!active.builtin && nameDraft.trim() && nameDraft !== active.name) renameScript(active.id, nameDraft); }}
              onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
              className="h-[20px] w-[168px] truncate rounded-[3px] border border-transparent bg-transparent px-1 text-[11px] font-medium text-ink outline-none hover:border-line focus:border-line-focus focus:bg-[#161616]"
            />
            <ScriptSwitcherMenu
              scripts={scripts}
              activeId={active.id}
              diagnostics={diagnostics}
              onSelect={selectScript}
              onCreateBlank={createBlankScript}
            />
            {isDirty && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400" title="Unsaved changes" />}
            {active.builtin && (
              <span className="hidden sm:inline rounded-[2px] border border-line px-1 font-num text-[8.5px] uppercase text-ink-secondary">
                Built-in
              </span>
            )}
            <span className="hidden sm:inline rounded-[2px] border border-line px-1 font-num text-[8.5px] uppercase text-ink-muted">
              {active.overlay ? 'Overlay' : 'Pane'}
            </span>
            {diag?.isStrategy && (
              <span
                title="Read-only signal preview — strategy.* markers are simulated locally and never place live MT5 orders"
                className="hidden sm:inline rounded-[2px] border border-amber-500/45 bg-amber-500/12 px-1 font-num text-[8.5px] font-semibold uppercase text-amber-300"
              >
                SIM · Read-Only
              </span>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {diag && (
              <span
                title={diag.error ? `Line ${diag.error.line}:${diag.error.col} — ${diag.error.message}` : `Compiled in ${diag.durationMs.toFixed(1)} ms`}
                className={cn(
                  'hidden md:inline-flex max-w-[260px] items-center gap-1 truncate font-num text-[9.5px]',
                  diag.ok ? 'text-bull-bright' : 'text-bear-bright',
                )}
              >
                {diag.ok ? <CheckCircle2 className="h-3 w-3 shrink-0" /> : <AlertCircle className="h-3 w-3 shrink-0" />}
                <span className="truncate">
                  {diag.ok
                    ? `${diag.isStrategy ? `${diag.signalCount ?? 0} signal${diag.signalCount === 1 ? '' : 's'}${diag.plotCount > 0 ? ` · ${diag.plotCount}p` : ''}` : `${diag.plotCount} plot${diag.plotCount === 1 ? '' : 's'}`} · ${diag.durationMs.toFixed(1)}ms`
                    : `L${diag.error?.line ?? 1}: ${diag.error?.message}`}
                </span>
              </span>
            )}

            <button
              type="button"
              onClick={() => {
                if (!inputsOpen && !diag) evalAndRecord(active.id, draftCode, active.inputOverrides, true);
                setInputsOpen((v) => !v);
                setRefOpen(false);
              }}
              title="Toggle script inputs"
              className={cn(
                'inline-flex h-[21px] items-center gap-1 rounded-[3px] border px-1.5 text-[9.5px] font-medium cursor-pointer',
                inputsOpen || hasOverrides ? 'border-line-focus bg-white/10 text-ink' : 'border-line text-ink-secondary hover:text-ink',
              )}
            >
              <SlidersHorizontal className="h-2.5 w-2.5" />
              <span className="hidden lg:inline">Inputs</span>
            </button>

            <button
              type="button"
              onClick={() => { setRefOpen((v) => !v); setInputsOpen(false); }}
              title="Syntax reference"
              className={cn(
                'flex h-[21px] w-[21px] items-center justify-center rounded-[3px] border cursor-pointer',
                refOpen ? 'border-line-focus bg-white/10 text-ink' : 'border-line text-ink-secondary hover:text-ink',
              )}
            >
              <HelpCircle className="h-3 w-3" />
            </button>

            <ScriptOverflowMenu
              active={active}
              onImport={importScript}
              onDuplicate={duplicateScript}
              onDelete={deleteScript}
            />

            {active.enabled && (
              <button
                type="button"
                onClick={() => toggleScriptEnabled(active.id)}
                title="Remove script from chart"
                className="inline-flex h-[21px] items-center gap-1 rounded-[3px] border border-line px-1.5 text-[9.5px] font-medium text-ink-secondary hover:border-bear/60 hover:text-bear-bright cursor-pointer"
              >
                <Square className="h-2.5 w-2.5 fill-current" />
                <span className="hidden sm:inline">Hide</span>
              </button>
            )}

            {diag?.isStrategy && (
              <button
                type="button"
                onClick={() => {
                  if (isDirty) handleRun();
                  const curActive = useScriptStore.getState().activeId;
                  useBacktestStore.getState().setSelectedScriptId(curActive);
                  useWorkspaceStore.getState().setBlotterTab('backtest');
                  if (useWorkspaceStore.getState().blotterHeight < 240) useWorkspaceStore.getState().setBlotterHeight(276);
                }}
                title="Open full Strategy Tester report (KPIs, equity curve, trade list)"
                className="inline-flex h-[21px] items-center gap-1 rounded-[3px] border border-amber-500/50 bg-amber-500/12 px-1.5 text-[9.5px] font-medium text-amber-300 hover:bg-amber-500/20 cursor-pointer"
              >
                <BarChart3 className="h-2.5 w-2.5" />
                <span className="hidden sm:inline">Backtest</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleRun}
              title="Save and apply to chart (Ctrl+Enter)"
              className="inline-flex h-[21px] items-center gap-1 rounded-[3px] bg-white px-2 text-[9.5px] font-semibold text-black transition-colors hover:bg-neutral-200 cursor-pointer"
            >
              <Play className="h-2.5 w-2.5 fill-current" />
              <span>{active.enabled ? 'Update' : 'Add to Chart'}</span>
            </button>
          </div>
        </div>

        {inputsOpen && (
          <ScriptInputsBar
            inputs={diag?.inputs ?? []}
            hasOverrides={hasOverrides}
            onChange={(inputId, val) => setInputOverride(active.id, inputId, val)}
            onReset={() => resetInputOverrides(active.id)}
          />
        )}

        {refOpen && <ScriptSyntaxRefBar />}

        <ScriptCodeEditor
          value={draftCode}
          errorLine={diag && !diag.ok ? (diag.error?.line ?? 1) : null}
          onChange={updateDraft}
          onRunShortcut={handleRun}
        />

        {diag && !diag.ok && diag.error && (
          <div className="flex shrink-0 items-center gap-1.5 border-t border-bear/40 bg-bear/12 px-2.5 py-1 font-num text-[10px] text-bear-bright">
            <AlertCircle className="h-3 w-3 shrink-0" />
            <span className="truncate">
              Line {diag.error.line}, Col {diag.error.col}: {diag.error.message}
            </span>
          </div>
        )}
    </div>
  );
}
