import { useState } from 'react';
import { Check, Copy, ShieldCheck, Zap } from 'lucide-react';
import { StatusDot } from '@/components/ui/status-dot';
import { cn } from '@/lib/utils';
import type { AgentServerTelemetry, AgentTriggerEvent } from '@/lib/bridge/agent-client';

export interface StreamToggleDef {
  id: string;
  title: string;
  detail: string;
  badge: string;
  defaultOn: boolean;
}

export const STREAM_DEFS: StreamToggleDef[] = [
  { id: 'ohlcv', title: 'Multi-Timeframe OHLCV Buffer', detail: 'Rolling normalized candlestick bars (last 60 in snapshot)', badge: 'CopyRates', defaultOn: true },
  { id: 'ticks', title: 'Live Tick & Spread Telemetry', detail: 'Bid/ask quote stream, live spread pips', badge: 'Live IPC', defaultOn: true },
  { id: 'drawings', title: 'User Drawings & Annotations', detail: 'Order blocks, FVGs, trendlines, Fib levels, labels', badge: 'Pinned only', defaultOn: true },
  { id: 'structure', title: 'Derived Market Structure Engine', detail: 'Swings, BOS, CHoCH, ATR-14, EMA-21, VWAP, PDH/PDL, sweeps', badge: 'Rust core', defaultOn: true },
  { id: 'account', title: 'MT5 Account & Position State', detail: 'Balance, equity, open tickets, total lots', badge: 'Read-only', defaultOn: true },
  { id: 'vision', title: 'Annotated Chart Snapshot (PNG)', detail: 'On-demand GPU canvas + drawings PNG capture', badge: 'MCP tool', defaultOn: true },
];

export const TRIGGER_DEFS = [
  { id: 'onBarClose', label: 'On Candle Close' },
  { id: 'onLevelTouch', label: 'On Pinned Level Touch' },
  { id: 'onFill', label: 'On Order Fill' },
  { id: 'onSpreadSpike', label: 'On Spread Spike > 4p' },
  { id: 'onBos', label: 'On BOS / CHoCH Detected' },
] as const;

export type TriggerFlagKey = (typeof TRIGGER_DEFS)[number]['id'];

interface StreamConfigCardProps {
  telemetry: AgentServerTelemetry;
  triggers: AgentTriggerEvent[];
  pinnedCount: number;
  onToggleStream: (id: string) => void;
  onToggleTrigger: (key: TriggerFlagKey) => void;
  onEmitTestTrigger: () => void;
}

