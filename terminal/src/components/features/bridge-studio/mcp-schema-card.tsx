import { useState } from 'react';
import { Check, Copy, ShieldCheck, Terminal } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { AgentServerTelemetry } from '@/lib/bridge/agent-client';

type ClientKind = 'antigravity' | 'standard' | 'gemini-web';

const CLIENT_TABS: { id: ClientKind; label: string; hint: string }[] = [
  { id: 'antigravity', label: 'Antigravity', hint: 'Paste into ~/.gemini/config/mcp_config.json (uses "serverUrl").' },
  { id: 'standard', label: 'Cursor / Claude', hint: 'Standard local Streamable HTTP config (plain http://, no tunnel).' },
  { id: 'gemini-web', label: 'Gemini Web (HTTPS)', hint: 'Cloud connectors cannot reach 127.0.0.1 — run a quick tunnel first.' },
];

const MCP_TOOLS = [
  { name: 'get_market_context', perm: 'READ-ONLY', args: 'symbol?, timeframe?, feeds?[]', desc: 'Returns live vexel.market_context.v1 JSON: quote, OHLCV bars, BOS/CHoCH, swings, sweeps, ATR-14, VWAP, sessions, pinned drawings, and exposure.' },
  { name: 'get_pinned_drawings', perm: 'READ-ONLY', args: 'symbol?', desc: 'Returns only user drawings explicitly pinned to the agent (order blocks, FVGs, trendlines, Fibs, levels).' },
  { name: 'capture_chart_snapshot', perm: 'READ-ONLY', args: 'symbol?', desc: 'Captures an annotated PNG screenshot of the active VEXEL chart canvas (candles, indicators, drawings).' },
  { name: 'propose_ghost_setup', perm: 'NON-EXECUTING', args: 'symbol, side, entry, sl, tp, order_type?, lots?, rationale?', desc: 'Plots a dashed Ghost Setup on the chart for human review & 1-click ticket pre-fill. Never sends an MT5 order.' },
] as const;

export function McpSchemaCard({ telemetry }: { telemetry: AgentServerTelemetry }) {
  const [client, setClient] = useState<ClientKind>('antigravity');
  const [copied, setCopied] = useState(false);

  const snippet =
    client === 'antigravity'
      ? JSON.stringify({ mcpServers: { vexel: { serverUrl: telemetry.mcpUrl } } }, null, 2)
      : client === 'standard'
        ? JSON.stringify({ mcpServers: { vexel: { url: telemetry.mcpUrl } } }, null, 2)
        : `winget install Cloudflare.cloudflared\ncloudflared tunnel --url http://127.0.0.1:7420\n# Paste https://<random>.trycloudflare.com/mcp into Gemini Connectors`;

  const activeMeta = CLIENT_TABS.find((t) => t.id === client) ?? CLIENT_TABS[0];

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(snippet);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    } catch {
      // Clipboard blocked
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <section className="rounded-[6px] border border-line bg-surface p-3.5">
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-ink-secondary">
            <Terminal className="h-3.5 w-3.5 text-ink" />
            Quick Client Setup · Streamable HTTP
          </div>
          <span className="font-num text-[9.5px] text-ink-muted">
            JSON-RPC 2.0 · {telemetry.mcpRequests} reqs handled
          </span>
        </div>

        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex rounded-[4px] border border-line bg-surface-deep p-0.5 text-[10px]">
            {CLIENT_TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setClient(t.id)}
                className={cn(
                  'rounded-[3px] px-2.5 py-1 font-medium transition-colors cursor-pointer',
                  client === t.id ? 'bg-white text-black' : 'text-ink-secondary hover:text-ink',
                )}
              >
                {t.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="inline-flex h-[26px] items-center gap-1 rounded-[4px] border border-line bg-elevated px-2.5 text-[10px] font-medium text-ink-secondary hover:border-line-focus hover:text-ink cursor-pointer"
          >
            {copied ? <Check className="h-3 w-3 text-bull-bright" /> : <Copy className="h-3 w-3" />}
            {copied ? 'Copied' : 'Copy Snippet'}
          </button>
        </div>

        <pre className="m-0 overflow-x-auto rounded-[4px] border border-line bg-surface-deep p-3 font-num text-[10.5px] leading-relaxed text-[#d8d8d8]">
          {snippet}
        </pre>
        <p className="mt-2 text-[10px] text-ink-muted">
          {activeMeta.hint}{' '}
          {client === 'gemini-web' && 'Note: local endpoint has no Bearer auth — stop the quick tunnel when done.'}
        </p>
      </section>

      <section className="rounded-[6px] border border-line bg-surface">
        <div className="flex items-center justify-between border-b border-line px-3.5 py-2.5">
          <span className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-ink-secondary">
            <ShieldCheck className="h-3.5 w-3.5 text-ink" />
            Exposed MCP Tools (4 · Read-Only Isolation)
          </span>
          <span className="font-num text-[9.5px] text-ink-muted">2025-06-18 / 2025-03-26 / 2024-11-05</span>
        </div>
        <div className="divide-y divide-line-muted">
          {MCP_TOOLS.map((tool) => (
            <div key={tool.name} className="flex flex-col gap-1 px-3.5 py-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <code className="font-num text-[11px] font-semibold text-ink">{tool.name}</code>
                <span className="rounded-[3px] border border-line bg-surface-deep px-1.5 py-0.5 font-num text-[8.5px] font-semibold text-ink-secondary">
                  {tool.perm}
                </span>
              </div>
              <p className="text-[10.5px] leading-snug text-ink-secondary">{tool.desc}</p>
              <span className="font-num text-[9.5px] text-ink-muted">params: ({tool.args})</span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
