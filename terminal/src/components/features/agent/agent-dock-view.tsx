import { useMemo, useState } from 'react';
import { Camera, Check, Copy, Radio, ShieldCheck, SlidersHorizontal, Sparkles } from 'lucide-react';
import { StatusDot } from '@/components/ui/status-dot';
import { getSymbolSpec } from '@/constants/symbols';
import { agentClient } from '@/lib/bridge/agent-client';
import { captureActiveChartPng } from '@/lib/bridge/chart-snapshot-utils';
import { tickBus } from '@/lib/market/tick-bus';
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
  const ghostVisible = useWorkspaceStore((s) => s.ghostSetupVisible);
  const toggleGhost = useWorkspaceStore((s) => s.toggleGhostSetup);
  const loadTicketPreset = useWorkspaceStore((s) => s.loadTicketPreset);
  const setView = useWorkspaceStore((s) => s.setView);
  const appendLog = useWorkspaceStore((s) => s.appendBridgeLog);

  const allDrawings = useDrawingStore((s) => s.drawings);
  const context = useAgentStore((s) => s.context);
  const telemetry = useAgentStore((s) => s.telemetry);
  const proposedGhost = useAgentStore((s) => s.proposedGhost);
  const latestSnapshot = useAgentStore((s) => s.latestSnapshot);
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
  const st = context?.symbol === symbol ? (context.structure ?? null) : null;
  const enabledFeeds = telemetry.config.enabledFeeds;
  const liveQuote = tickBus.getLatest(symbol);

  const toggleFeed = (id: string) => {
    const nextFeeds = enabledFeeds.includes(id)
      ? enabledFeeds.filter((f) => f !== id)
      : [...enabledFeeds, id];
    const nextCfg = { ...telemetry.config, enabledFeeds: nextFeeds };
    setConfig(nextCfg);
    void agentClient.updateConfig(nextCfg);
  };

  const handleCopyContext = async () => {
    const fresh = (await agentClient.getContext(symbol, timeframe, enabledFeeds)) ?? context;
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

  const handleDraftGhost = async () => {
    if (!st || st.barCount === 0) return;
    const mid = liveQuote?.mid || st.ema21;
    if (mid <= 0) return;
    const atr = Math.max(st.atr14, spec.pipSize * 15);
    const isShort = st.bias === 'BEARISH';
    const side = isShort ? 'SHORT' : 'LONG';
    const entry = Number((isShort ? mid + atr * 0.45 : mid - atr * 0.45).toFixed(spec.precision));
    const sl = Number((isShort ? entry + atr * 1.25 : entry - atr * 1.25).toFixed(spec.precision));
    const tp = Number((isShort ? entry - atr * 2.5 : entry + atr * 2.5).toFixed(spec.precision));
    const rationale = `${st.bias} ${st.session.replace(/_/g, ' ')} pullback · ATR-14 ${st.atr14.toFixed(spec.precision)} · EMA-21 ${st.ema21.toFixed(spec.precision)}`;
    const prop = await agentClient.proposeGhost({
      symbol, side, orderType: 'LIMIT', entry, sl, tp, lots: 0.25, rationale, source: 'structure-engine',
    });
    setProposedGhost(prop);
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
        <button
          type="button"
          onClick={() => setView('bridge-studio')}
          title="Open Bridge & Agent Data Studio"
          className="flex h-6 w-6 items-center justify-center rounded-[3px] text-ink-muted hover:bg-hover hover:text-ink cursor-pointer"
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Included Context Feeds */}
      <div className="border-b border-line bg-surface-deep px-3 py-2">
        <div className="mb-1.5 flex items-center justify-between text-[9.5px] uppercase tracking-[0.08em] text-ink-muted">
          <span>Context Feeds · v1</span>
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
        <StructureReadoutCard spec={spec} timeframe={timeframe} structure={st} />

        <GhostScenarioCard
          ghost={proposedGhost}
          spec={spec}
          canDraft={Boolean(st && st.barCount > 0)}
          ghostVisible={ghostVisible}
          onToggleGhost={toggleGhost}
          onDraftFromStructure={() => void handleDraftGhost()}
          onDismiss={() => { setProposedGhost(null); void agentClient.clearGhost(); }}
          onLoadTicket={(g) => loadTicketPreset({ symbol: g.symbol, side: g.side, orderType: g.orderType, entry: g.entry, sl: g.sl, tp: g.tp, lots: g.lots })}
        />

        {latestSnapshot && (
          <div className="overflow-hidden rounded-[4px] border border-line bg-surface-deep">
            <img src={latestSnapshot.dataUrl} alt={`${latestSnapshot.symbol} snapshot`} className="h-[88px] w-full object-cover" />
            <div className="flex items-center justify-between px-2 py-1 font-num text-[9px] text-ink-muted">
              <span>{latestSnapshot.symbol} {latestSnapshot.timeframe} · {latestSnapshot.width}×{latestSnapshot.height}</span>
              <span>{(latestSnapshot.bytes / 1024).toFixed(0)} KB</span>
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
            <span>{copied ? 'Copied JSON' : 'Copy v1 JSON'}</span>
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
