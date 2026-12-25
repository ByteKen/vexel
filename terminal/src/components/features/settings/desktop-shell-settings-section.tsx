import { useEffect, useId, useState } from 'react';
import { Monitor } from 'lucide-react';
import { extractErrorMessage, isTauriRuntime, mt5Client } from '@/lib/bridge/mt5-client';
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
import { detectDesktopOs } from '@/lib/platform';
import { cn } from '@/lib/utils';
import { useAppPermissionsStore } from '@/stores/app-permissions-state';
import { useWorkspaceStore } from '@/stores/workspace-state';
import {
  SETTINGS_FOCUS_RING,
  SettingsSection,
  SettingsSegmentedControl,
} from './settings-primitives';

interface DesktopShellSettingsSectionProps {
  onFlash: (msg: string) => void;
  revision?: number;
  onPrefChange?: (nextAutostart?: boolean) => void;
}

export function DesktopShellSettingsSection({
  onFlash,
  revision = 0,
  onPrefChange,
}: DesktopShellSettingsSectionProps) {
  const [autostart, setAutostart] = useState(false);
  const [autoBootMt5, setAutoBootMt5] = useState(() => loadAutoBootMt5());
  const [closeToTray, setCloseToTray] = useState(() => loadCloseToTray());
  const [uiScale, setUiScale] = useState(() => loadUiScale());
  const fileExportAllowed = useAppPermissionsStore((s) => s.grants.file_export === 'allow');
  const micAllowed = useAppPermissionsStore((s) => s.grants.microphone === 'allow');
  const setAppPermission = useAppPermissionsStore((s) => s.setPermission);

  useEffect(() => {
    setAutoBootMt5(loadAutoBootMt5());
    setCloseToTray(loadCloseToTray());
    setUiScale(loadUiScale());
    if (mt5Client.isNative()) {
      void mt5Client.getAutostart().then(setAutostart).catch(() => {});
    }
    return subscribeUiScale((next) => setUiScale(next));
  }, [revision]);

  const handleAutostart = async () => {
    const next = !autostart;
    setAutostart(next);
    try {
      await mt5Client.setAutostart(next);
      const cur = useWorkspaceStore.getState().mt5Profile;
      useWorkspaceStore.getState().saveMt5Profile({ ...cur, autoStartOnBoot: next });
      onPrefChange?.(next);
      onFlash(next ? 'System startup enabled' : 'System startup disabled');
    } catch (err) {
      setAutostart(!next);
      onFlash(extractErrorMessage(err));
    }
  };

  const os = detectDesktopOs();
  const autostartDetail =
    os === 'macos'
      ? 'Opens Tavi with the boot splash on sign-in via LaunchAgents plist (release builds)'
      : os === 'linux'
        ? 'Opens Tavi with the boot splash on sign-in via XDG autostart entry (release builds)'
        : 'Opens Tavi with the boot splash on sign-in via HKCU Run registry (release builds)';

  const handleScale = (preset: number) => {
    const applied = applyUiScale(preset, 'user');
    setUiScale(applied);
    onFlash(`Interface scale set to ${formatUiScalePct(applied)}`);
  };

  const currentScaleKey = String(Math.round(uiScale * 100));
  const scaleOptions = UI_SCALE_PRESETS.map((preset) => ({
    id: String(Math.round(preset * 100)),
    label: formatUiScalePct(preset),
  }));
  const isCustomScale = !scaleOptions.some((o) => o.id === currentScaleKey);

  return (
    <SettingsSection title="Desktop Shell" icon={<Monitor className="h-3.5 w-3.5 text-ink" />} padded={false}>
      <div className="divide-y divide-line-muted">
        <div className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5">
          <div className="min-w-0 flex-1">
            <div className="text-[11.5px] font-medium text-ink">Interface Scale</div>
            <div className="mt-0.5 text-[10.5px] leading-snug text-ink-muted">
              Shortcut: <span className="font-num text-ink-secondary">Ctrl + / - / 0</span>
              {!isTauriRuntime() ? ' (browser zoom active outside desktop app)' : ''}
            </div>
          </div>
          <SettingsSegmentedControl
            ariaLabel="Interface scale"
            mono
            value={currentScaleKey}
            options={scaleOptions}
            onChange={(key) => handleScale(Number(key) / 100)}
            trailing={
              isCustomScale ? (
                <span className="inline-flex min-h-[24px] items-center rounded-[3px] bg-white/15 px-2 py-0.5 font-medium text-ink">
                  {formatUiScalePct(uiScale)}
                </span>
              ) : null
            }
          />
        </div>

        <ShellToggleRow
          label="Auto-Boot MT5 When Tavi Opens"
          detail="Silently boots your last MT5 account hidden in the background"
          checked={autoBootMt5}
          onChange={() => {
            const next = !autoBootMt5;
            setAutoBootMt5(next);
            saveAutoBootMt5(next);
            onPrefChange?.();
            onFlash(next ? 'Auto-boot MT5 enabled' : 'Auto-boot MT5 disabled');
          }}
        />
        <ShellToggleRow
          label="Close Button Minimizes to System Tray"
          detail="Clicking X hides Tavi & keeps MT5/MCP alive (quit from tray icon)"
          checked={closeToTray}
          onChange={() => {
            const next = !closeToTray;
            setCloseToTray(next);
            saveCloseToTray(next);
            void mt5Client.setCloseToTray(next).catch(() => {});
            onPrefChange?.();
            onFlash(next ? 'Close to tray enabled' : 'Close button will quit Tavi');
          }}
        />
        <ShellToggleRow
          label="Launch Tavi on System Startup"
          detail={autostartDetail}
          checked={autostart}
          onChange={() => void handleAutostart()}
        />
        <ShellToggleRow
          label="Allow File Saving & Export Without Prompt"
          detail="Skip the permission prompt when saving PNG cards, chart snapshots, setups, CSV, or Pine files"
          checked={fileExportAllowed}
          onChange={() => {
            const next = !fileExportAllowed;
            setAppPermission('file_export', next ? 'allow' : 'ask');
            onFlash(next ? 'File saving allowed without prompt' : 'File saving will ask for permission');
          }}
        />
        <ShellToggleRow
          label="Allow AI Chat Microphone Without Prompt"
          detail="Skip the permission prompt when recording offline voice dictation in AI Chat"
          checked={micAllowed}
          onChange={() => {
            const next = !micAllowed;
            setAppPermission('microphone', next ? 'allow' : 'ask');
            onFlash(next ? 'Chat microphone allowed without prompt' : 'Chat microphone will ask for permission');
          }}
        />
      </div>
    </SettingsSection>
  );
}

function ShellToggleRow({
  label, detail, checked, onChange,
}: {
  label: string; detail: string; checked: boolean; onChange: () => void;
}) {
  const labelId = useId();
  const detailId = useId();

  return (
    <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
      <div className="min-w-0 flex-1">
        <div id={labelId} className="text-[11.5px] font-medium text-ink">{label}</div>
        <div id={detailId} className="mt-0.5 text-[10.5px] leading-snug text-ink-muted">{detail}</div>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby={labelId}
        aria-describedby={detailId}
        onClick={onChange}
        className={cn(
          'inline-flex h-[28px] w-[38px] shrink-0 items-center justify-center rounded-full cursor-pointer',
          SETTINGS_FOCUS_RING,
        )}
      >
        <span
          className={cn(
            'relative flex h-[20px] w-[36px] items-center rounded-full border p-[2px] transition-colors',
            checked ? 'border-white bg-white' : 'border-line-focus bg-active',
          )}
        >
          <span
            className={cn(
              'h-[14px] w-[14px] rounded-full transition-transform duration-150',
              checked ? 'translate-x-[16px] bg-black' : 'translate-x-0 bg-ink-secondary',
            )}
          />
        </span>
      </button>
    </div>
  );
}
