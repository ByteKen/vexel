import { useRef, useState } from 'react';
import { ArrowUp, Camera, ImagePlus, KeyRound, ShieldCheck, Square, Wrench, X } from 'lucide-react';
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

const TAP_SPRING = { type: 'spring' as const, stiffness: 520, damping: 28 };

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
        <div className="flex shrink-0 items-center justify-between gap-2 border-t border-amber-500/35 bg-amber-500/10 px-3 py-2 text-[11.5px] text-amber-200">
          <span className="inline-flex min-w-0 items-center gap-1.5 truncate">
            <KeyRound className="h-3.5 w-3.5 shrink-0 text-amber-300" />
            <span className="truncate">Add your {p.providerLabel} API key in Settings</span>
          </span>
          <button
            type="button"
            onClick={p.onOpenSettings}
            className="shrink-0 rounded-[5px] bg-white px-2.5 py-1 text-[11px] font-semibold text-black hover:bg-neutral-200 cursor-pointer"
          >
            Settings
          </button>
        </div>
      )}

      <div
        onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onDrop={handleDrop}
        className="shrink-0 border-t border-line bg-surface-deep p-2.5"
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
          <div className="mb-2 flex items-center justify-between rounded-[5px] border border-bear/45 bg-bear/10 px-2.5 py-1 text-[11px] text-bear-bright">
            <span>{imgErr}</span>
            <button type="button" onClick={() => setImgErr(null)} className="cursor-pointer"><X className="h-3 w-3" /></button>
          </div>
        )}

        <div
          className={cn(
            'rounded-[10px] border bg-[#0c0c0f] p-2 transition-colors',
            dragOver ? 'border-white/60 bg-[#121217]' : 'border-white/12 focus-within:border-white/30',
          )}
        >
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
                : `Ask ${p.modelName} about ${p.symbol} ${p.timeframe}…`
            }
            className="min-h-[44px] max-h-[130px] w-full resize-none bg-transparent px-1.5 py-1 text-[13px] leading-[1.48] text-ink placeholder:text-ink-muted outline-none disabled:opacity-50"
          />

          <div className="mt-1.5 flex items-center justify-between gap-1.5 border-t border-white/[0.07] pt-2">
            <div className="flex flex-wrap items-center gap-1">
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                title="Attach image (or paste Ctrl+V / drop)"
                className={cn(
                  'inline-flex h-[24px] items-center gap-1 rounded-[5px] border px-2 font-num text-[10.5px] transition-colors cursor-pointer',
                  isFileAttached ? 'border-white/70 bg-white font-semibold text-black' : 'border-white/10 bg-white/[0.03] text-ink-secondary hover:border-white/25 hover:text-ink',
                )}
              >
                <ImagePlus className="h-3 w-3" />
                <span>Image</span>
              </button>
              <button
                type="button"
                onClick={handleCaptureChart}
                title="Snapshot active chart view"
                className={cn(
                  'inline-flex h-[24px] items-center gap-1 rounded-[5px] border px-2 font-num text-[10.5px] transition-colors cursor-pointer',
                  isChartAttached ? 'border-white/70 bg-white font-semibold text-black' : 'border-white/10 bg-white/[0.03] text-ink-secondary hover:border-white/25 hover:text-ink',
                )}
              >
                <Camera className="h-3 w-3" />
                <span>{isChartAttached ? 'Re-snap' : 'Chart'}</span>
              </button>
              <button
                type="button"
                onClick={p.onToggleTools}
                title="Allow read-only market tools, volume profile, chart drawing, & web search"
                className={cn(
                  'inline-flex h-[24px] items-center gap-1 rounded-[5px] border px-2 font-num text-[10.5px] transition-colors cursor-pointer',
                  p.enableTools ? 'border-bull/45 bg-bull/12 text-bull-bright' : 'border-white/10 bg-white/[0.03] text-ink-muted hover:text-ink',
                )}
              >
                <Wrench className="h-3 w-3" />
                <span>Tools</span>
              </button>
            </div>

            <div className="flex items-center gap-2">
              <span title="Strictly read-only + ghost proposals; never auto-executes" className="hidden sm:inline-flex items-center gap-1 font-num text-[9.5px] text-ink-muted">
                <ShieldCheck className="h-3 w-3" />
              </span>
              {p.streaming ? (
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.9 }}
                  transition={TAP_SPRING}
                  onClick={p.onStop}
                  title="Stop generation"
                  className="flex h-[28px] w-[28px] shrink-0 items-center justify-center rounded-[7px] border border-bear/60 bg-bear/20 text-bear-bright hover:bg-bear/30 cursor-pointer"
                >
                  <Square className="h-3 w-3 fill-current" />
                </motion.button>
              ) : (
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.9 }}
                  transition={TAP_SPRING}
                  disabled={!canSend}
                  onClick={p.onSend}
                  title="Send message (Enter)"
                  className="flex h-[28px] w-[28px] shrink-0 items-center justify-center rounded-[7px] bg-white text-black transition-colors hover:bg-neutral-200 disabled:opacity-30 cursor-pointer"
                >
                  <ArrowUp className="h-4 w-4 stroke-[2.25]" />
                </motion.button>
              )}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
