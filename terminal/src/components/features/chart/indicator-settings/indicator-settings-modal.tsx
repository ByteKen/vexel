import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { RotateCcw, X } from 'lucide-react';
import { getSymbolSpec } from '@/constants/symbols';
import { getMarketDataset } from '@/hooks/use-market-stream';
import { createDefaultScriptUiPrefs } from '@/lib/market/indicator-settings-utils';
import { evaluateScript } from '@/lib/script/script-runtime';
import { cn } from '@/lib/utils';
import { useIndicatorSettingsStore } from '@/stores/indicator-settings-state';
import { useScriptStore } from '@/stores/script-state';
import { useSessionOverlayStore } from '@/stores/session-overlay-state';
import { useWorkspaceStore } from '@/stores/workspace-state';
import { BuiltinEmaInputs, BuiltinVwapInputs, ScriptInputsTab } from './indicator-inputs-tab';
import { IndicatorVisibilityTab, ScriptStyleTab, SingleLineStyleTab, VolumeStyleTab } from './indicator-style-tabs';
import { SessionOverlaySettingsTab } from './session-overlay-settings-tab';
import type { EmaIndicatorConfig, ScriptUiPrefs, VolumeIndicatorConfig, VwapIndicatorConfig } from '@/lib/market/indicator-settings-utils';
import type { SessionOverlayConfig } from '@/lib/market/session-overlay-utils';
import type { ScriptInputValue } from '@/lib/script/script.types';

type TabId = 'inputs' | 'style' | 'visibility';

interface Snapshot {
  ema: EmaIndicatorConfig;
  vwap: VwapIndicatorConfig;
  volume: VolumeIndicatorConfig;
  sessions: SessionOverlayConfig;
  scriptId?: string;
  scriptInputs?: Record<string, ScriptInputValue>;
  scriptPrefs?: ScriptUiPrefs | null;
}

