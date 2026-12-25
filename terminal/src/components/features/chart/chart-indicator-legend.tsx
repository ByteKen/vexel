import { useEffect, useMemo, useRef } from 'react';
import { Code2, Eye, EyeOff, Settings, Trash2 } from 'lucide-react';
import { getSymbolSpec } from '@/constants/symbols';
import {
  createDefaultScriptUiPrefs,
  isVisibleOnTimeframe,
  subscribeBuiltinReadout,
} from '@/lib/market/indicator-settings-utils';
import { formatPrice } from '@/lib/risk/risk-utils';
import { cn } from '@/lib/utils';
import { useIndicatorSettingsStore } from '@/stores/indicator-settings-state';
import { useScriptStore } from '@/stores/script-state';
import { useSessionOverlayStore } from '@/stores/session-overlay-state';
import { useWorkspaceStore } from '@/stores/workspace-state';
import type { ScriptInputDef } from '@/lib/script/script.types';

function summarizeInputs(inputs: readonly ScriptInputDef[] | undefined): string {
  if (!inputs || inputs.length === 0) return '';
  return inputs
    .filter((i) => i.kind !== 'color' && i.kind !== 'bool')
    .slice(0, 3)
    .map((i) => String(i.value))
    .join(' ');
}

/** TradingView-style stacked chart legend pills with Eye, Settings, Source, and Remove controls. */
export function ChartIndicatorLegend() {
  const symbol = useWorkspaceStore((s) => s.symbol);
  const timeframe = useWorkspaceStore((s) => s.timeframe);
  const showEma = useWorkspaceStore((s) => s.showEma);
  const showVwap = useWorkspaceStore((s) => s.showVwap);
  const toggleEma = useWorkspaceStore((s) => s.toggleEma);
  const toggleVwap = useWorkspaceStore((s) => s.toggleVwap);
  const setScriptModalOpen = useWorkspaceStore((s) => s.setScriptModalOpen);

  const ema = useIndicatorSettingsStore((s) => s.ema);
  const vwap = useIndicatorSettingsStore((s) => s.vwap);
  const scriptPrefs = useIndicatorSettingsStore((s) => s.scriptPrefs);
  const openSettings = useIndicatorSettingsStore((s) => s.openSettings);
  const updateEma = useIndicatorSettingsStore((s) => s.updateEma);
  const updateVwap = useIndicatorSettingsStore((s) => s.updateVwap);
  const updateScriptPrefs = useIndicatorSettingsStore((s) => s.updateScriptPrefs);

  const scripts = useScriptStore((s) => s.scripts);
  const diagnostics = useScriptStore((s) => s.diagnostics);
  const toggleScriptEnabled = useScriptStore((s) => s.toggleScriptEnabled);
  const selectScript = useScriptStore((s) => s.selectScript);
  const sessionCfg = useSessionOverlayStore((s) => s.config);
  const toggleSessions = useSessionOverlayStore((s) => s.toggleEnabled);

  const emaRef = useRef<HTMLSpanElement>(null);
  const vwapRef = useRef<HTMLSpanElement>(null);
  const spec = getSymbolSpec(symbol);
  const overlayScripts = useMemo(
    () => scripts.filter((s) => s.enabled && (s.overlay || diagnostics[s.id]?.ok === false)),
    [scripts, diagnostics],
  );

  useEffect(() => {
    return subscribeBuiltinReadout((r) => {
      if (emaRef.current) emaRef.current.textContent = r.ema !== null ? formatPrice(r.ema, spec.precision) : '—';
      if (vwapRef.current) vwapRef.current.textContent = r.vwap !== null ? formatPrice(r.vwap, spec.precision) : '—';
    });
  }, [spec.precision, showEma, showVwap, ema.statusLineValue, vwap.statusLineValue]);

  const openScriptCode = (scriptId: string) => {
    selectScript(scriptId);
    setScriptModalOpen(true);
  };

  if (!showEma && !showVwap && !sessionCfg.enabled && overlayScripts.length === 0) return null;

  const sessionTags = [
    sessionCfg.showAsia ? 'ASIA' : null,
    sessionCfg.showLondon ? 'LDN' : null,
    sessionCfg.showNewYork ? 'NY' : null,
    sessionCfg.showPdhPdl ? 'PDH/L' : null,
    sessionCfg.showPwhPwl ? 'PWH/L' : null,
  ].filter(Boolean).join(' · ');

  return (
    <div className="flex flex-col items-start gap-0.5 font-num text-[10.5px]">
      {showEma && (
        <LegendRow
          title="EMA"
          inputsText={ema.statusLineInputs ? `${ema.length} ${ema.source}${ema.offset ? ` ${ema.offset}` : ''}` : ''}
          dimmed={ema.hidden || !isVisibleOnTimeframe(ema.visibility, timeframe)}
          hidden={ema.hidden}
          valueNode={ema.statusLineValue ? <span ref={emaRef} style={{ color: ema.color }} /> : null}
          onToggleHide={() => updateEma({ hidden: !ema.hidden })}
          onOpenSettings={() => openSettings({ kind: 'ema' })}
          onRemove={toggleEma}
        />
      )}

      {showVwap && (
        <LegendRow
          title="VWAP"
          inputsText={vwap.statusLineInputs ? (vwap.anchor === 'weekly' ? 'Weekly' : 'Session') : ''}
          dimmed={vwap.hidden || !isVisibleOnTimeframe(vwap.visibility, timeframe)}
          hidden={vwap.hidden}
          valueNode={vwap.statusLineValue ? <span ref={vwapRef} style={{ color: vwap.color }} /> : null}
          onToggleHide={() => updateVwap({ hidden: !vwap.hidden })}
          onOpenSettings={() => openSettings({ kind: 'vwap' })}
          onRemove={toggleVwap}
        />
      )}

      {sessionCfg.enabled && (
        <LegendRow
          title="Sessions"
          inputsText={sessionTags}
          dimmed={false}
          hidden={false}
          valueNode={null}
          onOpenSettings={() => openSettings({ kind: 'sessions' })}
          onRemove={toggleSessions}
        />
      )}

      {overlayScripts.map((scr) => {
        const diag = diagnostics[scr.id];
        const hasErr = Boolean(diag && !diag.ok);
        const prefs = scriptPrefs[scr.id] ?? createDefaultScriptUiPrefs();
        const label = diag?.ok && diag.shortTitle ? diag.shortTitle : scr.name;
        const dimmed = prefs.hidden || !isVisibleOnTimeframe(prefs.visibility, timeframe);
        const visiblePlots = (diag?.plotMeta ?? []).filter((p) => (prefs.plotStyles[p.id]?.visible ?? p.visible)).slice(0, 3);
        return (
          <LegendRow
            key={scr.id}
            title={label}
            inputsText={prefs.statusLineInputs ? summarizeInputs(diag?.inputs) : ''}
            badge={diag?.isStrategy && !hasErr ? 'SIM' : undefined}
            hasErr={hasErr}
            dimmed={dimmed}
            hidden={prefs.hidden}
            valueNode={
              prefs.statusLineValue && !hasErr && visiblePlots.length > 0 ? (
                <span className="inline-flex items-center gap-1.5">
                  {visiblePlots.map((p) => (
                    <span key={p.id} style={{ color: prefs.plotStyles[p.id]?.color ?? p.color }}>
                      {p.lastValue !== null ? formatPrice(p.lastValue, spec.precision) : '—'}
                    </span>
                  ))}
                </span>
              ) : null
            }
            onToggleHide={() => updateScriptPrefs(scr.id, { hidden: !prefs.hidden })}
            onOpenSettings={() => openSettings({ kind: 'script', scriptId: scr.id })}
            onOpenCode={() => openScriptCode(scr.id)}
            onRemove={() => toggleScriptEnabled(scr.id)}
          />
        );
      })}
    </div>
  );
}

