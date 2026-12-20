import { useEffect, useRef, useState } from 'react';
import { Check, Circle, Copy, ShieldCheck, Terminal } from 'lucide-react';
import { StatusDot } from '@/components/ui/status-dot';
import { agentClient } from '@/lib/bridge/agent-client';
import { cn } from '@/lib/utils';
import { useAgentStore } from '@/stores/agent-state';
import {
  SETTINGS_FOCUS_RING,
  SettingsSection,
  SettingsSegmentedControl,
} from './settings-primitives';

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
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => () => {
    if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
  }, []);

  const snippet =
    client === 'antigravity'
      ? JSON.stringify({ mcpServers: { vexel: { serverUrl: telemetry.mcpUrl } } }, null, 2)
      : JSON.stringify({ mcpServers: { vexel: { url: telemetry.mcpUrl } } }, null, 2);

  const activeMeta = CLIENT_TABS.find((t) => t.id === client) ?? CLIENT_TABS[0];

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(snippet);
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
      setCopied(true);
      copyTimerRef.current = window.setTimeout(() => {
        copyTimerRef.current = null;
        setCopied(false);
      }, 1500);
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
    <SettingsSection
      title="Local MCP Server · v2 Context"
      icon={<Terminal className="h-3.5 w-3.5 text-ink" />}
      trailing={
        <span className="inline-flex items-center gap-1.5 font-num text-[10px] text-ink-muted">
          <StatusDot tone={telemetry.mcpListening ? 'bull' : 'muted'} />
          {telemetry.mcpUrl} · {telemetry.mcpRequests} reqs
        </span>
      }
    >
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <SettingsSegmentedControl
          ariaLabel="MCP client format"
          value={client}
          onChange={setClient}
          options={CLIENT_TABS.map(({ id, label }) => ({ id, label }))}
        />
        <button
          type="button"
          onClick={() => void handleCopy()}
          className={cn(
            'inline-flex h-[28px] items-center gap-1.5 rounded-[4px] border border-line bg-elevated px-2.5 text-[10.5px] font-medium text-ink-secondary transition-colors hover:border-line-focus hover:text-ink cursor-pointer',
            SETTINGS_FOCUS_RING,
          )}
        >
          {copied ? <Check className="h-3 w-3 text-bull-bright" /> : <Copy className="h-3 w-3" />}
          <span>{copied ? 'Copied' : 'Copy Config'}</span>
        </button>
      </div>

      <pre className="m-0 overflow-x-auto rounded-[5px] border border-line bg-surface p-2.5 font-num text-[10.5px] leading-relaxed text-ink">
        {snippet}
      </pre>
      <p className="mt-1.5 text-[10.5px] text-ink-muted">{activeMeta.hint}</p>

      <div className="mt-3.5 border-t border-line-muted pt-3">
        <div className="mb-2 flex items-center justify-between text-[10px] text-ink-muted">
          <span className="font-semibold uppercase tracking-[0.07em] text-ink-secondary">
            WS Push Triggers ({telemetry.wsUrl})
          </span>
          <span className="font-num">{telemetry.wsClients} clients</span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {WS_TRIGGERS.map((t) => {
            const on = telemetry.config[t.id];
            return (
              <button
                key={t.id}
                type="button"
                aria-pressed={on}
                onClick={() => toggleTrigger(t.id)}
                className={cn(
                  'inline-flex min-h-[26px] items-center gap-1 rounded-[4px] border px-2.5 py-0.5 text-[10.5px] font-medium transition-colors cursor-pointer',
                  SETTINGS_FOCUS_RING,
                  on
                    ? 'border-white/70 bg-white text-black'
                    : 'border-line bg-surface text-ink-secondary hover:border-line-focus hover:text-ink',
                )}
              >
                {on ? <Check className="h-3 w-3 shrink-0" /> : <Circle className="h-2.5 w-2.5 shrink-0 opacity-60" />}
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="mt-3 flex items-center gap-1.5 border-t border-line-muted pt-2.5 text-[10.5px] text-ink-muted">
        <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-ink" />
        <span>Read-only isolation: MCP agents inspect context &amp; stage visual previews, never execute live MT5 orders.</span>
      </div>
    </SettingsSection>
  );
}
