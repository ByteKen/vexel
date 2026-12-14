import { useEffect, useRef } from 'react';
import { Copy, Quote, TextSelect } from 'lucide-react';
import { motion } from 'motion/react';

export interface ChatContextMenuState {
  x: number;
  y: number;
  selection: string;
  messageContent?: string;
  messageEl?: HTMLElement | null;
  isAssistant?: boolean;
}

interface ChatContextMenuProps {
  menu: ChatContextMenuState;
  onClose: () => void;
  onQuoteReply?: (quoted: string) => void;
}

const MENU_SPRING = { type: 'spring' as const, stiffness: 520, damping: 34, mass: 0.65 };

export function ChatContextMenu({ menu, onClose, onQuoteReply }: ChatContextMenuProps) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      if (ref.current?.contains(e.target as Node)) return;
      onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  const copyText = (text: string) => {
    void navigator.clipboard.writeText(text).catch(() => {});
    onClose();
  };

  const selectMessage = () => {
    if (menu.messageEl) {
      const range = document.createRange();
      range.selectNodeContents(menu.messageEl);
      const sel = window.getSelection();
      sel?.removeAllRanges();
      sel?.addRange(range);
    }
    onClose();
  };

  const quoteSource = menu.selection || menu.messageContent || '';
  const handleQuote = () => {
    if (!quoteSource || !onQuoteReply) return;
    const clipped = quoteSource.trim().replace(/\s+/g, ' ').slice(0, 180);
    onQuoteReply(`> ${clipped}\n\n`);
    onClose();
  };

  const vw = typeof window !== 'undefined' ? window.innerWidth : 1200;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  const left = Math.max(8, Math.min(menu.x, vw - 196));
  const top = Math.max(8, Math.min(menu.y, vh - 156));

  return (
    <motion.div
      ref={ref}
      initial={{ opacity: 0, scale: 0.94, y: -4 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.95, y: -3 }}
      transition={MENU_SPRING}
      onContextMenu={(e) => e.preventDefault()}
      style={{ left, top }}
      className="fixed z-[80] min-w-[180px] overflow-hidden rounded-[8px] border border-white/15 bg-[#101013]/96 p-1 text-[12px] text-ink shadow-[0_18px_44px_rgba(0,0,0,0.75)] backdrop-blur-xl"
    >
      {menu.selection && (
        <button
          type="button"
          onClick={() => copyText(menu.selection)}
          className="flex w-full items-center gap-2.5 rounded-[5px] px-2.5 py-1.5 text-left transition-colors hover:bg-white/10 cursor-pointer"
        >
          <Copy className="h-3.5 w-3.5 text-ink-secondary" />
          <span className="flex-1">Copy selection</span>
          <span className="font-num text-[10px] text-ink-muted">Ctrl+C</span>
        </button>
      )}
      {menu.messageContent && (
        <button
          type="button"
          onClick={() => copyText(menu.messageContent!)}
          className="flex w-full items-center gap-2.5 rounded-[5px] px-2.5 py-1.5 text-left transition-colors hover:bg-white/10 cursor-pointer"
        >
          <Copy className="h-3.5 w-3.5 text-ink-secondary" />
          <span>Copy message</span>
        </button>
      )}
      {menu.messageEl && (
        <button
          type="button"
          onClick={selectMessage}
          className="flex w-full items-center gap-2.5 rounded-[5px] px-2.5 py-1.5 text-left transition-colors hover:bg-white/10 cursor-pointer"
        >
          <TextSelect className="h-3.5 w-3.5 text-ink-secondary" />
          <span>Select text</span>
        </button>
      )}
      {menu.isAssistant && quoteSource && onQuoteReply && (
        <>
          <div className="my-1 h-px bg-white/10" />
          <button
            type="button"
            onClick={handleQuote}
            className="flex w-full items-center gap-2.5 rounded-[5px] px-2.5 py-1.5 text-left transition-colors hover:bg-white/10 cursor-pointer"
          >
            <Quote className="h-3.5 w-3.5 text-ink-secondary" />
            <span>Ask follow-up</span>
          </button>
        </>
      )}
    </motion.div>
  );
}
