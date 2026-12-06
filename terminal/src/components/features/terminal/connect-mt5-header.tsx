import { Download, X } from 'lucide-react';
import { StatusDot } from '@/components/ui/status-dot';
import type { Mt5TerminalInfo } from '@/lib/market/market.types';

export type ConnectModalViewMode = 'picker' | 'add' | 'edit';

interface ConnectMt5HeaderProps {
  viewMode: ConnectModalViewMode;
  showPicker: boolean;
  canGoBack: boolean;
  connected: boolean;
  editingLogin: string;
  activeTerminal?: Mt5TerminalInfo;
  busy: boolean;
  onInstallEa: () => void;
  onClose: () => void;
}

export function ConnectMt5Header({
  viewMode,
  showPicker,
  canGoBack,
  connected,
  editingLogin,
  activeTerminal,
  busy,
  onInstallEa,
  onClose,
}: ConnectMt5HeaderProps) {
  const title =
    viewMode === 'edit' && editingLogin
      ? `Edit #${editingLogin}`
      : viewMode === 'add' && canGoBack
        ? 'Add MT5 Account'
        : connected
          ? 'MetaTrader 5 Accounts'
          : 'Connect MetaTrader 5';

  const subtitle =
    viewMode === 'edit'
      ? 'Update vaulted password, server, or terminal settings before connecting.'
      : showPicker
        ? connected
          ? 'Switch between saved accounts or add a new login anytime.'
          : 'Pick a saved account to reconnect, or add a new MT5 login.'
        : 'MT5 auto-boots hidden on startup and detects demo or live automatically.';

  return (
    <div className="flex items-start justify-between gap-2 border-b border-line px-4 py-3">
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <h2 className="text-[13px] font-semibold text-ink">{title}</h2>
          {activeTerminal && (
            <button
              type="button"
              disabled={busy}
              onClick={onInstallEa}
              title={activeTerminal.executablePath}
              className={`inline-flex items-center gap-1 rounded-[3px] border px-1.5 py-0.5 font-num text-[9px] transition-colors cursor-pointer ${
                activeTerminal.eaInstalled
                  ? 'border-line bg-surface-deep text-ink-secondary hover:border-line-focus hover:text-ink'
                  : 'border-white/40 bg-white font-semibold text-black hover:bg-neutral-200'
              }`}
            >
              {activeTerminal.eaInstalled ? (
                <>
                  <StatusDot tone="bull" /> EA Ready
                </>
              ) : (
                <>
                  <Download className="h-2.5 w-2.5" /> Install EA
                </>
              )}
            </button>
          )}
        </div>
        <p className="mt-0.5 text-[10.5px] text-ink-muted">{subtitle}</p>
      </div>
      <button
        type="button"
        aria-label="Close modal"
        onClick={onClose}
        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[4px] text-ink-muted hover:bg-hover hover:text-ink cursor-pointer"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
