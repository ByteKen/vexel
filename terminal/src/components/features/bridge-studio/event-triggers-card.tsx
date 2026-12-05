import { useMemo, useState } from 'react';
import { Check, Copy, Trash2, Zap } from 'lucide-react';
import { StatusDot } from '@/components/ui/status-dot';
import { cn } from '@/lib/utils';
import { TRIGGER_DEFS } from './stream-config-card';
import type { AgentServerTelemetry, AgentTriggerEvent } from '@/lib/bridge/agent-client';
import type { TriggerFlagKey } from './stream-config-card';

interface EventTriggersCardProps {
  telemetry: AgentServerTelemetry;
  triggers: AgentTriggerEvent[];
  onToggleTrigger: (key: TriggerFlagKey) => void;
  onEmitTestTrigger: () => void;
}

const FILTERS = ['ALL', 'on_bar_close', 'on_bos', 'on_level_touch', 'on_fill', 'on_spread_spike'] as const;

export function EventTriggersCard({
  telemetry,
  triggers,
  onToggleTrigger,
  onEmitTestTrigger,
}: EventTriggersCardProps) {
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>('ALL');
  const [clearedBeforeId, setClearedBeforeId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const visible = useMemo(() => {
    const cutIdx = clearedBeforeId ? triggers.findIndex((t) => t.id === clearedBeforeId) : -1;
    const active = cutIdx >= 0 ? triggers.slice(0, cutIdx) : triggers;
    if (filter === 'ALL') return active.slice(0, 40);
    return active.filter((t) => t.trigger === filter).slice(0, 40);
  }, [triggers, filter, clearedBeforeId]);

  const copyWs = async () => {
    try {
      await navigator.clipboard.writeText(telemetry.wsUrl);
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
          <div className="flex items-center gap-2 font-num text-[10.5px]">
            <StatusDot tone={telemetry.wsListening ? 'bull' : 'warn'} pulse={telemetry.wsListening} />
            <span className="font-sans text-[11px] font-semibold text-ink">WebSocket Stream</span>
            <code className="text-[10px] text-ink-muted">{telemetry.wsUrl}</code>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="rounded-[3px] border border-line bg-surface-deep px-2 py-0.5 font-num text-[9.5px] text-ink-secondary">
              {telemetry.wsClients} {telemetry.wsClients === 1 ? 'client' : 'clients'}
            </span>
            <button
              type="button"
              onClick={() => void copyWs()}
              className="inline-flex h-[24px] items-center gap-1 rounded-[3px] border border-line bg-elevated px-2 text-[9.5px] text-ink-secondary hover:text-ink cursor-pointer"
            >
              {copied ? <Check className="h-2.5 w-2.5 text-bull-bright" /> : <Copy className="h-2.5 w-2.5" />}
              {copied ? 'Copied' : 'Copy'}
            </button>
            <button
              type="button"
              onClick={onEmitTestTrigger}
              className="inline-flex h-[24px] items-center gap-1 rounded-[3px] bg-white px-2.5 text-[9.5px] font-semibold text-black hover:bg-neutral-200 cursor-pointer"
            >
              <Zap className="h-2.5 w-2.5" /> Test Push
            </button>
          </div>
        </div>

        <div className="text-[9.5px] font-semibold uppercase tracking-[0.08em] text-ink-muted">
          Enabled Broadcast Hooks
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5">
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
      </section>

      <section className="rounded-[6px] border border-line bg-surface">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-3.5 py-2">
          <div className="flex flex-wrap items-center gap-1">
            {FILTERS.map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFilter(f)}
                className={cn(
                  'rounded-[3px] border px-2 py-0.5 font-num text-[9.5px] transition-colors cursor-pointer',
                  filter === f
                    ? 'border-white bg-white font-semibold text-black'
                    : 'border-line bg-surface-deep text-ink-muted hover:text-ink-secondary',
                )}
              >
                {f === 'ALL' ? 'All' : f.replace('on_', '')}
              </button>
            ))}
          </div>
          <button
            type="button"
            disabled={visible.length === 0}
            onClick={() => setClearedBeforeId(triggers[0]?.id ?? null)}
            className="inline-flex h-[22px] items-center gap-1 rounded-[3px] border border-line bg-elevated px-2 text-[9.5px] text-ink-muted hover:text-ink disabled:opacity-40 cursor-pointer"
          >
            <Trash2 className="h-2.5 w-2.5" /> Clear
          </button>
        </div>

        <div className="max-h-[320px] divide-y divide-line-muted overflow-y-auto font-num text-[10px]">
          {visible.length === 0 ? (
            <div className="px-4 py-8 text-center font-sans text-[11px] text-ink-muted">
              No matching events yet. Click <span className="text-ink">Test Push</span> or wait for the next live bar close / BOS.
            </div>
          ) : (
            visible.map((ev) => (
              <div key={ev.id} className="flex items-center justify-between gap-3 px-3.5 py-2 hover:bg-hover/40">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="shrink-0 rounded-[2px] border border-line bg-surface-deep px-1.5 py-0.5 text-[9px] text-ink">
                    {ev.trigger}
                  </span>
                  <span className="truncate text-ink-secondary">{ev.summary}</span>
                </div>
                <span className="shrink-0 text-[9.5px] text-ink-muted">{ev.tsUtc.slice(11, 19)} UTC</span>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
