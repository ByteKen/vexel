import { useCallback, useEffect, useRef, useState } from 'react';
import { KeyRound, SquarePen, X } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { extractImageFileFromTransfer, imageFileToPngAttachment } from '@/lib/chat/chat-image-utils';
import { cn } from '@/lib/utils';
import { ChatComposerToolbar } from './chat-composer-toolbar';
import { ChatImagePreview } from './chat-image-preview';
import { ChatSkillPills } from './chat-skill-pills';
import { ChatSlashMenu } from './chat-slash-menu';
import { useAudioRecorder } from './use-audio-recorder';
import { useChatSlash } from './use-chat-slash';
import type { AgentSkill } from '@/lib/chat/chat-skills.types';
import type { AttachedChatImage } from '@/lib/chat/chat.types';

interface ChatComposerProps {
  layoutMode: 'centered' | 'docked';
  showNewChat?: boolean;
  draft: string;
  symbol: string;
  timeframe: string;
  modelName: string;
  providerLabel: string;
  needsKey: boolean;
  hydrated: boolean;
  streaming: boolean;
  loopRunning?: boolean;
  attachedImage: AttachedChatImage | null;
  onDraftChange: (v: string) => void;
  onSend: () => void;
  onStop: () => void;
  onNewChat?: () => void;
  onCaptureChart: () => boolean;
  onAttachImage: (img: AttachedChatImage | null) => void;
  onOpenSettings: () => void;
  onOpenSkillModal: (skill?: AgentSkill | null) => void;
}

const COMPOSER_SPRING = { type: 'spring' as const, stiffness: 360, damping: 34, mass: 0.85 };

