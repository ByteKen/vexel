import { Activity, BarChart3, Command, Search } from 'lucide-react';
import { motion } from 'motion/react';
import { AlertsHeaderButton } from '@/components/features/alerts/alerts-header-button';
import { handleTitlebarMouseDown, MacTrafficLights, WindowControls } from '@/components/shared/window-controls';
import { StatusDot } from '@/components/ui/status-dot';
import { VexelMark } from '@/components/ui/vexel-mark';
import { TIMEFRAMES } from '@/constants/symbols';
import { cn } from '@/lib/utils';
import { useWorkspaceStore } from '@/stores/workspace-state';
import { SymbolPickerView } from './symbol-picker-view';

const TF_SPRING = { type: 'spring' as const, stiffness: 540, damping: 38, mass: 0.55 };

export function TerminalHeader() {
  const symbol = useWorkspaceStore((s) => s.symbol);
  const timeframe = useWorkspaceStore((s) => s.timeframe);
  const showEma = useWorkspaceStore((s) => s.showEma);
  const showVwap = useWorkspaceStore((s) => s.showVwap);
  const showVolume = useWorkspaceStore((s) => s.showVolume);
  const bridge = useWorkspaceStore((s) => s.bridge);
  const setSymbol = useWorkspaceStore((s) => s.setSymbol);
  const setTimeframe = useWorkspaceStore((s) => s.setTimeframe);
  const toggleEma = useWorkspaceStore((s) => s.toggleEma);
  const toggleVwap = useWorkspaceStore((s) => s.toggleVwap);
  const toggleVolume = useWorkspaceStore((s) => s.toggleVolume);
  const setConnectModalOpen = useWorkspaceStore((s) => s.setConnectModalOpen);
  const setCommandPaletteOpen = useWorkspaceStore((s) => s.setCommandPaletteOpen);

  return (
    <header
      onMouseDown={handleTitlebarMouseDown}
      className="flex h-[44px] w-full shrink-0 select-none items-center justify-between gap-2 border-b border-line bg-surface pl-3 pr-0 text-[12px]"
    >
      <div className="flex min-w-0 items-center gap-1.5">
        <MacTrafficLights />
        <div className="flex shrink-0 items-center gap-1.5 pr-1">
          <VexelMark className="h-[17px] w-[17px]" />
          <span className="text-[13px] font-semibold tracking-[0.14em] text-ink whitespace-nowrap">
            VEXEL
          </span>
        </div>

        <Divider />

        <SymbolPickerView symbol={symbol} onSelect={setSymbol} />

        <Divider />

        <nav aria-label="Timeframes" className="flex shrink-0 items-center gap-0.5">
          {TIMEFRAMES.map((tf) => {
            const active = tf.id === timeframe;
            return (
              <button
                key={tf.id}
                type="button"
                onClick={() => setTimeframe(tf.id)}
                className={cn(
                  'relative flex h-[30px] items-center rounded-[4px] px-2.5 font-num text-[12px] font-medium whitespace-nowrap transition-colors cursor-pointer',
                  active ? 'text-accent-bright' : 'text-ink-secondary hover:bg-hover/60 hover:text-ink',
                )}
              >
                {tf.label}
                {active && (
                  <motion.span
                    layoutId="tf-active-bar"
                    transition={TF_SPRING}
                    className="absolute inset-x-1.5 bottom-0 h-[2px] rounded-full bg-accent"
                  />
                )}
              </button>
            );
          })}
        </nav>

        <Divider />

        <div className="hidden lg:flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={toggleEma}
            title="Toggle EMA 21"
            className={cn(
              'flex h-[29px] items-center gap-1.5 rounded-[4px] border px-2.5 text-[11.5px] font-medium whitespace-nowrap transition-colors cursor-pointer',
              showEma
                ? 'border-accent/40 bg-accent/12 text-accent-bright'
                : 'border-transparent text-ink-muted hover:border-line hover:text-ink-secondary',
            )}
          >
            <Activity className="h-3.5 w-3.5" />
            <span>EMA 21</span>
          </button>
          <button
            type="button"
            onClick={toggleVwap}
            title="Toggle Session VWAP"
            className={cn(
              'flex h-[29px] items-center rounded-[4px] border px-2.5 text-[11.5px] font-medium whitespace-nowrap transition-colors cursor-pointer',
              showVwap
                ? 'border-accent-ice/40 bg-accent-ice/12 text-accent-ice'
                : 'border-transparent text-ink-muted hover:border-line hover:text-ink-secondary',
            )}
          >
            VWAP
          </button>
          <button
            type="button"
            onClick={toggleVolume}
            title="Toggle MT5 Volumes Pane"
            className={cn(
              'flex h-[29px] items-center gap-1.5 rounded-[4px] border px-2.5 text-[11.5px] font-medium whitespace-nowrap transition-colors cursor-pointer',
              showVolume
                ? 'border-accent/40 bg-accent/12 text-accent-bright'
                : 'border-transparent text-ink-muted hover:border-line hover:text-ink-secondary',
            )}
          >
            <BarChart3 className="h-3.5 w-3.5" />
            <span>Vol</span>
          </button>
        </div>
      </div>

      <div className="flex h-full shrink-0 items-center gap-1.5">
        <AlertsHeaderButton />
        <button
          type="button"
          onClick={() => setCommandPaletteOpen(true)}
          className="flex h-[30px] items-center gap-2 rounded-[4px] border border-line bg-surface-deep px-3 text-ink-muted transition-colors hover:border-line-focus hover:text-ink-secondary whitespace-nowrap cursor-pointer"
        >
          <Search className="h-3.5 w-3.5" />
          <span className="hidden xl:inline text-[11.5px]">Search symbols, actions…</span>
          <span className="flex items-center gap-0.5 rounded-[3px] border border-line bg-elevated px-1.5 font-num text-[10px] text-ink-secondary">
            <Command className="h-2.5 w-2.5" />K
          </span>
        </button>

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
                'flex h-[30px] items-center gap-1.5 rounded-[4px] border px-2.5 font-num text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer',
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
