import { ArrowUp, Mic, Square } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { ChatAttachMenu } from './chat-attach-menu';
import { ChatModelPicker } from './chat-model-picker';
import { ChatVoiceBar } from './chat-voice-bar';
import type { AudioRecorderStatus } from './use-audio-recorder';

const CTA_SPRING = { type: 'spring' as const, stiffness: 520, damping: 28 };

interface ChatComposerToolbarProps {
  placement: 'up' | 'down';
  hasAttachment: boolean;
  isChartAttached: boolean;
  needsKey: boolean;
  streaming: boolean;
  canSend: boolean;
  reducedMotion: boolean;
  voiceStatus: AudioRecorderStatus;
  voiceElapsedSec: number;
  voiceDownloadPct: number;
  voiceModelBytes: number;
  voiceLevels: readonly number[];
  onPickImage: () => void;
  onCaptureChart: () => void;
  onOpenSettings: () => void;
  onStartVoice: () => void;
  onDownloadVoice: () => void;
  onCancelVoice: () => void;
  onFinishVoice: () => void;
  onSend: () => void;
  onStop: () => void;
}

export function ChatComposerToolbar({
  placement,
  hasAttachment,
  isChartAttached,
  needsKey,
  streaming,
  canSend,
  reducedMotion,
  voiceStatus,
  voiceElapsedSec,
  voiceDownloadPct,
  voiceModelBytes,
  voiceLevels,
  onPickImage,
  onCaptureChart,
  onOpenSettings,
  onStartVoice,
  onDownloadVoice,
  onCancelVoice,
  onFinishVoice,
  onSend,
  onStop,
}: ChatComposerToolbarProps) {
  return (
    <div className="relative mt-1.5 flex items-center justify-between gap-1.5 pt-1.5">
      {voiceStatus !== 'idle' ? (
        <AnimatePresence mode="wait" initial={false}>
          <ChatVoiceBar
            status={voiceStatus}
            elapsedSec={voiceElapsedSec}
            downloadPct={voiceDownloadPct}
            modelBytes={voiceModelBytes}
            levels={voiceLevels}
            reducedMotion={reducedMotion}
            onDownload={onDownloadVoice}
            onCancel={onCancelVoice}
            onFinish={onFinishVoice}
          />
        </AnimatePresence>
      ) : (
        <>
          <div className="flex min-w-0 flex-1 items-center gap-1">
            <ChatAttachMenu
              placement={placement}
              hasAttachment={hasAttachment}
              isChartAttached={isChartAttached}
              onPickImage={onPickImage}
              onCaptureChart={onCaptureChart}
            />
            <ChatModelPicker compact placement={placement} onOpenSettings={onOpenSettings} />
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {!streaming && (
              <button
                type="button"
                disabled={needsKey}
                onClick={onStartVoice}
                aria-label="Record audio (local Moonshine Base)"
                title="Record audio (live local Moonshine Base · English · offline)"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[9px] text-ink-secondary transition-colors hover:bg-white/[0.08] hover:text-white focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/45 disabled:opacity-35 cursor-pointer"
              >
                <Mic className="h-4 w-4" />
              </button>
            )}
            <AnimatePresence mode="wait" initial={false}>
              {streaming ? (
                <motion.button
                  key="stop" type="button"
                  initial={{ scale: 0.85, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.85, opacity: 0 }}
                  whileTap={reducedMotion ? undefined : { scale: 0.9 }} transition={CTA_SPRING}
                  onClick={onStop} aria-label="Stop generation" title="Stop generation"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[9px] bg-white text-black transition-colors hover:bg-bear hover:text-white focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/60 cursor-pointer"
                >
                  <Square className="h-3 w-3 fill-current" />
                </motion.button>
              ) : (
                <motion.button
                  key="send" type="button"
                  initial={{ scale: 0.85, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.85, opacity: 0 }}
                  whileTap={reducedMotion ? undefined : { scale: 0.9 }} transition={CTA_SPRING}
                  disabled={!canSend} onClick={onSend} aria-label="Send message" title="Send message (Enter)"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[9px] bg-white text-black transition-colors hover:bg-neutral-200 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/60 disabled:bg-white/10 disabled:text-ink-muted cursor-pointer"
                >
                  <ArrowUp className="h-4 w-4 stroke-[2.25]" />
                </motion.button>
              )}
            </AnimatePresence>
          </div>
        </>
      )}
    </div>
  );
}