export function ChatComposer(p: ChatComposerProps) {
  const reducedMotion = useReducedMotion();
  const fileRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const composerRef = useRef<HTMLDivElement>(null);
  const [dragOver, setDragOver] = useState(false);
  const [imgErr, setImgErr] = useState<string | null>(null);
  const draftRef = useRef(p.draft);
  draftRef.current = p.draft;

  const getDraft = useCallback(() => draftRef.current, []);
  const focusTextarea = useCallback(() => { setTimeout(() => textareaRef.current?.focus(), 0); }, []);
  const voice = useAudioRecorder(getDraft, p.onDraftChange, focusTextarea, Boolean(reducedMotion));
  const slash = useChatSlash({
    draft: p.draft, needsKey: p.needsKey, streaming: p.streaming,
    composerRef, textareaRef, onDraftChange: p.onDraftChange,
  });

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(132, Math.max(38, el.scrollHeight))}px`;
  }, [p.draft]);

  const ingestImageFile = async (file: File | null) => {
    if (!file) return;
    setImgErr(null);
    try { p.onAttachImage({ ...(await imageFileToPngAttachment(file)), source: 'file' }); }
    catch (err) { setImgErr(err instanceof Error ? err.message : 'Could not attach image.'); }
  };
  const handleCaptureChart = () => {
    setImgErr(null);
    if (!p.onCaptureChart()) setImgErr('Chart canvas is not ready yet.');
  };
  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (slash.handleSlashKeyDown(e)) return;
    if (e.key === 'Backspace' && !p.draft && slash.attachedIds.length > 0) {
      slash.detachSkill(slash.attachedIds[slash.attachedIds.length - 1]);
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && e.keyCode !== 229) {
      e.preventDefault();
      if (voice.status === 'idle') p.onSend();
    }
  };
  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const file = extractImageFileFromTransfer(e.clipboardData);
    if (!file) return;
    e.preventDefault(); void ingestImageFile(file);
  };
  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault(); setDragOver(false);
    const file = extractImageFileFromTransfer(e.dataTransfer);
    if (file) void ingestImageFile(file);
  };

  const isCentered = p.layoutMode === 'centered';
  const canSend = !p.needsKey && !p.streaming && voice.status === 'idle' && (Boolean(p.draft.trim()) || Boolean(p.attachedImage));
  const inlineErr = imgErr ?? voice.error;
  const placeholder = p.needsKey
    ? `Configure ${p.providerLabel} key in Settings…`
    : p.loopRunning
      ? 'Backtest Loop running — click Stop to cancel…'
      : isCentered ? `Ask ${p.modelName} about ${p.symbol} ${p.timeframe}… (/ for skills)` : `Reply to ${p.modelName}…`;

  return (
    <div
      ref={composerRef}
      onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
      onDragLeave={() => setDragOver(false)}
      onDrop={handleDrop}
      className={cn('shrink-0', isCentered ? 'w-full' : 'border-t border-white/[0.06] bg-surface px-3 pb-3 pt-2')}
    >
      <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="hidden" onChange={(e) => { const f = e.target.files?.[0] ?? null; e.target.value = ''; void ingestImageFile(f); }} />

      {p.hydrated && p.needsKey && (
        <div className="mb-2 flex items-center justify-between gap-2 rounded-[9px] border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-[11.5px] text-amber-200">
          <span className="inline-flex min-w-0 items-center gap-1.5 truncate"><KeyRound className="h-3.5 w-3.5 shrink-0 text-amber-300" /><span className="truncate">Add your {p.providerLabel} API key in Settings</span></span>
          <button type="button" onClick={p.onOpenSettings} className="shrink-0 rounded-[5px] bg-white px-2.5 py-1 text-[11px] font-semibold text-black hover:bg-neutral-200 cursor-pointer">Settings</button>
        </div>
      )}

      <div className="mb-1.5 flex items-center justify-between gap-2 px-0.5">
        {!isCentered && p.showNewChat && p.onNewChat && (
          <button type="button" onClick={p.onNewChat} disabled={p.streaming} title="Start a new chat (current chat is saved)" className="inline-flex items-center gap-1.5 rounded-[6px] px-1.5 py-0.5 text-[11.5px] font-medium text-ink-muted transition-colors hover:bg-white/[0.05] hover:text-white focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/45 disabled:opacity-35 cursor-pointer">
            <SquarePen className="h-3.5 w-3.5" />
            <span>New chat</span>
          </button>
        )}
        <button
          type="button" disabled={p.needsKey || p.streaming}
          aria-label="Open slash commands and skills (/)" aria-expanded={slash.slashOpen}
          title="Attach Agent Skill or run /loop (or type /)"
          onClick={slash.toggleManualSlash}
          className={cn(
            'ml-auto inline-flex items-center gap-1 rounded-[6px] px-1.5 py-0.5 text-[11.5px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/45 disabled:opacity-35 cursor-pointer',
            slash.slashOpen || slash.attachedIds.length > 0 ? 'bg-sky-400/12 text-sky-200' : 'text-ink-muted hover:bg-white/[0.05] hover:text-white',
          )}
        >
          <span className="inline-flex h-4 w-4 items-center justify-center rounded-[4px] border border-current/25 font-num text-[10px] font-semibold leading-none">/</span>
          <span>Command{slash.attachedIds.length > 0 ? ` (${slash.attachedIds.length})` : ''}</span>
        </button>
      </div>

      <motion.div
        data-chat-composer-box=""
        layoutId={reducedMotion ? undefined : 'tavi-chat-composer'}
        transition={reducedMotion ? { duration: 0 } : COMPOSER_SPRING}
        className={cn(
          'relative rounded-[14px] border bg-elevated p-2.5 shadow-[0_10px_28px_rgba(0,0,0,0.34)] transition-colors',
          dragOver ? 'border-line-focus bg-hover' : 'border-line focus-within:border-line-focus',
        )}
      >
        <ChatSlashMenu
          open={slash.slashOpen} placement={isCentered ? 'down' : 'up'} skills={slash.filteredSkills}
          attachedIds={slash.attachedIds} activeIndex={slash.safeSlashIdx} query={slash.query}
          onHighlight={slash.setSlashIdx} onSelect={slash.selectSkill}
          onEditSkill={(sk) => { slash.closeSlashMenu(); p.onOpenSkillModal(sk); }}
          onManageSkills={() => { slash.closeSlashMenu(); p.onOpenSkillModal(null); }}
        />

        <ChatSkillPills skills={slash.attachedSkills} onRemove={slash.detachSkill} />

        {p.attachedImage && (
          <ChatImagePreview image={p.attachedImage} onRetakeChart={handleCaptureChart} onRemove={() => p.onAttachImage(null)} />
        )}
        {inlineErr && (
          <div className="mb-2 flex items-center justify-between gap-2 rounded-[6px] border border-bear/45 bg-bear/10 px-2.5 py-1 text-[11px] text-bear-bright">
            <span className="min-w-0 flex-1">{inlineErr}</span>
            <button type="button" onClick={() => { setImgErr(null); voice.clearError(); }} aria-label="Dismiss error" className="shrink-0 cursor-pointer"><X className="h-3 w-3" /></button>
          </div>
        )}

        <textarea
          ref={textareaRef} rows={1} value={p.draft} disabled={p.needsKey}
          onChange={(e) => { slash.clearDismissed(); p.onDraftChange(e.target.value); }} onKeyDown={handleKeyDown} onPaste={handlePaste}
          placeholder={placeholder}
          className="min-h-[38px] max-h-[132px] w-full resize-none bg-transparent px-1 py-1 text-[13.5px] leading-[1.48] text-ink placeholder:text-ink-muted outline-none disabled:opacity-50"
        />

        <ChatComposerToolbar
          placement={isCentered ? 'down' : 'up'}
          hasAttachment={Boolean(p.attachedImage)}
          isChartAttached={p.attachedImage?.source === 'chart'}
          needsKey={p.needsKey}
          streaming={p.streaming}
          canSend={canSend}
          reducedMotion={Boolean(reducedMotion)}
          voiceStatus={voice.status}
          voiceElapsedSec={voice.elapsedSec}
          voiceDownloadPct={voice.downloadPct}
          voiceModelBytes={voice.modelBytes}
          voiceLevels={voice.levels}
          onPickImage={() => fileRef.current?.click()}
          onCaptureChart={handleCaptureChart}
          onOpenSettings={p.onOpenSettings}
          onStartVoice={() => void voice.startRecording()}
          onDownloadVoice={() => void voice.downloadAndStart()}
          onCancelVoice={voice.cancelRecording}
          onFinishVoice={voice.finishRecording}
          onSend={p.onSend}
          onStop={p.onStop}
        />
      </motion.div>
    </div>
  );
}
