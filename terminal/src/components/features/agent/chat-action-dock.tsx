import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { parseMessageBlocks } from '@/lib/chat/chat.types';
import { ChatPlanFloatingCard } from './chat-plan-card';
import { ChatScriptFloatingCard } from './chat-script-card';
import { ChatTicketFloatingCard } from './chat-ticket-card';
import { ChatActiveWatchesBar, ChatWatchFloatingCard } from './chat-watch-card';
import type {
  ChatChartPlanRecord,
  ChatMessage,
  ChatTicketSuggestion,
  ChatWatchSuggestionRecord,
} from '@/lib/chat/chat.types';

export type PendingDockItem =
  | { kind: 'plan'; key: string; requestId: string; symbol: string; timeframe: string; record: ChatChartPlanRecord }
  | { kind: 'ticket'; key: string; requestId: string; symbol: string; timeframe: string; record: ChatTicketSuggestion }
  | { kind: 'watch'; key: string; requestId: string; symbol: string; timeframe: string; record: ChatWatchSuggestionRecord }
  | { kind: 'script'; key: string; requestId: string; blockIndex: number; symbol: string; timeframe: string; code: string; unclosed: boolean };

interface ChatActionDockProps {
  messages: readonly ChatMessage[];
  activeSymbol: string;
  activeTimeframe: string;
  streamingRequestId: string | null;
}

const DOCK_SPRING = { type: 'spring' as const, stiffness: 380, damping: 32, mass: 0.8 };

export function collectPendingDockItems(
  messages: readonly ChatMessage[],
  activeSymbol: string,
  activeTimeframe: string,
  streamingRequestId: string | null,
): PendingDockItem[] {
  const items: PendingDockItem[] = [];
  let latestAssistantId: string | null = null;
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    if (messages[i].role === 'assistant') { latestAssistantId = messages[i].id; break; }
  }
  for (const msg of messages) {
    if (msg.role !== 'assistant' || msg.id === streamingRequestId) continue;
    const sym = msg.symbol ?? activeSymbol;
    const tf = msg.timeframe ?? activeTimeframe;
    for (const cp of msg.chartPlans ?? []) {
      if (cp.status === 'pending') {
        items.push({ kind: 'plan', key: `plan:${msg.id}:${cp.callId}`, requestId: msg.id, symbol: sym, timeframe: tf, record: cp });
      }
    }
    for (const ts of msg.ticketSuggestions ?? []) {
      if (ts.status === 'pending') {
        items.push({ kind: 'ticket', key: `ticket:${msg.id}:${ts.callId}`, requestId: msg.id, symbol: sym, timeframe: tf, record: ts });
      }
    }
    for (const ws of msg.watchSuggestions ?? []) {
      if (ws.status === 'pending') {
        items.push({ kind: 'watch', key: `watch:${msg.id}:${ws.callId}`, requestId: msg.id, symbol: sym, timeframe: tf, record: ws });
      }
    }
    if (msg.id === latestAssistantId && !msg.error && msg.content.includes('```')) {
      const blocks = parseMessageBlocks(msg.content);
      blocks.forEach((blk, blockIndex) => {
        if (blk.kind === 'code' && blk.isPine && !msg.scriptStatuses?.[blockIndex]) {
          items.push({
            kind: 'script',
            key: `script:${msg.id}:${blockIndex}`,
            requestId: msg.id,
            blockIndex,
            symbol: sym,
            timeframe: tf,
            code: blk.content,
            unclosed: Boolean(blk.unclosed),
          });
        }
      });
    }
  }
  return items;
}

export function ChatActionDock({
  messages,
  activeSymbol,
  activeTimeframe,
  streamingRequestId,
}: ChatActionDockProps) {
  const reducedMotion = useReducedMotion();
  const items = useMemo(
    () => collectPendingDockItems(messages, activeSymbol, activeTimeframe, streamingRequestId),
    [messages, activeSymbol, activeTimeframe, streamingRequestId],
  );
  const [index, setIndex] = useState(0);

  useEffect(() => {
    setIndex((prev) => (items.length === 0 ? 0 : Math.min(prev, items.length - 1)));
  }, [items.length]);

  const active = items[Math.min(index, Math.max(0, items.length - 1))] ?? null;

  const pager = items.length > 1 ? (
    <div className="flex shrink-0 items-center gap-1 font-num text-[10.5px] text-[#9898a6]">
      <button
        type="button"
        onClick={() => setIndex((i) => (i - 1 + items.length) % items.length)}
        aria-label="Previous pending action"
        className="flex h-5 w-5 items-center justify-center rounded-[5px] text-[#9898a6] transition-colors hover:bg-white/[0.08] hover:text-white focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/45 cursor-pointer"
      >
        <ChevronLeft className="h-3.5 w-3.5" />
      </button>
      <span>{Math.min(index, items.length - 1) + 1}/{items.length}</span>
      <button
        type="button"
        onClick={() => setIndex((i) => (i + 1) % items.length)}
        aria-label="Next pending action"
        className="flex h-5 w-5 items-center justify-center rounded-[5px] text-[#9898a6] transition-colors hover:bg-white/[0.08] hover:text-white focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/45 cursor-pointer"
      >
        <ChevronRight className="h-3.5 w-3.5" />
      </button>
    </div>
  ) : null;

  return (
    <>
      <AnimatePresence initial={false}>
        {active && (
          <motion.div
            key="vexel-action-dock"
            initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 10, scale: 0.985 }}
            transition={reducedMotion ? { duration: 0.12 } : DOCK_SPRING}
            className="relative z-20 shrink-0 px-3 pt-1.5 pb-1"
          >
            <div className="overflow-hidden rounded-[12px] border border-white/[0.12] bg-[#111116]/95 px-4 py-3.5 shadow-[0_14px_38px_rgba(0,0,0,0.68)] backdrop-blur-md">
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={active.key}
                  initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -4 }}
                  transition={{ duration: reducedMotion ? 0.08 : 0.15, ease: [0.16, 1, 0.3, 1] }}
                >
                  {active.kind === 'plan' ? (
                    <ChatPlanFloatingCard
                      requestId={active.requestId}
                      record={active.record}
                      fallbackTimeframe={active.timeframe}
                      pager={pager}
                    />
                  ) : active.kind === 'ticket' ? (
                    <ChatTicketFloatingCard
                      requestId={active.requestId}
                      record={active.record}
                      timeframe={active.timeframe}
                      pager={pager}
                    />
                  ) : active.kind === 'watch' ? (
                    <ChatWatchFloatingCard
                      requestId={active.requestId}
                      record={active.record}
                      pager={pager}
                    />
                  ) : (
                    <ChatScriptFloatingCard
                      requestId={active.requestId}
                      blockIndex={active.blockIndex}
                      code={active.code}
                      symbol={active.symbol}
                      timeframe={active.timeframe}
                      unclosed={active.unclosed}
                      pager={pager}
                    />
                  )}
                </motion.div>
              </AnimatePresence>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      <ChatActiveWatchesBar />
    </>
  );
}