export function StreamConfigCard({
  telemetry,
  triggers,
  pinnedCount,
  onToggleStream,
  onToggleTrigger,
  onEmitTestTrigger,
}: StreamConfigCardProps) {
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);
  const enabledFeeds = telemetry.config.enabledFeeds;

  const copyUrl = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedUrl(url);
      window.setTimeout(() => setCopiedUrl(null), 1400);
    } catch {
      // Clipboard blocked
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <section className="rounded-[6px] border border-line bg-surface">
        <div className="flex items-center justify-between border-b border-line px-3.5 py-2.5">
          <span className="text-[10px] font-semibold uppercase tracking-[0.08em] text-ink-secondary">
            Price Action &amp; Context Streams
          </span>
          <span className="font-num text-[10px] text-ink-muted">
            {enabledFeeds.length} / {STREAM_DEFS.length} ACTIVE
          </span>
        </div>
        <div className="divide-y divide-line-muted">
          {STREAM_DEFS.map((item) => {
            const on = enabledFeeds.includes(item.id);
            const badge = item.id === 'drawings' ? `Pinned (${pinnedCount})` : item.badge;
            return (
              <div key={item.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                <div className="min-w-0">
                  <div className="text-[11.5px] font-medium text-ink">{item.title}</div>
                  <div className="text-[10.5px] text-ink-muted">{item.detail}</div>
                </div>
                <div className="flex shrink-0 items-center gap-2.5">
                  <span className="hidden sm:inline rounded-[3px] border border-line bg-surface-deep px-1.5 py-0.5 font-num text-[9.5px] text-ink-secondary">
                    {badge}
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={on}
                    onClick={() => onToggleStream(item.id)}
                    className={cn(
                      'relative h-[18px] w-[32px] rounded-full transition-colors cursor-pointer',
                      on ? 'bg-white' : 'bg-[#2a2a2a]',
                    )}
                  >
                    <span
                      className={cn(
                        'absolute top-[2px] h-[14px] w-[14px] rounded-full transition-all',
                        on ? 'left-[16px] bg-black' : 'left-[2px] bg-[#8e8e8e]',
                      )}
                    />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <section className="rounded-[6px] border border-line bg-surface p-3.5">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-[10px] font-semibold uppercase tracking-[0.08em] text-ink-secondary">
            Push Event Triggers (Broadcast to WS :7421)
          </span>
          <button
            type="button"
            onClick={onEmitTestTrigger}
            className="inline-flex items-center gap-1 rounded-[3px] border border-line bg-elevated px-2 py-0.5 font-num text-[9.5px] text-ink-secondary hover:border-line-focus hover:text-ink cursor-pointer"
          >
            <Zap className="h-2.5 w-2.5" /> Test Push
          </button>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {TRIGGER_DEFS.map((t) => {
            const on = telemetry.config[t.id];
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => onToggleTrigger(t.id)}
                className={cn(
                  'rounded-[4px] border px-2.5 py-1 text-[10.5px] font-medium transition-colors cursor-pointer',
                  on
                    ? 'border-white/60 bg-white text-black'
                    : 'border-line bg-surface-deep text-ink-muted hover:text-ink-secondary',
                )}
              >
                {on ? '✓ ' : '○ '}
                {t.label}
              </button>
            );
          })}
        </div>

        {triggers.length > 0 && (
          <div className="mt-2.5 max-h-[112px] overflow-y-auto rounded-[4px] border border-line bg-surface-deep divide-y divide-line-muted font-num text-[9.5px]">
            {triggers.slice(0, 8).map((ev) => (
              <div key={ev.id} className="flex items-center justify-between gap-2 px-2.5 py-1.5">
                <span className="truncate text-ink-secondary">
                  <span className="text-ink">[{ev.trigger}]</span> {ev.summary}
                </span>
                <span className="shrink-0 text-ink-muted">{ev.tsUtc.slice(11, 19)}</span>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="rounded-[6px] border border-line bg-surface p-3.5">
        <div className="mb-2 text-[10px] font-semibold uppercase tracking-[0.08em] text-ink-secondary">
          Live Local Agent Endpoints (127.0.0.1 Only)
        </div>
        <div className="flex flex-col gap-2 font-num text-[10.5px]">
          <EndpointRow
            listening={telemetry.mcpListening}
            name="Local MCP Server (JSON-RPC 2.0)"
            url={telemetry.mcpUrl}
            meta={`${telemetry.mcpRequests} reqs`}
            perm="READ-ONLY"
            copied={copiedUrl === telemetry.mcpUrl}
            onCopy={() => void copyUrl(telemetry.mcpUrl)}
          />
          <EndpointRow
            listening={telemetry.wsListening}
            name="WebSocket Context & Trigger Stream"
            url={telemetry.wsUrl}
            meta={`${telemetry.wsClients} clients`}
            perm="PROPOSE GHOST"
            copied={copiedUrl === telemetry.wsUrl}
            onCopy={() => void copyUrl(telemetry.wsUrl)}
          />
        </div>
        <div className="mt-2.5 flex flex-col gap-1 border-t border-line-muted pt-2 text-[10px] text-ink-muted">
          <div className="flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-ink" />
            <span>
              Tools: <code className="font-num text-[9.5px]">get_market_context</code>,{' '}
              <code className="font-num text-[9.5px]">get_pinned_drawings</code>,{' '}
              <code className="font-num text-[9.5px]">capture_chart_snapshot</code>,{' '}
              <code className="font-num text-[9.5px]">propose_ghost_setup</code> (no live order execution).
            </span>
          </div>
          <div className="text-[9.5px] text-ink-muted/85">
            Use <code className="font-num">http://127.0.0.1:7420/mcp</code> in local MCP apps (Antigravity, Claude Desktop, Cursor, Gemini CLI). Cloud web connectors (Gemini/ChatGPT web) cannot reach <code className="font-num">127.0.0.1</code> directly — expose it through a public <code className="font-num">https://</code> tunnel first.
          </div>
        </div>
      </section>
    </div>
  );
}

function EndpointRow({
  listening, name, url, meta, perm, copied, onCopy,
}: {
  listening: boolean; name: string; url: string; meta: string; perm: string; copied: boolean; onCopy: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-[4px] border border-line bg-surface-deep px-2.5 py-2">
      <div className="flex min-w-0 items-center gap-2">
        <StatusDot tone={listening ? 'bull' : 'warn'} pulse={listening} />
        <span className="font-sans text-[11px] font-medium text-ink">{name}</span>
        <span className="truncate text-[10px] text-ink-muted">{url}</span>
      </div>
      <div className="flex items-center gap-2">
        <span className="text-[9.5px] text-ink-muted">{meta}</span>
        <button
          type="button"
          onClick={onCopy}
          title="Copy endpoint URL"
          className="flex h-5 w-5 items-center justify-center rounded-[3px] border border-line bg-elevated text-ink-secondary hover:text-ink cursor-pointer"
        >
          {copied ? <Check className="h-2.5 w-2.5 text-bull-bright" /> : <Copy className="h-2.5 w-2.5" />}
        </button>
        <span className="rounded-[3px] border border-line-focus bg-elevated px-1.5 py-0.5 text-[9px] font-semibold text-ink">
          {perm}
        </span>
      </div>
    </div>
  );
}
