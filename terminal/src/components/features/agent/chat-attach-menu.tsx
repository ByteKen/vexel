import { useEffect, useRef, useState } from 'react';
import { Camera, Check, ImagePlus, Plus } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { cn } from '@/lib/utils';

interface ChatAttachMenuProps {
  placement: 'up' | 'down';
  hasAttachment: boolean;
  isChartAttached: boolean;
  onPickImage: () => void;
  onCaptureChart: () => void;
}

const MENU_SPRING = { type: 'spring' as const, stiffness: 500, damping: 34, mass: 0.65 };

export function ChatAttachMenu({
  placement,
  hasAttachment,
  isChartAttached,
  onPickImage,
  onCaptureChart,
}: ChatAttachMenuProps) {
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

  const isUp = placement === 'up';

  return (
    <div ref={rootRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label="Attach image or capture chart view"
        title="Attach image or capture chart view"
        className={cn(
          'flex h-7 w-7 shrink-0 items-center justify-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/45 cursor-pointer',
          hasAttachment || open
            ? 'border-white/75 bg-white text-black'
            : 'border-white/12 bg-white/[0.04] text-ink-secondary hover:border-white/25 hover:bg-white/[0.09] hover:text-white',
        )}
      >
        <Plus className={cn('h-3.5 w-3.5 transition-transform duration-150', open && 'rotate-45')} />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            role="menu"
            initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: isUp ? 6 : -5, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: isUp ? 6 : -5, scale: 0.97 }}
            transition={reducedMotion ? { duration: 0.1 } : MENU_SPRING}
            className={cn(
              'absolute left-0 z-50 min-w-[208px] overflow-hidden rounded-[10px] border border-white/15 bg-elevated p-1 text-[12px] text-ink shadow-[0_18px_46px_rgba(0,0,0,0.88)]',
              isUp ? 'bottom-[calc(100%+10px)] origin-bottom' : 'top-[calc(100%+10px)] origin-top',
            )}
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => { setOpen(false); onPickImage(); }}
              className="flex w-full items-center gap-2.5 rounded-[6px] px-2.5 py-2 text-left transition-colors hover:bg-white/[0.08] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/45 cursor-pointer"
            >
              <ImagePlus className="h-3.5 w-3.5 shrink-0 text-ink-secondary" />
              <span className="flex-1 font-medium">Attach image</span>
              <span className="font-num text-[9.5px] text-ink-muted">Ctrl+V / Drop</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => { setOpen(false); onCaptureChart(); }}
              className="flex w-full items-center gap-2.5 rounded-[6px] px-2.5 py-2 text-left transition-colors hover:bg-white/[0.08] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/45 cursor-pointer"
            >
              <Camera className="h-3.5 w-3.5 shrink-0 text-ink-secondary" />
              <span className="flex-1 font-medium">{isChartAttached ? 'Retake chart view' : 'Capture chart view'}</span>
              {isChartAttached && <Check className="h-3.5 w-3.5 shrink-0 text-bull-bright" />}
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
