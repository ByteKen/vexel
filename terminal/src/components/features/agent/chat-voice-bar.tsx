import { Check, Download, Loader2, X } from 'lucide-react';
import { motion } from 'motion/react';
import { formatBytesMb, formatRecordingTime, MAX_RECORDING_SECONDS } from '@/lib/chat/chat-audio-utils';
import type { AudioRecorderStatus } from './use-audio-recorder';

interface ChatVoiceBarProps {
  status: Exclude<AudioRecorderStatus, 'idle'>;
  elapsedSec: number;
  downloadPct: number;
  modelBytes: number;
  levels: readonly number[];
  reducedMotion: boolean;
  onDownload: () => void;
  onCancel: () => void;
  onFinish: () => void;
}

export function ChatVoiceBar({
  status,
  elapsedSec,
  downloadPct,
  modelBytes,
  levels,
  reducedMotion,
  onDownload,
  onCancel,
  onFinish,
}: ChatVoiceBarProps) {
  if (status === 'setup') {
    return (
      <motion.div
        key="voice-setup"
        initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.12 }}
        className="flex h-8 w-full items-center justify-between gap-2 rounded-[9px] border border-white/12 bg-white/[0.04] pl-2.5 pr-1"
      >
        <span className="truncate text-[11px] font-medium text-[#d8d8e2]">
          Moonshine Base · Offline ({formatBytesMb(modelBytes)})
        </span>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button" onClick={onDownload}
            className="inline-flex h-6 items-center gap-1 rounded-[6px] bg-white px-2 text-[10.5px] font-semibold text-black hover:bg-neutral-200 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/60 cursor-pointer"
          >
            <Download className="h-3 w-3" />
            <span>Download</span>
          </button>
          <button
            type="button" onClick={onCancel} aria-label="Cancel download prompt" title="Cancel (Esc)"
            className="flex h-6 w-6 items-center justify-center rounded-[6px] text-[#9b9ba8] hover:bg-white/[0.08] hover:text-white cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </motion.div>
    );
  }

  if (status === 'downloading') {
    return (
      <motion.div
        key="voice-downloading"
        initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.12 }}
        className="flex h-8 w-full items-center justify-between gap-2 rounded-[9px] border border-sky-400/30 bg-sky-400/[0.07] pl-2.5 pr-1"
      >
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-sky-300" />
          <span className="truncate text-[11px] font-medium text-[#e4e6f0]">Downloading Moonshine Base…</span>
          <div className="hidden sm:block h-1.5 w-16 shrink-0 overflow-hidden rounded-full bg-white/10">
            <div className="h-full bg-sky-300 transition-[width] duration-150" style={{ width: `${downloadPct}%` }} />
          </div>
          <span className="shrink-0 font-num text-[10.5px] tabular-nums text-sky-200">{downloadPct}%</span>
        </div>
        <button
          type="button" onClick={onCancel} aria-label="Cancel Whisper download" title="Cancel (Esc)"
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[6px] text-[#a0a0ae] hover:bg-white/[0.08] hover:text-white cursor-pointer"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </motion.div>
    );
  }

  if (status === 'loading' || status === 'transcribing') {
    return (
      <motion.div
        key={`voice-${status}`}
        initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.12 }}
        className="flex h-8 w-full items-center justify-between gap-2 rounded-[9px] border border-white/10 bg-white/[0.03] px-2.5"
      >
        <span className="inline-flex items-center gap-2 text-[11.5px] font-medium text-[#d8d8e2]">
          <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-300" />
          <span>{status === 'loading' ? 'Loading local Moonshine Base…' : 'Finalizing transcript…'}</span>
        </span>
      </motion.div>
    );
  }

  return (
    <motion.div
      key="voice-recording"
      initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 3 }}
      animate={{ opacity: 1, y: 0 }}
      exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 3 }}
      transition={{ duration: 0.14 }}
      className="flex h-8 w-full items-center justify-between gap-2 rounded-[9px] border border-bear/35 bg-bear/[0.07] pl-2.5 pr-1"
    >
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <span className="relative flex h-2 w-2 shrink-0">
          {!reducedMotion && (
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-bear-bright opacity-65" />
          )}
          <span className="relative inline-flex h-2 w-2 rounded-full bg-bear-bright" />
        </span>

        <div aria-hidden="true" className="flex h-5 min-w-0 flex-1 items-center gap-[2.5px] overflow-hidden">
          {levels.map((lvl, idx) => (
            <span
              key={idx}
              style={{ height: `${Math.round((reducedMotion ? 0.35 : lvl) * 18)}px` }}
              className="w-[2.5px] shrink-0 rounded-full bg-white/80 transition-[height] duration-75"
            />
          ))}
        </div>

        <span
          title={`Live local Moonshine · Max ${formatRecordingTime(MAX_RECORDING_SECONDS)}`}
          className="shrink-0 font-num text-[11px] font-medium tabular-nums text-[#e6e6ee]"
        >
          {formatRecordingTime(elapsedSec)}
        </span>
      </div>

      <div className="flex shrink-0 items-center gap-1">
        <button
          type="button" onClick={onCancel} aria-label="Cancel audio recording" title="Cancel recording (Esc)"
          className="flex h-6 w-6 items-center justify-center rounded-[6px] text-[#a0a0ae] transition-colors hover:bg-white/[0.08] hover:text-white focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/45 cursor-pointer"
        >
          <X className="h-3.5 w-3.5" />
        </button>
        <button
          type="button" onClick={onFinish} aria-label="Stop recording and finalize transcript" title="Stop & finish"
          className="flex h-6 w-6 items-center justify-center rounded-[6px] bg-white text-black transition-colors hover:bg-neutral-200 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/60 cursor-pointer"
        >
          <Check className="h-3.5 w-3.5 stroke-[2.5]" />
        </button>
      </div>
    </motion.div>
  );
}
