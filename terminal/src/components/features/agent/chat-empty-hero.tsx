import { Activity, ArrowRight, Code2, Crosshair, Layers, MessageSquare } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { VexelMark } from '@/components/ui/vexel-mark';
import { formatThreadRelativeTime } from '@/lib/chat/chat-threads-storage';
import { CHAT_QUICK_PROMPTS } from '@/lib/chat/chat.types';
import type { ReactNode } from 'react';
import type { ChatThread } from '@/lib/chat/chat-threads-storage';

interface ChatEmptyHeroProps {
  symbol: string;
  timeframe: string;
  needsKey: boolean;
  streaming: boolean;
  composer: ReactNode;
  latestThread?: ChatThread | null;
  historyTrigger?: ReactNode;
  onQuickPrompt: (prompt: string) => void;
  onResumeLatest?: () => void;
}

const PROMPT_ICONS = {
  'analyze-chart': Activity,
  'trade-ideas': Crosshair,
  'mark-levels': Layers,
  'pine-script': Code2,
} as const;

export function ChatEmptyHero({
  symbol,
  timeframe,
  needsKey,
  streaming,
  composer,
  latestThread,
  historyTrigger,
  onQuickPrompt,
  onResumeLatest,
}: ChatEmptyHeroProps) {
  const reducedMotion = useReducedMotion();
  const latestRel = latestThread ? formatThreadRelativeTime(latestThread.updatedAtUtc) : '';

  return (
    <div className="flex min-h-0 flex-1 flex-col items-center overflow-y-auto px-4 pb-4 pt-8">
      <div className="my-auto flex w-full max-w-[440px] flex-col items-center">
        <motion.div
          initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
          className="flex flex-col items-center text-center"
        >
          <VexelMark className="h-7 w-7 opacity-95" />
          <h2 className="mt-3 m-0 text-[19px] font-semibold tracking-[-0.025em] text-white">
            What are we analyzing?
          </h2>
          <span className="mt-1.5 rounded-full border border-white/[0.08] bg-white/[0.03] px-2.5 py-0.5 font-num text-[11px] text-[#9a9aa6]">
            {symbol} · {timeframe}
          </span>
        </motion.div>

        <div className="relative z-20 mt-5 w-full">{composer}</div>

        {!needsKey && (
          <motion.div
            initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.24, delay: reducedMotion ? 0 : 0.06, ease: [0.16, 1, 0.3, 1] }}
            className="mt-3.5 grid w-full max-w-[440px] grid-cols-2 gap-2"
          >
            {CHAT_QUICK_PROMPTS.map((q) => {
              const Icon = PROMPT_ICONS[q.id];
              return (
                <motion.button
                  key={q.id}
                  type="button"
                  whileTap={reducedMotion ? undefined : { scale: 0.98 }}
                  disabled={streaming}
                  onClick={() => onQuickPrompt(q.prompt(symbol, timeframe))}
                  className="inline-flex items-center gap-2 rounded-[10px] border border-white/[0.09] bg-[#111116] px-3 py-2 text-left text-[12px] font-medium text-[#d0d0da] transition-colors hover:border-white/22 hover:bg-[#181820] hover:text-white focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/45 disabled:opacity-45 cursor-pointer"
                >
                  <Icon className="h-3.5 w-3.5 shrink-0 text-[#8a8a96]" />
                  <span className="truncate">{q.label}</span>
                </motion.button>
              );
            })}
          </motion.div>
        )}

        {latestThread && onResumeLatest && (
          <motion.div
            initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.24, delay: reducedMotion ? 0 : 0.1, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-10 mt-4 w-full max-w-[440px]"
          >
            <div className="mb-1 flex items-center justify-between px-0.5">
              <span className="text-[10.5px] font-medium text-[#828492]">Your latest chat</span>
              {historyTrigger}
            </div>
            <button
              type="button"
              onClick={onResumeLatest}
              className="group/rec flex w-full items-center gap-2.5 rounded-[10px] border border-white/[0.08] bg-[#0e0e13] px-3 py-2 text-left transition-colors hover:border-white/20 hover:bg-[#14141b] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/45 cursor-pointer"
            >
              <MessageSquare className="h-3.5 w-3.5 shrink-0 text-[#828492] group-hover/rec:text-sky-300" />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[12px] font-medium text-[#dcdce6] group-hover/rec:text-white">
                  {latestThread.title}
                </div>
                <div className="flex items-center gap-1.5 font-num text-[10px] text-[#7c7e8c]">
                  {latestThread.symbol && (
                    <span>
                      {latestThread.symbol}
                      {latestThread.timeframe ? ` ${latestThread.timeframe}` : ''}
                    </span>
                  )}
                  {latestThread.symbol && latestRel && <span>·</span>}
                  {latestRel && <span>{latestRel}</span>}
                </div>
              </div>
              <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[#6e707e] transition-transform group-hover/rec:translate-x-0.5 group-hover/rec:text-white" />
            </button>
          </motion.div>
        )}
      </div>

      <p className="mt-auto pt-4 m-0 text-center text-[10.5px] text-[#838390]">
        AI can make mistakes · Strictly read-only, never executes live orders
      </p>
    </div>
  );
}
