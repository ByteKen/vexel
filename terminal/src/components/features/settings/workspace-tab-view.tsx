import { useCallback, useEffect, useRef, useState } from 'react';
import { Lock, Move, Play, RotateCcw, SlidersHorizontal } from 'lucide-react';
import { dispatchSplashPreview } from '@/components/features/terminal/boot-splash-overlay';
import { clearAllSavedViewports } from '@/lib/persistence/chart-state-storage';
import { cn } from '@/lib/utils';
import { useDrawingPrefsStore } from '@/stores/drawing-prefs-state';
import { useWorkspaceStore } from '@/stores/workspace-state';
import { DesktopShellSettingsSection } from './desktop-shell-settings-section';
import {
  SETTINGS_FOCUS_RING,
  SettingsSection,
  SettingsSegmentedControl,
} from './settings-primitives';

interface WorkspaceTabViewProps {
  onClose: () => boolean;
  shellRevision?: number;
  onShellPrefChange?: (nextAutostart?: boolean) => void;
}

export function WorkspaceTabView({
  onClose,
  shellRevision = 0,
  onShellPrefChange,
}: WorkspaceTabViewProps) {
  const chartPanMode = useWorkspaceStore((s) => s.chartPanMode);
  const setChartPanMode = useWorkspaceStore((s) => s.setChartPanMode);
  const requestChartViewReset = useWorkspaceStore((s) => s.requestChartViewReset);
  const setBarPos = useDrawingPrefsStore((s) => s.setBarPos);
  const [notice, setNotice] = useState<string | null>(null);
  const timerRef = useRef<number | null>(null);

  const flash = useCallback((msg: string) => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    setNotice(msg);
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      setNotice(null);
    }, 2000);
  }, []);

  useEffect(() => () => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
  }, []);

  const actionBtn = cn(
    'inline-flex h-[28px] items-center gap-1.5 rounded-[4px] border border-line bg-elevated px-2.5 text-[10.5px] text-ink-secondary transition-colors hover:border-line-focus hover:text-ink cursor-pointer',
    SETTINGS_FOCUS_RING,
  );

  return (
    <div className="flex flex-col gap-3.5">
      <SettingsSection
        title="Chart Navigation & Layout"
        icon={<SlidersHorizontal className="h-3.5 w-3.5 text-ink" />}
        trailing={
          notice ? (
            <span role="status" aria-live="polite" className="font-num text-[10px] text-bull-bright">
              {notice}
            </span>
          ) : null
        }
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="text-[11.5px] font-medium text-ink">Default Pan Mode</div>
            <div className="mt-0.5 text-[10.5px] leading-snug text-ink-muted">
              Saved across restarts with per-symbol/timeframe zoom &amp; scroll position.
            </div>
          </div>
          <SettingsSegmentedControl
            ariaLabel="Default chart pan mode"
            value={chartPanMode}
            onChange={setChartPanMode}
            options={[
              { id: 'fixed', label: 'Fixed (Auto Y)', icon: <Lock className="h-3 w-3" /> },
              { id: 'free', label: 'Free Pan (2D)', icon: <Move className="h-3 w-3" /> },
            ]}
          />
        </div>

        <div className="mt-3 flex flex-wrap gap-2 border-t border-line-muted pt-3">
          <button
            type="button"
            onClick={() => { clearAllSavedViewports(); requestChartViewReset(); flash('Cleared saved viewports'); }}
            className={actionBtn}
          >
            <RotateCcw className="h-3 w-3" /> Reset Saved Viewports
          </button>
          <button
            type="button"
            onClick={() => { setBarPos(null); flash('Reset favorites bar position'); }}
            className={actionBtn}
          >
            <RotateCcw className="h-3 w-3" /> Reset Favorites Bar
          </button>
          <button
            type="button"
            onClick={() => { if (onClose()) dispatchSplashPreview(); }}
            className={actionBtn}
          >
            <Play className="h-3 w-3" /> Replay Boot Screen
          </button>
        </div>
      </SettingsSection>

      <DesktopShellSettingsSection
        onFlash={flash}
        revision={shellRevision}
        onPrefChange={onShellPrefChange}
      />
    </div>
  );
}