/** Floating draggable TradingView-style indicator settings dialog with live preview & Cancel rollback. */
export function IndicatorSettingsModal() {
  const {
    editingTarget: target, closeSettings, ema, vwap, volume, scriptPrefs: scriptPrefsMap,
    updateEma, resetEma, updateVwap, resetVwap, updateVolume, resetVolume,
    updateScriptPrefs, updateScriptPlotStyle, resetScriptPrefs,
  } = useIndicatorSettingsStore();
  const {
    scripts, diagnostics, setInputOverride, setInputOverridesBatch, resetInputOverrides, setDiagnostic,
  } = useScriptStore();
  const { config: sessionCfg, updateConfig: updateSessionCfg, resetConfig: resetSessionCfg } = useSessionOverlayStore();

  const symbol = useWorkspaceStore((s) => s.symbol);
  const timeframe = useWorkspaceStore((s) => s.timeframe);

  const [tab, setTab] = useState<TabId>('inputs');
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const snapRef = useRef<Snapshot | null>(null);
  const dragRef = useRef<{ sx: number; sy: number; ox: number; oy: number } | null>(null);

  useEffect(() => {
    if (!target) { snapRef.current = null; setOffset({ x: 0, y: 0 }); return; }
    const st = useIndicatorSettingsStore.getState();
    const snap: Snapshot = {
      ema: { ...st.ema, visibility: { ...st.ema.visibility } },
      vwap: { ...st.vwap, visibility: { ...st.vwap.visibility } },
      volume: { ...st.volume, visibility: { ...st.volume.visibility } },
      sessions: { ...useSessionOverlayStore.getState().config },
    };
    if (target.kind === 'script') {
      const scr = useScriptStore.getState().scripts.find((x) => x.id === target.scriptId);
      const sp = st.scriptPrefs[target.scriptId];
      snap.scriptId = target.scriptId;
      snap.scriptInputs = scr ? { ...scr.inputOverrides } : {};
      snap.scriptPrefs = sp ? { ...sp, plotStyles: { ...sp.plotStyles }, visibility: { ...sp.visibility } } : null;
      if (scr && !useScriptStore.getState().diagnostics[scr.id]?.inputs.length) {
        const spec = getSymbolSpec(symbol);
        const mintick = Number((1 / Math.pow(10, spec.precision)).toFixed(spec.precision));
        const bars = getMarketDataset(symbol, timeframe).bars;
        const sample = bars.length > 0 ? bars.slice(0, Math.min(bars.length, 60)) : [{ time: 1, open: 0, high: 0, low: 0, close: 0, volume: 0 }];
        const res = evaluateScript(scr.code, sample, { symbol, timeframe, mintick, inputOverrides: scr.inputOverrides });
        const plotMeta = res.plots.map((p) => ({ id: p.id, title: p.title, color: p.color, linewidth: p.linewidth, visible: p.visible, lastValue: p.points[sample.length - 1]?.value ?? null }));
        setDiagnostic(scr.id, { ok: res.ok, title: res.title, shortTitle: res.shortTitle, overlay: res.overlay, isStrategy: res.isStrategy, signalCount: res.signalCount, durationMs: res.durationMs, plotCount: res.plots.length, plotMeta, inputs: res.inputs, error: res.error });
      }
    }
    snapRef.current = snap;
    setTab(target.kind === 'volume' ? 'style' : 'inputs');
  }, [target, symbol, timeframe, setDiagnostic]);

  const handleCancel = () => {
    const snap = snapRef.current;
    if (snap) {
      updateEma(snap.ema);
      updateVwap(snap.vwap);
      updateVolume(snap.volume);
      updateSessionCfg(snap.sessions);
      if (snap.scriptId) {
        setInputOverridesBatch(snap.scriptId, snap.scriptInputs ?? {});
        if (snap.scriptPrefs) updateScriptPrefs(snap.scriptId, snap.scriptPrefs);
        else resetScriptPrefs(snap.scriptId);
      }
    }
    closeSettings();
  };

  useEffect(() => {
    if (!target) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); handleCancel(); }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  });

  if (!target) return null;
  const activeScript = target.kind === 'script' ? scripts.find((s) => s.id === target.scriptId) ?? null : null;
  if (target.kind === 'script' && !activeScript) return null;

  const diag = activeScript ? diagnostics[activeScript.id] : undefined;
  const scriptPrefs = activeScript ? (scriptPrefsMap[activeScript.id] ?? createDefaultScriptUiPrefs()) : createDefaultScriptUiPrefs();
  const title = target.kind === 'ema' ? 'EMA' : target.kind === 'vwap' ? 'VWAP' : target.kind === 'volume' ? 'Volume' : target.kind === 'sessions' ? 'Sessions & Key Levels' : (diag?.ok && diag.title ? diag.title : activeScript?.name ?? 'Script');

  const handleDefaults = () => {
    if (target.kind === 'ema') resetEma();
    else if (target.kind === 'vwap') resetVwap();
    else if (target.kind === 'volume') resetVolume();
    else if (target.kind === 'sessions') resetSessionCfg();
    else if (activeScript) { resetInputOverrides(activeScript.id); resetScriptPrefs(activeScript.id); }
  };

  const startDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button, input, select')) return;
    dragRef.current = { sx: e.clientX, sy: e.clientY, ox: offset.x, oy: offset.y };
    const onMove = (ev: PointerEvent) => {
      if (!dragRef.current) return;
      setOffset({ x: dragRef.current.ox + (ev.clientX - dragRef.current.sx), y: dragRef.current.oy + (ev.clientY - dragRef.current.sy) });
    };
    const onUp = () => { dragRef.current = null; window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerup', onUp); };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const tabs: Array<{ id: TabId; label: string }> = target.kind === 'volume'
    ? [{ id: 'style', label: 'Style' }, { id: 'visibility', label: 'Visibility' }]
    : target.kind === 'sessions'
      ? [{ id: 'inputs', label: 'Display' }]
      : [{ id: 'inputs', label: 'Inputs' }, { id: 'style', label: 'Style' }, { id: 'visibility', label: 'Visibility' }];

  return createPortal(
    <div className="pointer-events-none fixed inset-0 z-[95] flex items-center justify-center p-4">
      <div
        role="dialog"
        aria-label={`${title} indicator settings`}
        style={{ transform: `translate3d(${offset.x}px, ${offset.y}px, 0)` }}
        className="pointer-events-auto flex w-[364px] max-w-[92vw] flex-col overflow-hidden rounded-[8px] border border-line bg-surface text-ink shadow-[0_24px_64px_rgba(0,0,0,0.68)]"
      >
        {/* Draggable header */}
        <div onPointerDown={startDrag} className="flex cursor-grab items-center justify-between px-4 pt-3.5 pb-2 select-none active:cursor-grabbing">
          <h2 className="truncate text-[14px] font-semibold text-ink">{title}</h2>
          <button type="button" onClick={handleCancel} title="Close" className="flex h-6 w-6 items-center justify-center rounded-[4px] text-ink-muted hover:bg-hover hover:text-ink cursor-pointer">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Tab underline strip */}
        <div className="flex items-center gap-4 border-b border-line px-4 text-[12px]">
          {tabs.map((t) => (
            <button
              key={t.id} type="button" onClick={() => setTab(t.id)}
              className={cn(
                'relative pb-2 font-medium transition-colors cursor-pointer',
                tab === t.id ? 'text-ink' : 'text-ink-muted hover:text-ink-secondary',
              )}
            >
              {t.label}
              {tab === t.id && <span className="absolute inset-x-0 bottom-0 h-[2px] rounded-full bg-white" />}
            </button>
          ))}
        </div>

        {/* Active tab content */}
        <div className="max-h-[380px] overflow-y-auto px-4 py-4">
          {tab === 'inputs' && target.kind === 'ema' && <BuiltinEmaInputs cfg={ema} onChange={updateEma} />}
          {tab === 'inputs' && target.kind === 'vwap' && <BuiltinVwapInputs cfg={vwap} onChange={updateVwap} />}
          {tab === 'inputs' && target.kind === 'sessions' && <SessionOverlaySettingsTab cfg={sessionCfg} onChange={updateSessionCfg} />}
          {tab === 'inputs' && activeScript && (
            <ScriptInputsTab inputs={diag?.inputs ?? []} onChange={(id, val) => setInputOverride(activeScript.id, id, val)} />
          )}

          {tab === 'style' && target.kind === 'ema' && (
            <SingleLineStyleTab
              label={`EMA ${ema.length}`} visible={!ema.hidden} color={ema.color} lineWidth={ema.lineWidth} lineStyle={ema.lineStyle}
              priceScaleLabel={ema.priceScaleLabel} statusLineValue={ema.statusLineValue} statusLineInputs={ema.statusLineInputs}
              onChange={updateEma}
            />
          )}
          {tab === 'style' && target.kind === 'vwap' && (
            <SingleLineStyleTab
              label="VWAP" visible={!vwap.hidden} color={vwap.color} lineWidth={vwap.lineWidth} lineStyle={vwap.lineStyle}
              priceScaleLabel={vwap.priceScaleLabel} statusLineValue={vwap.statusLineValue} statusLineInputs={vwap.statusLineInputs}
              onChange={updateVwap}
            />
          )}
          {tab === 'style' && target.kind === 'volume' && <VolumeStyleTab cfg={volume} onChange={updateVolume} />}
          {tab === 'style' && activeScript && (
            <ScriptStyleTab
              plots={diag?.plotMeta ?? []} prefs={scriptPrefs}
              onPlotChange={(pid, patch) => updateScriptPlotStyle(activeScript.id, pid, patch)}
              onPrefsChange={(patch) => updateScriptPrefs(activeScript.id, patch)}
            />
          )}

          {tab === 'visibility' && target.kind === 'ema' && <IndicatorVisibilityTab vis={ema.visibility} onChange={(v) => updateEma({ visibility: v })} />}
          {tab === 'visibility' && target.kind === 'vwap' && <IndicatorVisibilityTab vis={vwap.visibility} onChange={(v) => updateVwap({ visibility: v })} />}
          {tab === 'visibility' && target.kind === 'volume' && <IndicatorVisibilityTab vis={volume.visibility} onChange={(v) => updateVolume({ visibility: v })} />}
          {tab === 'visibility' && activeScript && <IndicatorVisibilityTab vis={scriptPrefs.visibility} onChange={(v) => updateScriptPrefs(activeScript.id, { visibility: v })} />}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-line bg-elevated px-4 py-2.5">
          <button
            type="button" onClick={handleDefaults}
            className="inline-flex h-[28px] items-center gap-1.5 rounded-[5px] border border-line px-2.5 text-[11px] font-medium text-ink-secondary hover:border-line-focus hover:text-ink cursor-pointer"
          >
            <RotateCcw className="h-3 w-3" />
            <span>Defaults</span>
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button" onClick={handleCancel}
              className="h-[28px] rounded-[5px] border border-line px-3 text-[11.5px] font-medium text-ink-secondary hover:border-line-focus hover:text-ink cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button" onClick={closeSettings}
              className="h-[28px] rounded-[5px] bg-white px-3.5 text-[11.5px] font-semibold text-black hover:bg-neutral-200 cursor-pointer"
            >
              Ok
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
