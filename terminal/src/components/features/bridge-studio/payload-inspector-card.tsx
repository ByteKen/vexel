import { useEffect, useMemo, useState } from 'react';
import { Camera, Check, Copy, Pause, Play, Send } from 'lucide-react';
import { StatusDot } from '@/components/ui/status-dot';
import { agentClient } from '@/lib/bridge/agent-client';
import { captureActiveChartPng } from '@/lib/bridge/chart-snapshot-utils';
import { cn } from '@/lib/utils';
import { useAgentStore } from '@/stores/agent-state';
import { useWorkspaceStore } from '@/stores/workspace-state';

type InspectorTab = 'json' | 'schema' | 'vision';

const TS_SCHEMA_SNIPPET = `export interface MarketContextSnapshot {
  schema: 'vexel.market_context.v1';
  tsUtc: string;
  symbol: string;
  timeframe: string;
  connected: boolean;
  mt5BridgeRttMs: number;
  executionMode: 'READ_ONLY_GHOST_ONLY';
  estimatedTokens: number;
  buildMs: number;
  quote?: { bid: number; ask: number; mid: number; spreadPips: number; tsMs: number };
  recentBars?: Array<{ time: number; open: number; high: number; low: number; close: number; volume: number }>;
  structure?: {
    bias: 'BULLISH' | 'BEARISH' | 'RANGING';
    session: 'ASIA' | 'LONDON' | 'LDN_NY_OVERLAP' | 'NEW_YORK' | 'ROLLOVER';
    atr14: number; ema21: number; vwapSession: number;
    pdh: number | null; pdl: number | null;
    lastBos: { kind: 'BOS'; direction: 'UP' | 'DOWN'; level: number; time: number } | null;
    lastChoch: { kind: 'CHOCH'; direction: 'UP' | 'DOWN'; level: number; time: number } | null;
    recentSwings: Array<{ kind: 'HIGH' | 'LOW'; time: number; price: number }>;
    sweeps: Array<{ kind: string; level: number; wickExtreme: number; time: number }>;
  };
  pinnedDrawings?: Array<{ id: string; kind: string; label: string; p1: unknown; p2?: unknown }>;
  accountExposure?: { balance: number; equity: number; freeMargin: number; openPositions: number; totalLots: number };
  proposedGhost?: { id: string; side: 'LONG' | 'SHORT'; orderType: string; entry: number; sl: number; tp: number; riskReward: number };
  snapshotAvailable?: boolean;
}`;

