import { useState } from 'react';
import { ExternalLink, Plus } from 'lucide-react';
import { handleTitlebarMouseDown, WindowControls } from '@/components/shared/window-controls';
import { StatusDot } from '@/components/ui/status-dot';
import { VexelMark } from '@/components/ui/vexel-mark';
import { agentClient } from '@/lib/bridge/agent-client';
import { mt5Client } from '@/lib/bridge/mt5-client';
import { cn } from '@/lib/utils';
import { useAgentStore } from '@/stores/agent-state';
import { useDrawingStore } from '@/stores/drawing-state';
import { useWorkspaceStore } from '@/stores/workspace-state';
import { EventTriggersCard } from './event-triggers-card';
import { HotkeysCard } from './hotkeys-card';
import { McpSchemaCard } from './mcp-schema-card';
import { Mt5BridgeControlCard } from './mt5-bridge-control-card';
import { PayloadInspectorCard } from './payload-inspector-card';
import { RiskGuardsCard, RttSparkline } from './risk-guards-card';
import { STREAM_DEFS, StreamConfigCard } from './stream-config-card';
import { findStudioTab, StudioSidebarView } from './studio-sidebar-view';
import { WorkspaceSettingsCard } from './workspace-settings-card';
import type { TriggerFlagKey } from './stream-config-card';
import type { StudioTabId } from './studio-sidebar-view';

