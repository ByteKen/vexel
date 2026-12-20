import { useEffect, useRef, useState } from 'react';
import { History, MessageSquare, SquarePen, Trash2 } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { formatThreadRelativeTime } from '@/lib/chat/chat-threads-storage';
import { cn } from '@/lib/utils';
import type { ChatThread } from '@/lib/chat/chat-threads-storage';

interface ChatHistoryMenuProps {
  threads: readonly ChatThread[];
  activeThreadId: string | null;
  disabled?: boolean;
  placement?: 'up' | 'down';
  align?: 'left' | 'right';
  compactLabel?: boolean;
  onSelect: (threadId: string) => void;
  onDelete: (threadId: string) => void;
  onNewChat: () => void;
}

export function ChatHistoryMenu({
  threads,
  activeThreadId,
  disabled = false,
  placement = 'up',
  align = 'left',
  compactLabel = false,
  onSelect,
  onDelete,
  onNewChat,
}: ChatHistoryMenuProps) {
  const reducedMotion = useReducedMotion();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (threads.length === 0) return null;

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        disabled={disabled}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        title="Switch or manage saved chats"
        className={cn(
          'inline-flex items-center gap-1.5 rounded-[6px] px-1.5 py-0.5 text-[11.5px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/45 disabled:opacity-35 cursor-pointer',
          open ? 'bg-white/[0.08] text-white' : 'text-[#8a8a96] hover:bg-white/[0.05] hover:text-white',
        )}
      >
        <History className="h-3.5 w-3.5" />
        <span>{compactLabel ? 'History' : `History (${threads.length})`}</span>
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: placement === 'up' ? 6 : -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: placement === 'up' ? 4 : -4, scale: 0.98 }}
            transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
            className={cn(
              'absolute z-50 w-[290px] overflow-hidden rounded-[11px] border border-white/[0.12] bg-[#0e0e13] shadow-[0_14px_36px_rgba(0,0,0,0.72)]',
              align === 'right' ? 'right-0' : 'left-0',
              placement === 'up' ? 'bottom-full mb-1.5' : 'top-full mt-1.5',
            )}
          >
            <div className="flex items-center justify-between border-b border-white/[0.07] px-3 py-2">
              <span className="text-[11px] font-semibold text-[#e6e6ee]">Recent Chats</span>
              <button
                type="button"
                onClick={() => { setOpen(false); onNewChat(); }}
                className="inline-flex items-center gap-1 rounded-[5px] px-1.5 py-0.5 text-[10.5px] font-medium text-[#9ea0ae] hover:bg-white/[0.06] hover:text-white focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/45 cursor-pointer"
              >
                <SquarePen className="h-3 w-3" />
                <span>New</span>
              </button>
            </div>

            <div className="max-h-[260px] overflow-y-auto p-1.5">
              {threads.map((t) => {
                const isActive = t.id === activeThreadId;
                const rel = formatThreadRelativeTime(t.updatedAtUtc);
                return (
                  <div
                    key={t.id}
                    className={cn(
                      'group/row flex items-center gap-1.5 rounded-[7px] px-2 py-1.5 transition-colors',
                      isActive ? 'bg-white/[0.08]' : 'hover:bg-white/[0.045]',
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => { setOpen(false); onSelect(t.id); }}
                      className="flex min-w-0 flex-1 flex-col items-start gap-0.5 text-left focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/45 cursor-pointer"
                    >
                      <span className="flex w-full items-center gap-1.5">
                        <MessageSquare className={cn('h-3 w-3 shrink-0', isActive ? 'text-sky-300' : 'text-[#6c6e7c]')} />
                        <span className={cn('truncate text-[11.5px]', isActive ? 'font-medium text-white' : 'text-[#d4d4de]')}>
                          {t.title}
                        </span>
                      </span>
                      <span className="flex items-center gap-1.5 pl-4.5 font-num text-[10px] text-[#7c7e8c]">
                        {t.symbol && <span>{t.symbol}{t.timeframe ? ` ${t.timeframe}` : ''}</span>}
                        {t.symbol && rel && <span>·</span>}
                        {rel && <span>{rel}</span>}
                      </span>
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete chat ${t.title}`}
                      title="Delete chat"
                      onClick={(e) => { e.stopPropagation(); onDelete(t.id); }}
                      className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[5px] text-[#6d6f7d] opacity-0 transition-opacity hover:bg-bear/15 hover:text-bear-bright group-hover/row:opacity-100 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/45 cursor-pointer"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                );
              })}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
