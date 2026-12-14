import { memo, useRef, useState } from 'react';
import { AlertCircle, Camera, Check, Copy, Image as ImageIcon } from 'lucide-react';
import { motion } from 'motion/react';
import { formatAiModelDisplayName } from '@/lib/chat/ai-model-meta';
import { parseMessageBlocks } from '@/lib/chat/chat.types';
import { cn } from '@/lib/utils';
import { AiModelAvatar } from './ai-model-avatar';
import { ChatActivityTimeline } from './chat-activity-timeline';
import { CodeBlockCard, FormattedTextBlock } from './chat-message-blocks';
import type { AiProviderId, ChatMessage } from '@/lib/chat/chat.types';
import type { ChatContextMenuState } from './chat-context-menu';

interface ChatMessageItemProps {
  message: ChatMessage;
  fallbackProvider: AiProviderId;
  fallbackModel: string;
  isStreaming: boolean;
  animateEntrance?: boolean;
  onOpenAiSettings: () => void;
  onContextMenuRequest: (menu: ChatContextMenuState) => void;
}

const MSG_SPRING = { type: 'spring' as const, stiffness: 420, damping: 32, mass: 0.78 };

export const ChatMessageItem = memo(function ChatMessageItem({
  message,
  fallbackProvider,
  fallbackModel,
  isStreaming,
  animateEntrance = false,
  onOpenAiSettings,
  onContextMenuRequest,
}: ChatMessageItemProps) {
  const [copiedMsg, setCopiedMsg] = useState(false);
  const bodyRef = useRef<HTMLDivElement>(null);
  const isUser = message.role === 'user';
  const blocks = parseMessageBlocks(message.content);
  const msgProvider = message.provider ?? fallbackProvider;
  const msgModel = message.model ?? fallbackModel;
  const aiLabel = formatAiModelDisplayName(msgModel, msgProvider);
  const canCopyMessage = !isStreaming && message.content.trim().length > 0;

  const handleCopyMessage = async () => {
    try {
      await navigator.clipboard.writeText(message.content);
      setCopiedMsg(true);
      window.setTimeout(() => setCopiedMsg(false), 1400);
    } catch { /* clipboard unavailable */ }
  };

  const handleContextMenu = (e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const sel = window.getSelection()?.toString().trim() ?? '';
    onContextMenuRequest({
      x: e.clientX,
      y: e.clientY,
      selection: sel,
      messageContent: message.content || undefined,
      messageEl: bodyRef.current,
      isAssistant: !isUser,
    });
  };

  const Wrapper = animateEntrance ? motion.div : 'div';
  const wrapperMotion = animateEntrance
    ? { initial: { opacity: 0, y: 10, scale: 0.985 }, animate: { opacity: 1, y: 0, scale: 1 }, transition: MSG_SPRING }
    : {};

  if (isUser) {
    return (
      <Wrapper {...wrapperMotion} className="group flex flex-col items-end gap-1.5">
        <div
          ref={bodyRef}
          onContextMenu={handleContextMenu}
          className="max-w-[92%] rounded-[10px] border border-white/12 bg-[#16161b] px-3.5 py-2.5 text-[13px] leading-[1.55] text-white shadow-sm select-text"
        >
          {message.imagePreviewUrl && (
            <img
              src={message.imagePreviewUrl}
              alt={message.imageName || 'Attached image'}
              className="mb-2 max-h-[150px] w-auto rounded-[6px] border border-white/15 object-contain"
            />
          )}
          <div className="whitespace-pre-wrap break-words">{message.content}</div>
          {(message.hasChartPng || message.symbol) && (
            <div className="mt-1.5 flex items-center justify-end gap-1.5 font-num text-[10px] text-ink-muted">
              {message.hasChartPng && (
                <span className="inline-flex items-center gap-1 rounded-[3px] border border-white/10 bg-black/40 px-1.5 py-0.25 text-ink-secondary">
                  {message.imageName && !message.imageName.endsWith('chart') ? <ImageIcon className="h-2.5 w-2.5" /> : <Camera className="h-2.5 w-2.5" />}
                  <span>{message.imageName ? 'IMG' : 'Chart'}</span>
                </span>
              )}
              {message.symbol && <span>{message.symbol} {message.timeframe}</span>}
            </div>
          )}
        </div>
      </Wrapper>
    );
  }

  return (
    <Wrapper {...wrapperMotion} className="group flex flex-col items-start gap-1">
      <div className="flex w-full items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <AiModelAvatar model={msgModel} provider={msgProvider} size="xs" />
          <span className="truncate text-[12px] font-semibold tracking-[-0.01em] text-ink">{aiLabel}</span>
          {message.symbol && (
            <span className="shrink-0 font-num text-[10.5px] text-ink-muted">
              {message.symbol} {message.timeframe}
            </span>
          )}
        </div>

        {canCopyMessage && (
          <motion.button
            type="button"
            whileTap={{ scale: 0.92 }}
            onClick={() => void handleCopyMessage()}
            title="Copy message"
            className={cn(
              'inline-flex shrink-0 items-center gap-1 rounded-[4px] border border-transparent px-1.5 py-0.5 text-[10.5px] transition-opacity cursor-pointer',
              copiedMsg
                ? 'border-bull/45 bg-bull/12 text-bull-bright opacity-100'
                : 'text-ink-muted opacity-0 hover:border-line hover:bg-hover hover:text-ink group-hover:opacity-100',
            )}
          >
            {copiedMsg ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
            <span>{copiedMsg ? 'Copied' : 'Copy'}</span>
          </motion.button>
        )}
      </div>

      <ChatActivityTimeline message={message} isStreaming={isStreaming} />

      <div
        ref={bodyRef}
        onContextMenu={handleContextMenu}
        className="w-full break-words pl-0.5 text-[13px] leading-[1.64] text-[#e6e6eb] select-text"
      >
        {blocks.map((b, idx) =>
          b.kind === 'code' ? (
            <CodeBlockCard key={idx} lang={b.lang ?? 'text'} code={b.content} isPine={Boolean(b.isPine)} />
          ) : (
            <FormattedTextBlock key={idx} text={b.content} />
          ),
        )}

        {isStreaming && blocks.length > 0 && (
          <span className="ml-0.5 inline-block h-[13px] w-[6px] translate-y-[2px] animate-pulse rounded-[1px] bg-white/80 align-baseline" />
        )}

        {message.error && (
          <div className="mt-2 flex flex-col gap-2 rounded-[8px] border border-bear/45 bg-bear/10 p-3 text-[12px] text-bear-bright">
            <div className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span className="leading-snug">{message.error}</span>
            </div>
            <button
              type="button"
              onClick={onOpenAiSettings}
              className="self-start rounded-[5px] border border-bear/45 bg-surface px-2.5 py-1 text-[11px] font-medium text-ink hover:border-line-focus cursor-pointer"
            >
              Open AI Chat Settings
            </button>
          </div>
        )}
      </div>
    </Wrapper>
  );
});
