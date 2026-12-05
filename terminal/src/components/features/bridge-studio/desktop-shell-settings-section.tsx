import { useEffect, useState } from 'react';
import { Monitor } from 'lucide-react';
import { isTauriRuntime, mt5Client } from '@/lib/bridge/mt5-client';
import {
  loadAutoBootMt5,
  loadCloseToTray,
  saveAutoBootMt5,
  saveCloseToTray,
} from '@/lib/persistence/mt5-accounts-storage';
import {
  applyUiScale,
  formatUiScalePct,
  loadUiScale,
  subscribeUiScale,
  UI_SCALE_PRESETS,
} from '@/lib/persistence/ui-scale-storage';
import { cn } from '@/lib/utils';

interface DesktopShellSettingsSectionProps {
  onFlash: (msg: string) => void;
}

export function DesktopShellSettingsSection({ onFlash }: DesktopShellSettingsSectionProps) {
  const [autostart, setAutostart] = useState(false);
  const [autoBootMt5, setAutoBootMt5] = useState(() => loadAutoBootMt5());
  const [closeToTray, setCloseToTray] = useState(() => loadCloseToTray());
  const [uiScale, setUiScale] = useState(() => loadUiScale());

  useEffect(() => {
    if (mt5Client.isNative()) {
      void mt5Client.getAutostart().then(setAutostart).catch(() => {});
    }
    return subscribeUiScale((next) => setUiScale(next));
  }, []);

  const handleAutostart = async () => {
    const next = !autostart;
    setAutostart(next);
    try {
      await mt5Client.setAutostart(next);
      onFlash(next ? 'Windows startup enabled' : 'Windows startup disabled');
    } catch {
      setAutostart(!next);
    }
  };

  const handleScale = (preset: number) => {
    const applied = applyUiScale(preset, 'user');
    setUiScale(applied);
    onFlash(`Interface scale set to ${formatUiScalePct(applied)}`);
  };

  const isCustomScale = !UI_SCALE_PRESETS.some((p) => Math.round(p * 100) === Math.round(uiScale * 100));

  return (
    <section className="rounded-[6px] border border-line bg-surface">
      <div className="flex items-center gap-1.5 border-b border-line px-3.5 py-2 text-[10px] font-semibold uppercase tracking-[0.08em] text-ink-secondary">
        <Monitor className="h-3.5 w-3.5 text-ink" />
        Windows Desktop Shell · Monochrome Darkroom
      </div>
      <div className="divide-y divide-line-muted">
        <div className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5">
          <div className="min-w-0">
            <div className="text-[11.5px] font-medium text-ink">Interface Scale (WebView Zoom)</div>
            <div className="text-[10px] text-ink-muted">
              Crisp GPU scaling across UI &amp; chart. Shortcut: <span className="font-num text-ink-secondary">Ctrl + / - / 0</span>
              {!isTauriRuntime() ? ' (browser zoom active outside desktop app)' : ''}
            </div>
          </div>
          <div className="flex items-center gap-1 rounded-[4px] border border-line bg-surface-deep p-0.5 font-num text-[10.5px]">
            {UI_SCALE_PRESETS.map((preset) => {
              const active = Math.round(uiScale * 100) === Math.round(preset * 100);
              return (
                <button
                  key={preset}
                  type="button"
                  onClick={() => handleScale(preset)}
                  className={cn(
                    'rounded-[3px] px-2 py-1 font-medium transition-colors cursor-pointer',
                    active ? 'bg-white text-black' : 'text-ink-secondary hover:text-ink',
                  )}
                >
                  {formatUiScalePct(preset)}
                </button>
              );
            })}
            {isCustomScale && (
              <span className="rounded-[3px] bg-white/15 px-2 py-1 font-medium text-ink">
                {formatUiScalePct(uiScale)}
              </span>
            )}
          </div>
        </div>

        <ShellToggleRow
          label="Auto-Boot MT5 When VEXEL Opens"
          detail="Shows startup splash and silently boots your last MT5 account hidden (no taskbar icon)"
          checked={autoBootMt5}
          onChange={() => {
            const next = !autoBootMt5;
            setAutoBootMt5(next);
            saveAutoBootMt5(next);
            onFlash(next ? 'Auto-boot MT5 enabled' : 'Auto-boot MT5 disabled');
          }}
        />
        <ShellToggleRow
          label="Close Button Minimizes to System Tray"
          detail="Clicking X hides VEXEL & keeps MT5/MCP running (use tray icon → Quit VEXEL to exit)"
          checked={closeToTray}
          onChange={() => {
            const next = !closeToTray;
            setCloseToTray(next);
            saveCloseToTray(next);
            void mt5Client.setCloseToTray(next).catch(() => {});
            onFlash(next ? 'Close to tray enabled' : 'Close button will quit VEXEL');
          }}
        />
        <ShellToggleRow
          label="Launch VEXEL on Windows Startup"
          detail="Starts silently in background via HKCU Run registry key"
          checked={autostart}
          onChange={() => void handleAutostart()}
        />
        <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-[10.5px]">
          <div>
            <div className="font-medium text-ink">Managed MT5 Lifecycle</div>
            <div className="text-[10px] text-ink-muted">
              MT5 launched by VEXEL runs hidden (SW_HIDE), bound to a Windows Job Object, and closes when VEXEL exits.
            </div>
          </div>
          <span className="shrink-0 rounded-[3px] border border-line bg-surface-deep px-2 py-0.5 font-num text-[9px] text-bull-bright">
            ACTIVE
          </span>
        </div>
      </div>
    </section>
  );
}

function ShellToggleRow({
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
