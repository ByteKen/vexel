import { useMemo, useState } from 'react';
import { Camera, Check, Copy, Eye, EyeOff, Radio, ShieldCheck, SlidersHorizontal, Sparkles } from 'lucide-react';
import { StatusDot } from '@/components/ui/status-dot';
import { getSymbolSpec } from '@/constants/symbols';
import { agentClient } from '@/lib/bridge/agent-client';
import { captureActiveChartPng } from '@/lib/bridge/chart-snapshot-utils';
import { cn } from '@/lib/utils';
import { useAgentStore } from '@/stores/agent-state';
import { useDrawingStore } from '@/stores/drawing-state';
import { useWorkspaceStore } from '@/stores/workspace-state';
import { GhostScenarioCard } from './ghost-scenario-card';
import { StructureReadoutCard } from './structure-readout-card';

const FEED_CHIPS = [
  { id: 'ohlcv', label: 'Bars' },
  { id: 'ticks', label: 'Quote' },
  { id: 'structure', label: 'Structure' },
  { id: 'drawings', label: 'Drawings' },
  { id: 'account', label: 'Exposure' },
  { id: 'vision', label: 'PNG' },
] as const;

export function AgentDockView() {
  const symbol = useWorkspaceStore((s) => s.symbol);
  const timeframe = useWorkspaceStore((s) => s.timeframe);
  const agentOverlayOn = useWorkspaceStore((s) => s.agentOverlayOn);
  const toggleAgentOverlay = useWorkspaceStore((s) => s.toggleAgentOverlay);
  const ghostVisible = useWorkspaceStore((s) => s.ghostSetupVisible);
  const toggleGhost = useWorkspaceStore((s) => s.toggleGhostSetup);
  const loadTicketPreset = useWorkspaceStore((s) => s.loadTicketPreset);
  const openSettingsModal = useWorkspaceStore((s) => s.openSettingsModal);
  const appendLog = useWorkspaceStore((s) => s.appendBridgeLog);

  const allDrawings = useDrawingStore((s) => s.drawings);
  const context = useAgentStore((s) => s.context);
  const telemetry = useAgentStore((s) => s.telemetry);
  const proposedGhost = useAgentStore((s) => s.proposedGhost);
  const activeSnapshot = useAgentStore((s) => s.snapshotsBySymbol[symbol.toUpperCase()] ?? null);
  const setConfig = useAgentStore((s) => s.setConfig);
  const setLatestSnapshot = useAgentStore((s) => s.setLatestSnapshot);
  const setProposedGhost = useAgentStore((s) => s.setProposedGhost);

  const [copied, setCopied] = useState(false);
  const [snapBusy, setSnapBusy] = useState(false);

  const spec = getSymbolSpec(symbol);
  const pinnedDrawings = useMemo(
    () => allDrawings.filter((d) => d.pinnedToAgent && d.symbol === symbol),
    [allDrawings, symbol],
  );
  const activeCtx = context?.symbol === symbol ? context : null;
  const enabledFeeds = telemetry.config.enabledFeeds;
  const schemaVersion = telemetry.config.schemaVersion ?? 'v2';

  const toggleFeed = (id: string) => {
    const nextFeeds = enabledFeeds.includes(id)
      ? enabledFeeds.filter((f) => f !== id)
      : [...enabledFeeds, id];
    const nextCfg = { ...telemetry.config, enabledFeeds: nextFeeds };
    setConfig(nextCfg);
    void agentClient.updateConfig(nextCfg);
  };

  const toggleSchemaVersion = () => {
    const nextVer = schemaVersion === 'v2' ? 'v1' : 'v2';
    const nextCfg = { ...telemetry.config, schemaVersion: nextVer } as const;
    setConfig(nextCfg);
    void agentClient.updateConfig(nextCfg);
    void agentClient.getContext(symbol, timeframe, enabledFeeds, nextVer).then((snap) => {
      if (snap) useAgentStore.getState().setContext(snap);
    });
  };

  const handleCopyContext = async () => {
    const fresh = (await agentClient.getContext(symbol, timeframe, enabledFeeds, schemaVersion)) ?? context;
    if (!fresh) return;
    try {
      await navigator.clipboard.writeText(JSON.stringify(fresh, null, 2));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleCapturePng = async () => {
    setSnapBusy(true);
    try {
      const shot = captureActiveChartPng();
      if (!shot) return;
      const meta = await agentClient.submitSnapshot(shot);
      if (meta) {
        setLatestSnapshot(meta);
        appendLog('INFO', `Chart PNG snapshot saved (${meta.width}x${meta.height}, ${(meta.bytes / 1024).toFixed(0)} KB)`);
      }
    } finally {
      setSnapBusy(false);
    }
  };

  return (
    <div className="flex h-full flex-col overflow-hidden bg-surface">
      <div className="flex items-center justify-between border-b border-line px-3 py-2">
        <div className="flex items-center gap-1.5">
          <Sparkles className="h-3.5 w-3.5 text-ink" />
          <span className="text-[11.5px] font-semibold text-ink">Market Analyst</span>
          <span className="rounded-[3px] border border-line bg-elevated px-1.5 py-0.5 font-num text-[9px] text-ink-secondary">
            {telemetry.mcpListening ? 'MCP :7420' : 'LOCAL'}
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={toggleAgentOverlay}
            aria-pressed={agentOverlayOn}
            title={agentOverlayOn ? 'Hide agent structure overlay on chart' : 'Show agent structure overlay (PDH/PDL, BOS/CHoCH) on chart'}
            className={cn(
              'inline-flex h-6 items-center gap-1 rounded-[3px] border px-1.5 font-num text-[9.5px] transition-colors cursor-pointer',
              agentOverlayOn
                ? 'border-white/70 bg-white font-medium text-black'
                : 'border-line bg-elevated text-ink-muted hover:border-line-focus hover:text-ink',
            )}
          >
            {agentOverlayOn ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
            <span>Overlay</span>
          </button>
          <button
            type="button"
            onClick={() => openSettingsModal('mcp')}
            title="MCP & Agent Settings"
            className="flex h-6 w-6 items-center justify-center rounded-[3px] text-ink-muted hover:bg-hover hover:text-ink cursor-pointer"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Included Context Feeds */}
      <div className="border-b border-line bg-surface-deep px-3 py-2">
        <div className="mb-1.5 flex items-center justify-between text-[9.5px] uppercase tracking-[0.08em] text-ink-muted">
          <div className="flex items-center gap-1.5">
            <span>Context Feeds</span>
            <button
              type="button"
              onClick={toggleSchemaVersion}
              title="Toggle context schema version (v2 enriched / v1 legacy)"
              className="rounded-[3px] border border-line-focus bg-elevated px-1.5 py-0.25 font-num text-[9px] font-semibold uppercase text-ink hover:bg-hover cursor-pointer"
            >
              {schemaVersion}
            </button>
          </div>
          <span className="font-num text-ink-secondary">
            ~{context?.estimatedTokens ?? telemetry.lastTokens} tok
          </span>
        </div>
        <div className="flex flex-wrap gap-1">
          {FEED_CHIPS.map((chip) => {
            const on = enabledFeeds.includes(chip.id);
            const suffix = chip.id === 'drawings' ? ` (${pinnedDrawings.length})` : '';
            return (
              <button
                key={chip.id}
                type="button"
                onClick={() => toggleFeed(chip.id)}
                className={cn(
                  'rounded-[3px] border px-1.5 py-0.5 font-num text-[9.5px] transition-colors cursor-pointer',
                  on ? 'border-white/60 bg-white text-black font-medium' : 'border-line bg-elevated text-ink-muted hover:text-ink-secondary',
                )}
              >
                {on ? '✓ ' : '+ '}{chip.label}{suffix}
              </button>
            );
          })}
        </div>
      </div>

      {/* Scrollable Live Structure Readout */}
      <div className="flex flex-1 flex-col gap-2.5 overflow-y-auto p-3">
        <StructureReadoutCard spec={spec} timeframe={timeframe} context={activeCtx} />

        <GhostScenarioCard
          ghost={proposedGhost}
          spec={spec}
          ghostVisible={ghostVisible}
          onToggleGhost={toggleGhost}
          onDismiss={() => { setProposedGhost(null); void agentClient.clearGhost(); }}
          onLoadTicket={(g) => loadTicketPreset({ symbol: g.symbol, side: g.side, orderType: g.orderType, entry: g.entry, sl: g.sl, tp: g.tp, lots: g.lots })}
        />

        {activeSnapshot && (
          <div className="overflow-hidden rounded-[4px] border border-line bg-surface-deep">
            <img src={activeSnapshot.dataUrl} alt={`${activeSnapshot.symbol} snapshot`} className="h-[88px] w-full object-cover" />
            <div className="flex items-center justify-between px-2 py-1 font-num text-[9px] text-ink-muted">
              <span>{activeSnapshot.symbol} {activeSnapshot.timeframe} · {activeSnapshot.width}×{activeSnapshot.height}</span>
              <span>{(activeSnapshot.bytes / 1024).toFixed(0)} KB</span>
            </div>
          </div>
        )}
      </div>

      {/* Footer Actions */}
      <div className="flex flex-col gap-1.5 border-t border-line bg-surface-deep p-2.5">
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => void handleCopyContext()}
            className="inline-flex h-[27px] items-center justify-center gap-1 rounded-[4px] border border-line bg-elevated px-2 text-[10px] font-medium text-ink hover:border-line-focus cursor-pointer"
          >
            {copied ? <Check className="h-3 w-3 text-bull-bright" /> : <Copy className="h-3 w-3" />}
            <span>{copied ? 'Copied JSON' : `Copy ${schemaVersion} JSON`}</span>
          </button>
          <button
            type="button"
            disabled={snapBusy}
            onClick={() => void handleCapturePng()}
            className="inline-flex h-[27px] items-center justify-center gap-1 rounded-[4px] border border-line bg-elevated px-2 text-[10px] font-medium text-ink hover:border-line-focus disabled:opacity-50 cursor-pointer"
          >
            <Camera className="h-3 w-3" />
            <span>{snapBusy ? 'Capturing…' : 'Capture PNG'}</span>
          </button>
        </div>
        <div className="flex items-center justify-between font-num text-[9px] text-ink-muted">
          <span className="inline-flex items-center gap-1">
            <ShieldCheck className="h-3 w-3 text-ink-secondary" />
            Read-only · Ghost only
          </span>
          <span className="inline-flex items-center gap-1">
            <StatusDot tone={telemetry.wsListening ? 'bull' : 'muted'} />
            <Radio className="h-2.5 w-2.5" /> {telemetry.wsClients} ws
          </span>
        </div>
      </div>
    </div>
  );
}
