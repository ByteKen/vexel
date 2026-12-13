import { useEffect, useState } from 'react';
import { RotateCw, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type { AttachedChatImage } from '@/lib/chat/chat.types';

interface ChatImagePreviewProps {
  image: AttachedChatImage;
  onRetakeChart?: () => void;
  onRemove: () => void;
}

export function ChatImagePreview({ image, onRetakeChart, onRemove }: ChatImagePreviewProps) {
  const [zoomOpen, setZoomOpen] = useState(false);

  useEffect(() => {
    if (!zoomOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setZoomOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [zoomOpen]);

  return (
    <>
      <div className="mb-1.5 flex items-center justify-between gap-2 rounded-[4px] border border-line-focus bg-surface px-1.5 py-1">
        <button
          type="button"
          onClick={() => setZoomOpen(true)}
          title="Click to inspect full snapshot preview"
          className="flex min-w-0 flex-1 items-center gap-2 text-left cursor-pointer"
        >
          <img
            src={image.dataUrl}
            alt={image.name}
            className="h-10 w-[72px] shrink-0 rounded-[3px] border border-line bg-void object-cover hover:border-white/60"
          />
          <div className="min-w-0">
            <div className="truncate font-num text-[9.5px] font-medium text-ink">{image.name}</div>
            <div className="font-num text-[8.5px] text-ink-muted">
              {image.width && image.height
                ? `${image.width}×${image.height} · Click to preview`
                : 'Click to preview'}
            </div>
          </div>
        </button>
        <div className="flex shrink-0 items-center gap-0.5">
          {image.source === 'chart' && onRetakeChart && (
            <button
              type="button"
              title="Retake chart snapshot from current view"
              onClick={onRetakeChart}
              className="flex h-5 w-5 items-center justify-center rounded-[3px] text-ink-muted hover:bg-hover hover:text-ink cursor-pointer"
            >
              <RotateCw className="h-2.5 w-2.5" />
            </button>
          )}
          <button
            type="button"
            title="Remove attached image"
            onClick={() => { setZoomOpen(false); onRemove(); }}
            className="flex h-5 w-5 items-center justify-center rounded-[3px] text-ink-muted hover:bg-bear/15 hover:text-bear-bright cursor-pointer"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      </div>

      <AnimatePresence>
        {zoomOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setZoomOpen(false)}
            className="fixed inset-0 z-[90] flex items-center justify-center bg-black/80 p-6 backdrop-blur-xs cursor-zoom-out"
          >
            <motion.div
              initial={{ scale: 0.96, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.96, opacity: 0 }}
              transition={{ duration: 0.14 }}
              onClick={(e) => e.stopPropagation()}
              className="relative max-h-[85vh] max-w-[85vw] overflow-hidden rounded-[8px] border border-line-focus bg-[#0b0b0b] shadow-2xl cursor-default"
            >
              <div className="flex items-center justify-between border-b border-line px-3 py-1.5 font-num text-[10px] text-ink-secondary">
                <span>{image.name}</span>
                <button
                  type="button"
                  onClick={() => setZoomOpen(false)}
                  className="rounded-[3px] p-0.5 text-ink-muted hover:bg-hover hover:text-ink cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <img src={image.dataUrl} alt={image.name} className="max-h-[78vh] w-auto max-w-full object-contain" />
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