function LegendRow({
  title, inputsText, badge, hasErr, dimmed, hidden, valueNode,
  onToggleHide, onOpenSettings, onOpenCode, onRemove,
}: {
  title: string; inputsText: string; badge?: string; hasErr?: boolean; dimmed: boolean; hidden: boolean;
  valueNode: React.ReactNode;
  onToggleHide?: () => void; onOpenSettings: () => void; onOpenCode?: () => void; onRemove: () => void;
}) {
  return (
    <div
      className={cn(
        'group pointer-events-auto inline-flex items-center gap-1.5 rounded-[4px] border border-transparent px-1.5 py-0.5 -ml-1.5 transition-colors hover:border-line hover:bg-elevated/95',
        dimmed && 'opacity-55',
      )}
    >
      <span className={cn('font-sans text-[11px] font-medium', hasErr ? 'text-bear-bright' : 'text-ink')}>{title}</span>
      {inputsText && <span className="text-[10px] text-ink-muted">{inputsText}</span>}
      {badge && <span className="rounded-[2px] border border-amber-500/40 bg-amber-500/10 px-1 text-[8px] font-semibold text-amber-300">{badge}</span>}
      {hasErr && <span className="text-[9.5px] text-bear-bright">err</span>}
      {valueNode && <span className="ml-0.5">{valueNode}</span>}
      <span className="ml-0.5 hidden items-center gap-0.5 group-hover:inline-flex">
        {onToggleHide && (
          <ActionBtn title={hidden ? 'Show indicator' : 'Hide indicator'} onClick={onToggleHide}>
            {hidden ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
          </ActionBtn>
        )}
        <ActionBtn title="Settings" onClick={onOpenSettings}>
          <Settings className="h-3 w-3" />
        </ActionBtn>
        {onOpenCode && (
          <ActionBtn title="Source code" onClick={onOpenCode}>
            <Code2 className="h-3 w-3" />
          </ActionBtn>
        )}
        <ActionBtn title={`Remove ${title}`} danger onClick={onRemove}>
          <Trash2 className="h-3 w-3" />
        </ActionBtn>
      </span>
    </div>
  );
}

function ActionBtn({ title, danger, onClick, children }: { title: string; danger?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      className={cn(
        'flex h-[18px] w-[18px] items-center justify-center rounded-[3px] text-ink-muted transition-colors cursor-pointer',
        danger ? 'hover:bg-bear/20 hover:text-bear-bright' : 'hover:bg-white/10 hover:text-ink',
      )}
    >
      {children}
    </button>
  );
}
