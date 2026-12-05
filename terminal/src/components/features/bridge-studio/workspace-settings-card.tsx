import { useState } from 'react';
import { Lock, Move, Play, RotateCcw, SlidersHorizontal } from 'lucide-react';
import { dispatchSplashPreview } from '@/components/features/terminal/boot-splash-overlay';
import { clearAllSavedViewports } from '@/lib/persistence/chart-state-storage';
import { cn } from '@/lib/utils';
import { useDrawingPrefsStore } from '@/stores/drawing-prefs-state';
import { useWorkspaceStore } from '@/stores/workspace-state';
import { DesktopShellSettingsSection } from './desktop-shell-settings-section';

export function WorkspaceSettingsCard() {
  const chartPanMode = useWorkspaceStore((s) => s.chartPanMode);
  const setChartPanMode = useWorkspaceStore((s) => s.setChartPanMode);
  const showEma = useWorkspaceStore((s) => s.showEma);
  const toggleEma = useWorkspaceStore((s) => s.toggleEma);
  const showVwap = useWorkspaceStore((s) => s.showVwap);
  const toggleVwap = useWorkspaceStore((s) => s.toggleVwap);
  const showVolume = useWorkspaceStore((s) => s.showVolume);
  const toggleVolume = useWorkspaceStore((s) => s.toggleVolume);
  const agentOverlayOn = useWorkspaceStore((s) => s.agentOverlayOn);
  const toggleAgentOverlay = useWorkspaceStore((s) => s.toggleAgentOverlay);
  const ghostSetupVisible = useWorkspaceStore((s) => s.ghostSetupVisible);
  const toggleGhostSetup = useWorkspaceStore((s) => s.toggleGhostSetup);
  const blotterOpen = useWorkspaceStore((s) => s.blotterOpen);
  const toggleBlotter = useWorkspaceStore((s) => s.toggleBlotter);
  const magnetSnap = useWorkspaceStore((s) => s.magnetSnap);
  const toggleMagnet = useWorkspaceStore((s) => s.toggleMagnet);
  const drawingsVisible = useWorkspaceStore((s) => s.drawingsVisible);
  const toggleDrawingsVisible = useWorkspaceStore((s) => s.toggleDrawingsVisible);
  const drawingsLocked = useWorkspaceStore((s) => s.drawingsLocked);
  const toggleDrawingsLocked = useWorkspaceStore((s) => s.toggleDrawingsLocked);
  const requestChartViewReset = useWorkspaceStore((s) => s.requestChartViewReset);

  const stayInDrawingMode = useDrawingPrefsStore((s) => s.stayInDrawingMode);
  const toggleStayInDrawingMode = useDrawingPrefsStore((s) => s.toggleStayInDrawingMode);
  const showFavoritesBar = useDrawingPrefsStore((s) => s.showFavoritesBar);
  const toggleFavoritesBar = useDrawingPrefsStore((s) => s.toggleFavoritesBar);
  const setBarPos = useDrawingPrefsStore((s) => s.setBarPos);

  const [notice, setNotice] = useState<string | null>(null);

  const flash = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(null), 1800);
  };

  return (
    <div className="flex flex-col gap-3">
      <section className="rounded-[6px] border border-line bg-surface p-3.5">
        <div className="mb-2.5 flex items-center justify-between border-b border-line-muted pb-2">
          <span className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-ink-secondary">
            <SlidersHorizontal className="h-3.5 w-3.5 text-ink" />
            Chart Navigation &amp; Saved Viewports
          </span>
          {notice && <span className="font-num text-[9.5px] text-bull-bright">{notice}</span>}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-[11.5px] font-medium text-ink">Default Pan Mode</div>
            <div className="text-[10px] text-ink-muted">
              Saved across restarts alongside per-symbol/timeframe zoom &amp; scroll position.
            </div>
          </div>
          <div className="flex rounded-[4px] border border-line bg-surface-deep p-0.5 text-[10.5px]">
            <button
              type="button"
              onClick={() => setChartPanMode('fixed')}
              className={cn(
                'inline-flex items-center gap-1 rounded-[3px] px-2.5 py-1 font-medium transition-colors cursor-pointer',
                chartPanMode === 'fixed' ? 'bg-white text-black' : 'text-ink-secondary hover:text-ink',
              )}
            >
              <Lock className="h-3 w-3" /> Fixed (Auto Y)
            </button>
            <button
              type="button"
              onClick={() => setChartPanMode('free')}
              className={cn(
                'inline-flex items-center gap-1 rounded-[3px] px-2.5 py-1 font-medium transition-colors cursor-pointer',
                chartPanMode === 'free' ? 'bg-white text-black' : 'text-ink-secondary hover:text-ink',
              )}
            >
              <Move className="h-3 w-3" /> Free Pan (2D)
            </button>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap gap-2 border-t border-line-muted pt-3">
          <button
            type="button"
            onClick={() => { clearAllSavedViewports(); requestChartViewReset(); flash('Cleared saved viewports'); }}
            className="inline-flex h-[26px] items-center gap-1.5 rounded-[4px] border border-line bg-elevated px-2.5 text-[10px] text-ink-secondary hover:border-line-focus hover:text-ink cursor-pointer"
          >
            <RotateCcw className="h-3 w-3" /> Reset All Saved Viewports
          </button>
          <button
            type="button"
            onClick={() => { setBarPos(null); flash('Reset favorites bar position'); }}
            className="inline-flex h-[26px] items-center gap-1.5 rounded-[4px] border border-line bg-elevated px-2.5 text-[10px] text-ink-secondary hover:border-line-focus hover:text-ink cursor-pointer"
          >
            <RotateCcw className="h-3 w-3" /> Reset Floating Drawing Bar
          </button>
          <button
            type="button"
            onClick={dispatchSplashPreview}
            className="inline-flex h-[26px] items-center gap-1.5 rounded-[4px] border border-line bg-elevated px-2.5 text-[10px] text-ink-secondary hover:border-line-focus hover:text-ink cursor-pointer"
          >
            <Play className="h-3 w-3" /> Replay Boot Screen
          </button>
        </div>
      </section>

      <section className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <div className="rounded-[6px] border border-line bg-surface">
          <div className="border-b border-line px-3.5 py-2 text-[10px] font-semibold uppercase tracking-[0.08em] text-ink-secondary">
            Overlays &amp; Layout
          </div>
          <div className="divide-y divide-line-muted">
            <ToggleRow label="EMA 21 Line" detail="Monochrome fast trend overlay" checked={showEma} onChange={toggleEma} />
            <ToggleRow label="Session VWAP" detail="Dotted intraday volume-weighted average" checked={showVwap} onChange={toggleVwap} />
            <ToggleRow label="MT5 Volumes Sub-Pane" detail="Dedicated lower tick-volume histogram" checked={showVolume} onChange={toggleVolume} />
            <ToggleRow label="Agent Structure Overlay" detail="PDH/PDL, BOS/CHoCH, and Ghost lines" checked={agentOverlayOn} onChange={toggleAgentOverlay} />
            <ToggleRow label="Ghost Setup Lines" detail="Show dashed MCP proposal on canvas" checked={ghostSetupVisible} onChange={toggleGhostSetup} />
            <ToggleRow label="Bottom Blotter Drawer" detail="Positions, Pending, History, Journal" checked={blotterOpen} onChange={toggleBlotter} />
          </div>
        </div>

        <div className="rounded-[6px] border border-line bg-surface">
          <div className="border-b border-line px-3.5 py-2 text-[10px] font-semibold uppercase tracking-[0.08em] text-ink-secondary">
            Drawing Canvas
          </div>
          <div className="divide-y divide-line-muted">
            <ToggleRow label="OHLC Magnet Snap" detail="Snap anchor points to candle wicks/bodies" checked={magnetSnap} onChange={toggleMagnet} />
            <ToggleRow label="Stay in Drawing Mode" detail="Keep tool armed after placing a shape" checked={stayInDrawingMode} onChange={toggleStayInDrawingMode} />
            <ToggleRow label="Floating Favorites Bar" detail="Draggable quick-pick toolbar on chart" checked={showFavoritesBar} onChange={toggleFavoritesBar} />
            <ToggleRow label="Show Drawings" detail="Toggle visibility of all chart annotations" checked={drawingsVisible} onChange={toggleDrawingsVisible} />
            <ToggleRow label="Lock All Drawings" detail="Prevent accidental drags or edits" checked={drawingsLocked} onChange={toggleDrawingsLocked} />
          </div>
        </div>
      </section>

      <DesktopShellSettingsSection onFlash={flash} />
    </div>
  );
}

function ToggleRow({
  label, detail, checked, onChange,
}: {
  label: string; detail: string; checked: boolean; onChange: () => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3 px-3.5 py-2">
      <div className="min-w-0">
        <div className="text-[11px] font-medium text-ink">{label}</div>
        <div className="truncate text-[9.5px] text-ink-muted">{detail}</div>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={onChange}
        className={cn(
          'relative h-[18px] w-[32px] shrink-0 rounded-full transition-colors cursor-pointer',
          checked ? 'bg-white' : 'bg-[#2a2a2a]',
        )}
      >
        <span
          className={cn(
            'absolute top-[2px] h-[14px] w-[14px] rounded-full transition-all',
            checked ? 'left-[16px] bg-black' : 'left-[2px] bg-[#8e8e8e]',
          )}
        />
      </button>
    </div>
  );
}