export function BridgeStudioScreen() {
  const symbol = useWorkspaceStore((s) => s.symbol);
  const timeframe = useWorkspaceStore((s) => s.timeframe);
  const bridge = useWorkspaceStore((s) => s.bridge);
  const setView = useWorkspaceStore((s) => s.setView);
  const setConnectModalOpen = useWorkspaceStore((s) => s.setConnectModalOpen);
  const pinnedCount = useDrawingStore((s) => s.drawings.filter((d) => d.pinnedToAgent).length);

  const telemetry = useAgentStore((s) => s.telemetry);
  const triggers = useAgentStore((s) => s.triggers);
  const setConfig = useAgentStore((s) => s.setConfig);

  const [activeId, setActiveId] = useState<StudioTabId>('feeds');
  const active = findStudioTab(activeId);
  const enabledFeeds = telemetry.config.enabledFeeds;

  const handleToggleStream = (id: string) => {
    const nextFeeds = enabledFeeds.includes(id)
      ? enabledFeeds.filter((f) => f !== id)
      : [...enabledFeeds, id];
    const next = { ...telemetry.config, enabledFeeds: nextFeeds };
    setConfig(next);
    void agentClient.updateConfig(next);
  };

  const handleToggleTrigger = (key: TriggerFlagKey) => {
    const next = { ...telemetry.config, [key]: !telemetry.config[key] };
    setConfig(next);
    void agentClient.updateConfig(next);
  };

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-void">
      <header
        onMouseDown={handleTitlebarMouseDown}
        className="flex h-[40px] shrink-0 select-none items-center justify-between border-b border-line bg-surface pl-2.5 pr-0 text-[11px]"
      >
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setView('terminal')}
            title={`Return to Terminal (${symbol})`}
            className="flex h-[28px] items-center gap-1.5 rounded-[4px] px-1.5 transition-colors hover:bg-hover cursor-pointer"
          >
            <VexelMark className="h-[15px] w-[15px]" />
            <span className="text-[12px] font-semibold tracking-[0.14em] text-ink">VEXEL</span>
          </button>
          <span className="h-4 w-px bg-line" />
          <span className="text-ink-secondary whitespace-nowrap">Settings &amp; Bridge Studio</span>
        </div>

        <div className="flex h-full items-center gap-2">
          <button
            type="button"
            onClick={() => setConnectModalOpen(true)}
            className="inline-flex h-[26px] items-center gap-1.5 rounded-[4px] border border-line bg-elevated px-2.5 font-num text-[10.5px] text-ink whitespace-nowrap hover:border-line-focus cursor-pointer"
          >
            <StatusDot tone={bridge.connected ? 'bull' : 'warn'} pulse={bridge.connected} />
            {bridge.connected ? `MT5 LIVE · ${bridge.rttMs.toFixed(2)}ms` : 'MT5 OFFLINE'}
          </button>
          <span className="hidden sm:inline-flex h-[26px] items-center gap-1.5 rounded-[4px] border border-line bg-elevated px-2.5 font-num text-[10px] text-ink-secondary whitespace-nowrap">
            <StatusDot tone={telemetry.mcpListening ? 'bull' : 'muted'} />
            MCP :7420 · WS :7421
          </span>
          <WindowControls />
        </div>
      </header>

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <StudioSidebarView activeId={activeId} mt5Connected={bridge.connected} onSelect={setActiveId} />

        <main className="min-w-0 flex-1 overflow-y-auto p-5">
          <div className={cn('mx-auto flex flex-col gap-4', active.infra ? 'max-w-[1260px]' : 'max-w-[920px]')}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h1 className="text-[16px] font-semibold tracking-tight text-ink">{active.label}</h1>
                <p className="mt-0.5 text-[11.5px] text-ink-secondary">{active.subtitle}</p>
              </div>
              {active.infra && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void mt5Client.showMt5Window()}
                    className="inline-flex h-[30px] items-center gap-1.5 rounded-[4px] border border-line bg-elevated px-2.5 text-[11px] font-medium text-ink-secondary hover:border-line-focus hover:text-ink cursor-pointer"
                  >
                    <ExternalLink className="h-3 w-3" /> Show MT5 Window
                  </button>
                  <button
                    type="button"
                    onClick={() => setConnectModalOpen(true)}
                    className="inline-flex h-[30px] items-center gap-1 rounded-[4px] bg-white px-3 text-[11px] font-semibold text-black hover:bg-neutral-200 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" /> Connect Account
                  </button>
                </div>
              )}
            </div>

            {active.infra && (
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <div className="rounded-[6px] border border-line bg-surface px-3.5 py-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[9.5px] font-semibold uppercase tracking-[0.08em] text-ink-muted">BRIDGE RTT</span>
                    <RttSparkline samples={bridge.recentRtts} />
                  </div>
                  <div className="mt-1 font-num text-[20px] font-semibold tracking-tight text-bull-bright">
                    {bridge.rttMs.toFixed(2)} ms
                  </div>
                  <div className="mt-0.5 text-[10px] text-ink-muted">p99: {bridge.p99RttMs.toFixed(2)} ms · {bridge.transport}</div>
                </div>
                <KpiTile label="TICK THROUGHPUT" value={`${bridge.ticksPerSec} /s`} sub={`${telemetry.cachedSeries} series cached in Rust`} />
                <KpiTile label="CONTEXT BUDGET" value={`${telemetry.lastTokens.toLocaleString()} tok`} sub={`${enabledFeeds.length} / ${STREAM_DEFS.length} feeds · ${telemetry.lastBuildMs.toFixed(2)}ms build`} />
                <KpiTile label="AGENT SERVERS" value={telemetry.mcpListening && telemetry.wsListening ? 'ONLINE' : 'LOCAL'} sub={`${telemetry.mcpRequests} MCP req · ${telemetry.wsClients} WS clients`} />
              </div>
            )}

            {active.infra ? (
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                <div className="flex flex-col gap-3 lg:col-span-7">
                  {activeId === 'bridge' && <Mt5BridgeControlCard onOpenConnect={() => setConnectModalOpen(true)} />}
                  {activeId === 'feeds' && (
                    <StreamConfigCard
                      telemetry={telemetry}
                      triggers={triggers}
                      pinnedCount={pinnedCount}
                      onToggleStream={handleToggleStream}
                      onToggleTrigger={handleToggleTrigger}
                      onEmitTestTrigger={() => void agentClient.emitTestTrigger(symbol, timeframe)}
                    />
                  )}
                  {activeId === 'schema' && <McpSchemaCard telemetry={telemetry} />}
                  {activeId === 'triggers' && (
                    <EventTriggersCard
                      telemetry={telemetry}
                      triggers={triggers}
                      onToggleTrigger={handleToggleTrigger}
                      onEmitTestTrigger={() => void agentClient.emitTestTrigger(symbol, timeframe)}
                    />
                  )}
                </div>
                <div className="lg:col-span-5">
                  <PayloadInspectorCard enabledFeeds={enabledFeeds} preferredTab={activeId === 'schema' ? 'schema' : 'json'} />
                </div>
              </div>
            ) : (
              <>
                {activeId === 'guards' && <RiskGuardsCard />}
                {activeId === 'hotkeys' && <HotkeysCard />}
                {activeId === 'workspace' && <WorkspaceSettingsCard />}
              </>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}

function KpiTile({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="rounded-[6px] border border-line bg-surface px-3.5 py-3">
      <div className="text-[9.5px] font-semibold uppercase tracking-[0.08em] text-ink-muted">{label}</div>
      <div className="mt-1 font-num text-[20px] font-semibold tracking-tight text-ink">{value}</div>
      <div className="mt-0.5 text-[10px] text-ink-muted">{sub}</div>
    </div>
  );
}
