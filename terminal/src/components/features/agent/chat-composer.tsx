import { useRef, useState } from 'react';
import { Camera, ImagePlus, KeyRound, Send, ShieldCheck, Square, Wrench, X } from 'lucide-react';
import { motion } from 'motion/react';
import { extractImageFileFromTransfer, imageFileToPngAttachment } from '@/lib/chat/chat-image-utils';
import { cn } from '@/lib/utils';
import { ChatImagePreview } from './chat-image-preview';
import type { AttachedChatImage } from '@/lib/chat/chat.types';

interface ChatComposerProps {
  draft: string;
  symbol: string;
  timeframe: string;
  modelName: string;
  providerLabel: string;
  needsKey: boolean;
  hydrated: boolean;
  streaming: boolean;
  attachedImage: AttachedChatImage | null;
  enableTools: boolean;
  onDraftChange: (v: string) => void;
  onSend: () => void;
  onStop: () => void;
  onCaptureChart: () => boolean;
  onAttachImage: (img: AttachedChatImage | null) => void;
  onToggleTools: () => void;
  onOpenSettings: () => void;
}

export function ChatComposer(p: ChatComposerProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);
  const [imgErr, setImgErr] = useState<string | null>(null);

  const ingestImageFile = async (file: File | null) => {
    if (!file) return;
    setImgErr(null);
    try {
      const attached = await imageFileToPngAttachment(file);
      p.onAttachImage({ ...attached, source: 'file' });
    } catch (err) {
      setImgErr(err instanceof Error ? err.message : 'Could not attach image.');
    }
  };

  const handleCaptureChart = () => {
    setImgErr(null);
    if (!p.onCaptureChart()) setImgErr('Chart canvas is not ready yet.');
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      p.onSend();
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const file = extractImageFileFromTransfer(e.clipboardData);
    if (!file) return;
    e.preventDefault();
    void ingestImageFile(file);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragOver(false);
    const file = extractImageFileFromTransfer(e.dataTransfer);
    if (file) void ingestImageFile(file);
  };

  const isChartAttached = p.attachedImage?.source === 'chart';
  const isFileAttached = p.attachedImage?.source === 'file';
  const canSend = !p.needsKey && (Boolean(p.draft.trim()) || Boolean(p.attachedImage));

  return (
    <>
      {p.hydrated && p.needsKey && (
        <div className="flex shrink-0 items-center justify-between gap-2 border-t border-amber-500/35 bg-amber-500/10 px-2.5 py-1.5 text-[10px] text-amber-200">
          <span className="inline-flex min-w-0 items-center gap-1.5 truncate">
            <KeyRound className="h-3 w-3 shrink-0 text-amber-300" />
            <span className="truncate">Add your {p.providerLabel} API key in Settings</span>
          </span>
          <button
            type="button"
            onClick={p.onOpenSettings}
            className="shrink-0 rounded-[3px] bg-white px-2 py-0.5 text-[9.5px] font-semibold text-black hover:bg-neutral-200 cursor-pointer"
          >
            Settings
          </button>
        </div>
      )}

      <div
        onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onDrop={handleDrop}
        className={cn(
          'shrink-0 border-t bg-surface-deep p-2 transition-colors',
          dragOver ? 'border-white/70 bg-elevated/80' : 'border-line',
        )}
      >
        <input
          ref={fileRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0] ?? null;
            e.target.value = '';
            void ingestImageFile(f);
          }}
        />

        {p.attachedImage && (
          <ChatImagePreview
            image={p.attachedImage}
            onRetakeChart={handleCaptureChart}
            onRemove={() => p.onAttachImage(null)}
          />
        )}

        {imgErr && (
          <div className="mb-1.5 flex items-center justify-between rounded-[3px] border border-bear/45 bg-bear/10 px-2 py-0.5 text-[9.5px] text-bear-bright">
            <span>{imgErr}</span>
            <button type="button" onClick={() => setImgErr(null)} className="cursor-pointer"><X className="h-2.5 w-2.5" /></button>
          </div>
        )}

        <div className="mb-1.5 flex items-center justify-between gap-1">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              title="Attach an image file (or paste with Ctrl+V / drag & drop)"
              className={cn(
                'inline-flex h-[20px] items-center gap-1 rounded-[3px] border px-1.5 font-num text-[9px] transition-colors cursor-pointer',
                isFileAttached ? 'border-white/70 bg-white font-semibold text-black' : 'border-line bg-elevated text-ink-muted hover:text-ink',
              )}
            >
              <ImagePlus className="h-2.5 w-2.5" />
              <span>Image</span>
            </button>
            <button
              type="button"
              onClick={handleCaptureChart}
              title="Capture current chart view immediately with live preview"
              className={cn(
                'inline-flex h-[20px] items-center gap-1 rounded-[3px] border px-1.5 font-num text-[9px] transition-colors cursor-pointer',
                isChartAttached ? 'border-white/70 bg-white font-semibold text-black' : 'border-line bg-elevated text-ink-muted hover:text-ink',
              )}
            >
              <Camera className="h-2.5 w-2.5" />
              <span>{isChartAttached ? 'Re-snap' : '+ Chart'}</span>
            </button>
            <button
              type="button"
              onClick={p.onToggleTools}
              title="Allow agent to call Vexel read-only tools & web search"
              className={cn(
                'inline-flex h-[20px] items-center gap-1 rounded-[3px] border px-1.5 font-num text-[9px] transition-colors cursor-pointer',
                p.enableTools ? 'border-bull/45 bg-bull/12 text-bull-bright' : 'border-line bg-elevated text-ink-muted hover:text-ink',
              )}
            >
              <Wrench className="h-2.5 w-2.5" />
              <span>Tools {p.enableTools ? 'ON' : 'OFF'}</span>
            </button>
          </div>
          <span className="inline-flex items-center gap-1 font-num text-[8.5px] text-ink-muted">
            <ShieldCheck className="h-2.5 w-2.5" />
            Ghost only
          </span>
        </div>

        <div className="flex items-end gap-1.5">
          <textarea
            rows={2}
            value={p.draft}
            disabled={p.needsKey}
            onChange={(e) => p.onDraftChange(e.target.value)}
            onKeyDown={handleKeyDown}
            onPaste={handlePaste}
            placeholder={
              p.needsKey
                ? `Configure ${p.providerLabel} key in Settings…`
                : `Message ${p.modelName} or paste an image (Ctrl+V)…`
            }
            className="min-h-[42px] max-h-[110px] flex-1 resize-none rounded-[4px] border border-line bg-surface px-2 py-1.5 text-[11px] text-ink placeholder:text-ink-muted outline-none transition-colors focus:border-line-focus disabled:opacity-50"
          />
          {p.streaming ? (
            <motion.button
              type="button"
              whileTap={{ scale: 0.94 }}
              onClick={p.onStop}
              title="Stop generation"
              className="flex h-[32px] w-[32px] shrink-0 items-center justify-center rounded-[4px] border border-bear/60 bg-bear/20 text-bear-bright hover:bg-bear/30 cursor-pointer"
            >
              <Square className="h-3 w-3 fill-current" />
            </motion.button>
          ) : (
            <motion.button
              type="button"
              whileTap={{ scale: 0.94 }}
              disabled={!canSend}
              onClick={p.onSend}
              title="Send message"
              className="flex h-[32px] w-[32px] shrink-0 items-center justify-center rounded-[4px] bg-white text-black transition-colors hover:bg-neutral-200 disabled:opacity-35 cursor-pointer"
            >
              <Send className="h-3.5 w-3.5" />
            </motion.button>
          )}
        </div>
      </div>
    </>
  );
}
