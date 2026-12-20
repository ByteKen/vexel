import { useMemo } from 'react';
import { Activity, BarChart2, CandlestickChart, Code2 } from 'lucide-react';
import { getSymbolSpec } from '@/constants/symbols';
import { createDefaultScriptUiPrefs } from '@/lib/market/indicator-settings-utils';
import { cn } from '@/lib/utils';
import { useIndicatorSettingsStore } from '@/stores/indicator-settings-state';
import { useReplayStore } from '@/stores/replay-state';
import { useScriptStore } from '@/stores/script-state';
import { useWorkspaceStore } from '@/stores/workspace-state';
import { IndicatorTreeRow } from './object-tree-row';

export function ObjectTreeIndicatorsSection() {
  const symbol = useWorkspaceStore((s) => s.symbol);
  const timeframe = useWorkspaceStore((s) => s.timeframe);
  const bridgeConnected = useWorkspaceStore((s) => s.bridge.connected);
  const showEma = useWorkspaceStore((s) => s.showEma);
  const showVwap = useWorkspaceStore((s) => s.showVwap);
  const showVolume = useWorkspaceStore((s) => s.showVolume);
  const toggleEma = useWorkspaceStore((s) => s.toggleEma);
  const toggleVwap = useWorkspaceStore((s) => s.toggleVwap);
  const toggleVolume = useWorkspaceStore((s) => s.toggleVolume);
  const replayActive = useReplayStore((s) => s.status === 'active');

  const ema = useIndicatorSettingsStore((s) => s.ema);
  const vwap = useIndicatorSettingsStore((s) => s.vwap);
  const volume = useIndicatorSettingsStore((s) => s.volume);
  const scriptPrefs = useIndicatorSettingsStore((s) => s.scriptPrefs);
  const openSettings = useIndicatorSettingsStore((s) => s.openSettings);
  const updateEma = useIndicatorSettingsStore((s) => s.updateEma);
  const updateVwap = useIndicatorSettingsStore((s) => s.updateVwap);
  const updateVolume = useIndicatorSettingsStore((s) => s.updateVolume);
  const updateScriptPrefs = useIndicatorSettingsStore((s) => s.updateScriptPrefs);

  const scripts = useScriptStore((s) => s.scripts);
  const diagnostics = useScriptStore((s) => s.diagnostics);
  const toggleScriptEnabled = useScriptStore((s) => s.toggleScriptEnabled);

  const spec = getSymbolSpec(symbol);
  const activeScripts = useMemo(() => scripts.filter((s) => s.enabled), [scripts]);
  const hasIndicators = showEma || showVwap || showVolume || activeScripts.length > 0;

  return (
    <>
      {hasIndicators && (
        <div className="mt-1.5 flex flex-col gap-0.5 border-t border-white/[0.06] pt-1.5">
          {showEma && (
            <IndicatorTreeRow
              icon={<Activity className="h-3.5 w-3.5" />}
              label="EMA"
              subtitle={`${ema.length}`}
              accentColor={ema.color}
              hidden={ema.hidden}
              onToggleHidden={() => updateEma({ hidden: !ema.hidden })}
              onOpenSettings={() => openSettings({ kind: 'ema' })}
              onRemove={toggleEma}
            />
          )}
          {showVwap && (
            <IndicatorTreeRow
              icon={<Activity className="h-3.5 w-3.5" />}
              label="VWAP"
              subtitle={vwap.anchor === 'weekly' ? 'Weekly' : 'Session'}
              accentColor={vwap.color}
              hidden={vwap.hidden}
              onToggleHidden={() => updateVwap({ hidden: !vwap.hidden })}
              onOpenSettings={() => openSettings({ kind: 'vwap' })}
              onRemove={toggleVwap}
            />
          )}
          {showVolume && (
            <IndicatorTreeRow
              icon={<BarChart2 className="h-3.5 w-3.5" />}
              label="Volume"
              accentColor={volume.upColor}
              hidden={volume.hidden}
              onToggleHidden={() => updateVolume({ hidden: !volume.hidden })}
              onOpenSettings={() => openSettings({ kind: 'volume' })}
              onRemove={toggleVolume}
            />
          )}
          {activeScripts.map((scr) => {
            const prefs = scriptPrefs[scr.id] ?? createDefaultScriptUiPrefs();
            const diag = diagnostics[scr.id];
            return (
              <IndicatorTreeRow
                key={scr.id}
                icon={<Code2 className="h-3.5 w-3.5" />}
                label={diag?.ok && diag.shortTitle ? diag.shortTitle : scr.name}
                subtitle={diag?.isStrategy ? 'SIM' : undefined}
                hidden={prefs.hidden}
                onToggleHidden={() => updateScriptPrefs(scr.id, { hidden: !prefs.hidden })}
                onOpenSettings={() => openSettings({ kind: 'script', scriptId: scr.id })}
                onRemove={() => toggleScriptEnabled(scr.id)}
              />
            );
          })}
        </div>
      )}

      <div className="mt-1.5 border-t border-white/[0.06] pt-1.5">
        <div className="flex h-[32px] items-center justify-between gap-2 rounded-[6px] px-2 text-[12px] font-medium text-[#e8eaf2] select-none">
          <span className="flex min-w-0 items-center gap-2">
            <CandlestickChart className="h-4 w-4 shrink-0 text-[#9ea2b0]" />
            <span className="truncate">
              {spec.code} · {replayActive ? 'REPLAY' : 'MT5'}, {timeframe}
            </span>
          </span>
          <span
            aria-hidden="true"
            className={cn(
              'h-1.5 w-1.5 shrink-0 rounded-full',
              replayActive ? 'bg-amber-400' : bridgeConnected ? 'bg-bull-bright' : 'bg-[#666a78]',
            )}
          />
        </div>
      </div>
    </>
  );
}
