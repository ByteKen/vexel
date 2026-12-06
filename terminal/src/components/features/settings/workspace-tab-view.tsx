import { useState } from 'react';
import { Lock, Move, Play, RotateCcw, SlidersHorizontal } from 'lucide-react';
import { dispatchSplashPreview } from '@/components/features/terminal/boot-splash-overlay';
import { clearAllSavedViewports } from '@/lib/persistence/chart-state-storage';
import { cn } from '@/lib/utils';
import { useDrawingPrefsStore } from '@/stores/drawing-prefs-state';
import { useWorkspaceStore } from '@/stores/workspace-state';
import { DesktopShellSettingsSection } from './desktop-shell-settings-section';

export function WorkspaceTabView({ onClose }: { onClose: () => void }) {
  const chartPanMode = useWorkspaceStore((s) => s.chartPanMode);
  const setChartPanMode = useWorkspaceStore((s) => s.setChartPanMode);
  const requestChartViewReset = useWorkspaceStore((s) => s.requestChartViewReset);
  const setBarPos = useDrawingPrefsStore((s) => s.setBarPos);
  const [notice, setNotice] = useState<string | null>(null);

  const flash = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(null), 1800);
  };

  return (
    <div className="flex flex-col gap-3">
      <section className="rounded-[6px] border border-line bg-surface-deep p-3.5">
        <div className="mb-2.5 flex items-center justify-between border-b border-line-muted pb-2">
          <span className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-ink-secondary">
            <SlidersHorizontal className="h-3.5 w-3.5 text-ink" />
            Chart Navigation &amp; Layout
          </span>
          {notice && <span className="font-num text-[9.5px] text-bull-bright">{notice}</span>}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-[11.5px] font-medium text-ink">Default Pan Mode</div>
            <div className="text-[10px] text-ink-muted">
              Saved across restarts with per-symbol/timeframe zoom &amp; scroll position.
            </div>
          </div>
          <div className="flex rounded-[4px] border border-line bg-surface p-0.5 text-[10.5px]">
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
            <RotateCcw className="h-3 w-3" /> Reset Saved Viewports
          </button>
          <button
            type="button"
            onClick={() => { setBarPos(null); flash('Reset favorites bar position'); }}
            className="inline-flex h-[26px] items-center gap-1.5 rounded-[4px] border border-line bg-elevated px-2.5 text-[10px] text-ink-secondary hover:border-line-focus hover:text-ink cursor-pointer"
          >
            <RotateCcw className="h-3 w-3" /> Reset Drawing Bar
          </button>
          <button
            type="button"
            onClick={() => { onClose(); dispatchSplashPreview(); }}
            className="inline-flex h-[26px] items-center gap-1.5 rounded-[4px] border border-line bg-elevated px-2.5 text-[10px] text-ink-secondary hover:border-line-focus hover:text-ink cursor-pointer"
          >
            <Play className="h-3 w-3" /> Replay Boot Screen
          </button>
        </div>
      </section>

      <DesktopShellSettingsSection onFlash={flash} />
    </div>
  );
}
