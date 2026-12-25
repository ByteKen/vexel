import { Search, Share2 } from 'lucide-react';
import { AlertsHeaderButton } from '@/components/features/alerts/alerts-header-button';
import { ReplayHeaderButton } from '@/components/features/replay/replay-header-button';
import { handleTitlebarMouseDown, MacTrafficLights, WindowControls } from '@/components/shared/window-controls';
import { StatusDot } from '@/components/ui/status-dot';
import { TaviMark } from '@/components/ui/tavi-mark';
import { formatShortcut } from '@/lib/platform';
import { cn } from '@/lib/utils';
import { useShareStore } from '@/stores/share-state';
import { useWorkspaceStore } from '@/stores/workspace-state';
import { IndicatorsHeaderButton } from './indicators-header-button';
import { HeaderClockView } from './header-clock-view';
import { TimeframePickerView } from './timeframe-picker-view';

export function TerminalHeader() {
  const timeframe = useWorkspaceStore((s) => s.timeframe);
  const bridge = useWorkspaceStore((s) => s.bridge);
  const setTimeframe = useWorkspaceStore((s) => s.setTimeframe);
  const setConnectModalOpen = useWorkspaceStore((s) => s.setConnectModalOpen);
  const setCommandPaletteOpen = useWorkspaceStore((s) => s.setCommandPaletteOpen);

  return (
    <header
      data-tauri-drag-region
      onMouseDown={handleTitlebarMouseDown}
      className="flex h-[44px] w-full shrink-0 select-none items-center justify-between gap-2 border-b border-line bg-surface pl-3 pr-0 text-[12px]"
    >
      <div className="flex min-w-0 flex-1 items-center gap-1.5">
        <MacTrafficLights />
        <div className="flex shrink-0 items-center gap-1.5 pr-1">
          <TaviMark className="h-[17px] w-[17px]" />
          <span className="text-[13px] font-semibold tracking-[0.14em] text-ink whitespace-nowrap">
            TAVI
          </span>
        </div>

        <Divider />

        <TimeframePickerView timeframe={timeframe} onSelect={setTimeframe} />

        <Divider />

        <IndicatorsHeaderButton />
        <ReplayHeaderButton />
      </div>

      <div className="flex h-full shrink-0 items-center gap-1.5">
        <button
          type="button"
          onClick={() => useShareStore.getState().openShare({ tab: 'chart' })}
          title="Share Studio — Chart snapshots, portable drawings & Monthly Performance card"
          className="inline-flex h-[30px] items-center gap-1.5 rounded-[4px] border border-line bg-surface-deep px-2.5 text-[11.5px] font-medium text-ink-secondary transition-colors hover:border-line-focus hover:bg-elevated hover:text-ink cursor-pointer whitespace-nowrap"
        >
          <Share2 className="h-3.5 w-3.5" />
          <span className="hidden 2xl:inline">Share</span>
        </button>
        <AlertsHeaderButton />
        <button
          type="button"
          onClick={() => setCommandPaletteOpen(true)}
          aria-label={`Search symbols and actions (${formatShortcut('Ctrl+K')})`}
          className="flex h-[30px] items-center gap-2 rounded-[4px] border border-line bg-surface-deep px-3 text-ink-muted transition-colors hover:border-line-focus hover:text-ink-secondary focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-line-focus whitespace-nowrap cursor-pointer"
        >
          <Search className="h-3.5 w-3.5" />
          <span className="hidden xl:inline text-[11.5px]">Search symbols, actions…</span>
          <span className="flex items-center gap-0.5 rounded-[3px] border border-line bg-elevated px-1.5 font-num text-[10px] text-ink-secondary">
            {formatShortcut('Ctrl+K')}
          </span>
        </button>

        <HeaderClockView />

        {(() => {
          const brokerOffline = bridge.connected && Boolean(bridge.supervisorError?.startsWith('Broker offline:'));
          return (
            <button
              type="button"
              onClick={() => setConnectModalOpen(true)}
              title={
                bridge.supervisorError ??
                (bridge.connected
                  ? `Connected to ${bridge.accountLabel} (${bridge.serverName}) — Click to switch account`
                  : 'Configure managed MT5 account & multi-account switcher')
              }
              className={cn(
                'flex h-[30px] items-center gap-1.5 rounded-[4px] border px-2.5 font-num text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-line-focus whitespace-nowrap cursor-pointer',
                bridge.supervisorState === 'ERROR'
                  ? 'border-bear/70 bg-bear/14 text-bear-bright'
                  : brokerOffline
                    ? 'border-amber-500/60 bg-amber-500/12 text-amber-300'
                    : 'border-line bg-elevated text-ink hover:border-line-focus hover:bg-hover',
              )}
            >
              <StatusDot
                tone={
                  bridge.supervisorState === 'ERROR'
                    ? 'bear'
                    : brokerOffline
                      ? 'warn'
                      : bridge.connected
                        ? 'bull'
                        : 'warn'
                }
                pulse={(bridge.connected && !brokerOffline) || bridge.supervisorState === 'WAITING_HANDSHAKE' || bridge.supervisorState === 'UPDATING'}
              />
              <span>
                {brokerOffline
                  ? 'BROKER OFFLINE'
                  : bridge.connected
                    ? 'MT5 LIVE'
                    : bridge.supervisorState === 'ERROR'
                      ? 'MT5 AUTH ERR'
                      : bridge.supervisorState === 'UPDATING'
                        ? 'MT5 UPDATING'
                        : bridge.supervisorState === 'WAITING_HANDSHAKE'
                          ? 'MT5 BOOTING'
                          : bridge.supervisorState === 'RECONNECTING'
                            ? 'MT5 RETRY'
                            : 'CONNECT MT5'}
              </span>
              {bridge.connected && !brokerOffline && (
                <>
                  <span className="text-ink-muted">·</span>
                  <span className="text-ink-secondary">{bridge.rttMs.toFixed(1)}ms</span>
                </>
              )}
            </button>
          );
        })()}

        <WindowControls />
      </div>
    </header>
  );
}

function Divider() {
  return <span aria-hidden="true" className="mx-0.5 h-4 w-px shrink-0 bg-line" />;
}
