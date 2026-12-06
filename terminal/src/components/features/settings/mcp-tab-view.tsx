import { useState } from 'react';
import { Check, Copy, ShieldCheck, Terminal } from 'lucide-react';
import { StatusDot } from '@/components/ui/status-dot';
import { agentClient } from '@/lib/bridge/agent-client';
import { cn } from '@/lib/utils';
import { useAgentStore } from '@/stores/agent-state';

type ClientKind = 'antigravity' | 'standard';

const CLIENT_TABS: { id: ClientKind; label: string; hint: string }[] = [
  { id: 'antigravity', label: 'Antigravity', hint: 'Paste into ~/.gemini/config/mcp_config.json (uses "serverUrl").' },
  { id: 'standard', label: 'Cursor / Claude', hint: 'Standard local Streamable HTTP config (plain http://, no tunnel).' },
];

const WS_TRIGGERS = [
  { id: 'onBarClose', label: 'Candle Close' },
  { id: 'onLevelTouch', label: 'Level Touch' },
  { id: 'onFill', label: 'Order Fill' },
  { id: 'onSpreadSpike', label: 'Spread > 4p' },
  { id: 'onBos', label: 'BOS / CHoCH' },
] as const;

export function McpTabView() {
  const telemetry = useAgentStore((s) => s.telemetry);
  const setConfig = useAgentStore((s) => s.setConfig);
  const [client, setClient] = useState<ClientKind>('antigravity');
  const [copied, setCopied] = useState(false);

  const snippet =
    client === 'antigravity'
      ? JSON.stringify({ mcpServers: { vexel: { serverUrl: telemetry.mcpUrl } } }, null, 2)
      : JSON.stringify({ mcpServers: { vexel: { url: telemetry.mcpUrl } } }, null, 2);

  const activeMeta = CLIENT_TABS.find((t) => t.id === client) ?? CLIENT_TABS[0];

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(snippet);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    } catch {
      // Clipboard unavailable
    }
  };

  const toggleTrigger = (key: (typeof WS_TRIGGERS)[number]['id']) => {
    const next = { ...telemetry.config, [key]: !telemetry.config[key] };
    setConfig(next);
    void agentClient.updateConfig(next);
  };

  return (
    <section className="rounded-[6px] border border-line bg-surface-deep p-3.5">
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-ink-secondary">
          <Terminal className="h-3.5 w-3.5 text-ink" />
          Local MCP Server · v2 Context
        </div>
        <span className="inline-flex items-center gap-1.5 font-num text-[9.5px] text-ink-muted">
          <StatusDot tone={telemetry.mcpListening ? 'bull' : 'muted'} />
          {telemetry.mcpUrl} · {telemetry.mcpRequests} reqs
        </span>
      </div>

      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex rounded-[4px] border border-line bg-surface p-0.5 text-[10px]">
          {CLIENT_TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setClient(t.id)}
              className={cn(
                'rounded-[3px] px-2.5 py-0.5 font-medium transition-colors cursor-pointer',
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
          className="inline-flex h-[25px] items-center gap-1 rounded-[4px] border border-line bg-elevated px-2 text-[10px] font-medium text-ink-secondary hover:border-line-focus hover:text-ink cursor-pointer"
        >
          {copied ? <Check className="h-3 w-3 text-bull-bright" /> : <Copy className="h-3 w-3" />}
          {copied ? 'Copied' : 'Copy Config'}
        </button>
      </div>

      <pre className="m-0 overflow-x-auto rounded-[4px] border border-line bg-surface p-2.5 font-num text-[10px] leading-relaxed text-[#d8d8d8]">
        {snippet}
      </pre>
      <p className="mt-1.5 text-[10px] text-ink-muted">{activeMeta.hint}</p>

      <div className="mt-3 border-t border-line-muted pt-2.5">
        <div className="mb-1.5 flex items-center justify-between text-[9.5px] text-ink-muted">
          <span className="font-semibold uppercase tracking-[0.07em]">WS Push Triggers ({telemetry.wsUrl})</span>
          <span className="font-num">{telemetry.wsClients} clients</span>
        </div>
        <div className="flex flex-wrap gap-1">
          {WS_TRIGGERS.map((t) => {
            const on = telemetry.config[t.id];
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => toggleTrigger(t.id)}
                className={cn(
                  'rounded-[3px] border px-2 py-0.5 text-[10px] font-medium transition-colors cursor-pointer',
                  on ? 'border-white/60 bg-white text-black' : 'border-line bg-surface text-ink-muted hover:text-ink-secondary',
                )}
              >
                {on ? '✓ ' : '○ '}{t.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="mt-2.5 flex items-center gap-1.5 border-t border-line-muted pt-2 text-[9.5px] text-ink-muted">
        <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-ink" />
        <span>Read-only isolation: MCP agents can inspect context &amp; propose Ghost Setups, never execute MT5 orders.</span>
      </div>
    </section>
  );
}
