import { useState } from 'react';
import { BellRing, Check, Loader2, Play, Radar, Square, X } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { getSymbolSpec } from '@/constants/symbols';
import { fetchRecentBarsForWatch } from '@/hooks/use-chat-watch-engine';
import {
  formatWatchConditionText,
  formatWatchHeadline,
  resolveBaselineClosedBarTime,
} from '@/lib/chat/chat-watch-utils';
import { formatPrice } from '@/lib/risk/risk-utils';
import { useChatStore } from '@/stores/chat-state';
import { useChatWatchStore } from '@/stores/chat-watch-state';
import { useWorkspaceStore } from '@/stores/workspace-state';
import type { ReactNode } from 'react';
import type { ChatWatchSuggestionRecord } from '@/lib/chat/chat-watch.types';

interface ChatWatchFloatingCardProps {
  requestId: string;
  record: ChatWatchSuggestionRecord;
  pager?: ReactNode;
}

export function ChatWatchReceipt({ record }: { record: ChatWatchSuggestionRecord }) {
  const { watch, status, triggeredPrice } = record;
  if (status === 'pending') return null;

  const spec = getSymbolSpec(watch.symbol);
  const headline = formatWatchHeadline(watch);
  const active = useChatWatchStore((s) => s.activeWatches.some((w) => w.id === watch.id));

  let icon = <X className="h-3 w-3 shrink-0 text-ink-muted" />;
  let prefix = 'Watch dismissed';
  if (status === 'triggered') {
    icon = <BellRing className="h-3 w-3 shrink-0 text-bull-bright" />;
    prefix = triggeredPrice !== undefined
      ? `Watch triggered @ ${formatPrice(triggeredPrice, spec.precision)}`
      : 'Watch triggered';
  } else if (status === 'watching' && active) {
    icon = <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-bull animate-pulse" />;
    prefix = 'Watching';
  } else if (status === 'watching' || status === 'cancelled') {
    icon = <Check className="h-3 w-3 shrink-0 text-ink-muted" />;
    prefix = 'Watch stopped';
  }

  return (
    <div className="my-1 inline-flex max-w-full items-center gap-1.5 rounded-[7px] border border-white/[0.08] bg-elevated px-2.5 py-1.5 text-[11.5px] text-ink-secondary">
      {icon}
      <span className="truncate font-num">
        {prefix} · {headline}
      </span>
    </div>
  );
}

export function ChatWatchFloatingCard({ requestId, record, pager }: ChatWatchFloatingCardProps) {
  const [starting, setStarting] = useState(false);
  const { watch } = record;
  const headline = formatWatchHeadline(watch);

  const handleStart = async () => {
    if (starting) return;
    setStarting(true);
    try {
      const bars = await fetchRecentBarsForWatch(watch.symbol, watch.timeframe);
      const baselineClosedBarTime = resolveBaselineClosedBarTime(bars);
      const threadId = useChatStore.getState().activeThreadId;
      useChatWatchStore.getState().startWatch({
        threadId,
        requestId,
        callId: record.callId,
        watch,
        baselineClosedBarTime,
      });
      useWorkspaceStore.getState().appendBridgeLog('INFO', `Started bar-close watch: ${headline}`);
    } finally {
      setStarting(false);
    }
  };

  const handleDismiss = () => {
    useChatStore.getState().updateWatchSuggestionStatus(requestId, record.callId, 'dismissed');
  };

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5 text-[10.5px] font-medium uppercase tracking-[0.06em] text-ink-muted">
          <Radar className="h-3.5 w-3.5 shrink-0 text-ink-secondary" />
          <span className="truncate">Agent Suggests a Watch</span>
        </div>
        {pager}
      </div>

      <div className="space-y-1.5">
        <p className="m-0 font-num text-[13.5px] font-semibold leading-snug tracking-[-0.01em] text-white">
          {headline}
        </p>
        <p className="m-0 text-[12px] leading-[1.48] text-ink-secondary">
          <span className="text-ink-muted">Plan:</span> {watch.plan}
        </p>
        <p className="m-0 text-[11.5px] leading-[1.45] text-ink-muted">
          Checks each bar at its close, fires once while Tavi is running. When it fires, Tavi notifies you and starts one AI follow-up turn using your connected API key.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2 pt-0.5">
        <button
          type="button"
          disabled={starting}
          onClick={() => void handleStart()}
          className="inline-flex h-[32px] items-center justify-center gap-1.5 rounded-[7px] bg-white px-3.5 text-[12px] font-semibold text-black transition-colors hover:bg-neutral-200 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/60 cursor-pointer"
        >
          {starting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3 w-3 fill-current" />}
          <span>Start watching</span>
        </button>

        <button
          type="button"
          disabled={starting}
          onClick={handleDismiss}
          className="inline-flex h-[32px] items-center justify-center rounded-[7px] px-3 text-[12px] font-medium text-ink-secondary transition-colors hover:bg-white/[0.06] hover:text-white focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/45 cursor-pointer"
        >
          Dismiss
        </button>
      </div>
    </div>
  );
}

export function ChatActiveWatchesBar() {
  const reducedMotion = useReducedMotion();
  const activeWatches = useChatWatchStore((s) => s.activeWatches);
  const cancelWatch = useChatWatchStore((s) => s.cancelWatch);

  return (
    <AnimatePresence initial={false}>
      {activeWatches.length > 0 && (
        <motion.div
          key="active-watches-bar"
          initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 6 }}
          transition={{ duration: reducedMotion ? 0.08 : 0.16, ease: [0.16, 1, 0.3, 1] }}
          className="shrink-0 space-y-1 px-3 pt-1"
        >
          {activeWatches.map((entry) => (
            <div
              key={entry.id}
              title={`Plan: ${entry.watch.plan}`}
              className="flex items-center justify-between gap-2 rounded-[8px] border border-bull/30 bg-[#1a2422]/95 px-2.5 py-1.5 text-[11px] text-ink"
            >
              <span className="flex min-w-0 items-center gap-2">
                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-bull animate-pulse" />
                <span className="truncate font-num">
                  Watching <span className="font-semibold text-accent-bright">{entry.watch.symbol} {entry.watch.timeframe}</span> ·{' '}
                  {formatWatchConditionText(entry.watch)}
                </span>
              </span>
              <button
                type="button"
                onClick={() => cancelWatch(entry.id)}
                className="inline-flex h-[24px] shrink-0 items-center gap-1 rounded-[5px] border border-white/10 bg-white/[0.04] px-2 text-[10.5px] font-medium text-ink-secondary transition-colors hover:border-bear/45 hover:bg-bear/10 hover:text-bear-bright focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-line-focus cursor-pointer"
              >
                <Square className="h-2.5 w-2.5 fill-current" />
                <span>Stop</span>
              </button>
            </div>
          ))}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