export function PayloadInspectorCard({
  enabledFeeds,
  preferredTab,
}: {
  enabledFeeds: string[];
  preferredTab?: InspectorTab;
}) {
  const symbol = useWorkspaceStore((s) => s.symbol);
  const timeframe = useWorkspaceStore((s) => s.timeframe);
  const bridge = useWorkspaceStore((s) => s.bridge);
  const context = useAgentStore((s) => s.context);
  const latestSnapshot = useAgentStore((s) => s.latestSnapshot);
  const setContext = useAgentStore((s) => s.setContext);
  const setLatestSnapshot = useAgentStore((s) => s.setLatestSnapshot);

  const [tab, setTab] = useState<InspectorTab>(preferredTab ?? 'json');
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (preferredTab) setTab(preferredTab);
  }, [preferredTab]);
  const [copied, setCopied] = useState(false);
  const [sentNotice, setSentNotice] = useState(false);
  const [frozenJson, setFrozenJson] = useState<string>('');

  const feedsKey = enabledFeeds.join(',');

  useEffect(() => {
    if (paused || !agentClient.isNative()) return;
    const load = () => {
      void agentClient.getContext(symbol, timeframe, enabledFeeds).then((snap) => {
        if (snap) setContext(snap);
      });
    };
    load();
    const timer = window.setInterval(load, 1500);
    return () => window.clearInterval(timer);
  }, [symbol, timeframe, feedsKey, paused, setContext]);

  const liveJson = useMemo(() => {
    if (context) {
      const display = {
        ...context,
        recentBars: context.recentBars
          ? `[${context.recentBars.length} bars · latest close ${context.recentBars[context.recentBars.length - 1]?.close ?? '—'}]`
          : undefined,
      };
      return JSON.stringify(display, null, 2);
    }
    return JSON.stringify(
      {
        schema: 'vexel.market_context.v1',
        symbol,
        timeframe,
        connected: bridge.connected,
        executionMode: 'READ_ONLY_GHOST_ONLY',
        note: 'Start desktop app & connect MT5 for live Rust structure snapshot.',
      },
      null,
      2,
    );
  }, [context, symbol, timeframe, bridge.connected]);

  const displayedJson = paused && frozenJson ? frozenJson : liveJson;

  const handleCopy = async () => {
    const text = tab === 'schema' ? TS_SCHEMA_SNIPPET : context ? JSON.stringify(context, null, 2) : liveJson;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    } catch {
      // Clipboard blocked
    }
  };

  const handleCapture = async () => {
    const shot = captureActiveChartPng();
    if (shot) {
      const meta = await agentClient.submitSnapshot(shot);
      if (meta) setLatestSnapshot(meta);
    } else {
      const existing = await agentClient.getLatestSnapshot();
      if (existing) setLatestSnapshot(existing);
    }
  };

  return (
    <div className="flex h-full min-h-[460px] flex-col overflow-hidden rounded-[6px] border border-line bg-surface-deep">
      <div className="flex h-[38px] shrink-0 items-center justify-between gap-2 border-b border-line px-2.5">
        <div className="flex items-center gap-1">
          {(
            [
              { id: 'json', label: 'JSON Live' },
              { id: 'schema', label: 'Schema (TS)' },
              { id: 'vision', label: 'Vision Capture' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={cn(
                'rounded-[3px] px-2 py-1 text-[10.5px] font-medium whitespace-nowrap transition-colors cursor-pointer',
                tab === item.id
                  ? 'bg-hover text-ink border border-line-focus'
                  : 'text-ink-muted hover:text-ink-secondary',
              )}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5">
          <span className="hidden xl:inline-flex items-center gap-1 font-num text-[9.5px] text-ink-secondary whitespace-nowrap">
            <StatusDot tone={paused ? 'muted' : bridge.connected ? 'bull' : 'warn'} pulse={!paused && bridge.connected} />
            {paused ? 'PAUSED' : `${symbol} ${timeframe}`}
          </span>
          <button
            type="button"
            onClick={() => {
              if (!paused) setFrozenJson(liveJson);
              setPaused((v) => !v);
            }}
            className="inline-flex h-6 items-center gap-1 rounded-[3px] border border-line bg-elevated px-2 text-[10px] text-ink-secondary hover:text-ink cursor-pointer"
          >
            {paused ? <Play className="h-2.5 w-2.5" /> : <Pause className="h-2.5 w-2.5" />}
            {paused ? 'Resume' : 'Pause'}
          </button>
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="inline-flex h-6 items-center gap-1 rounded-[3px] border border-line bg-elevated px-2 text-[10px] text-ink-secondary hover:text-ink cursor-pointer"
          >
            {copied ? <Check className="h-2.5 w-2.5 text-bull-bright" /> : <Copy className="h-2.5 w-2.5" />}
            {copied ? 'Copied' : 'Copy'}
          </button>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-auto p-3.5 font-num text-[10.5px] leading-[1.55]">
        {tab === 'vision' ? (
          latestSnapshot ? (
            <div className="flex flex-col gap-2.5 font-sans">
              <div className="overflow-hidden rounded-[4px] border border-line bg-black">
                <img src={latestSnapshot.dataUrl} alt="Chart PNG snapshot" className="w-full object-contain" />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-[4px] border border-line bg-surface px-2.5 py-2 font-num text-[9.5px] text-ink-secondary">
                <span>{latestSnapshot.symbol} {latestSnapshot.timeframe} · {latestSnapshot.width}×{latestSnapshot.height}px · {(latestSnapshot.bytes / 1024).toFixed(1)} KB</span>
                <span>{latestSnapshot.capturedAtUtc}</span>
              </div>
              {latestSnapshot.savedPath && (
                <div className="truncate rounded-[4px] border border-line bg-surface px-2.5 py-1.5 font-num text-[9.5px] text-ink-muted" title={latestSnapshot.savedPath}>
                  Saved: {latestSnapshot.savedPath}
                </div>
              )}
            </div>
          ) : (
            <div className="flex h-full flex-col items-center justify-center gap-2.5 rounded-[4px] border border-dashed border-line-focus bg-void/70 p-6 text-center font-sans">
              <div className="text-[12px] font-medium text-ink">Headless Chart PNG Snapshot</div>
              <p className="max-w-xs text-[11px] text-ink-muted">
                Open the live chart in Terminal (snapshots auto-cache on view switch, via Market Analyst → Capture PNG, or MCP <code className="font-num text-[10px]">capture_chart_snapshot</code>).
              </p>
              <button
                type="button"
                onClick={() => void handleCapture()}
                className="inline-flex h-[28px] items-center gap-1.5 rounded-[4px] border border-line bg-elevated px-3 text-[10.5px] font-medium text-ink hover:border-line-focus cursor-pointer"
              >
                <Camera className="h-3 w-3" /> Refresh Cached Snapshot
              </button>
            </div>
          )
        ) : (
          <pre className="m-0 whitespace-pre-wrap break-words text-[#d4d4d4]">
            {tab === 'json' ? displayedJson : TS_SCHEMA_SNIPPET}
          </pre>
        )}
      </div>

      <div className="flex h-[32px] shrink-0 items-center justify-between border-t border-line px-3 font-num text-[9.5px] text-ink-muted">
        <span>
          {sentNotice
            ? 'Broadcasted trigger frame to WS :7421'
            : `~${context?.estimatedTokens ?? 0} tok · ${context ? context.buildMs.toFixed(2) : '0.00'}ms build · Local only`}
        </span>
        <button
          type="button"
          onClick={() => {
            void agentClient.emitTestTrigger(symbol, timeframe);
            setSentNotice(true);
            window.setTimeout(() => setSentNotice(false), 1800);
          }}
          className="inline-flex items-center gap-1 text-ink hover:underline cursor-pointer"
        >
          Send Test Frame <Send className="h-2.5 w-2.5" />
        </button>
      </div>
    </div>
  );
}
