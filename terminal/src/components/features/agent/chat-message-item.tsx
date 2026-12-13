import { memo, useState } from 'react';
import { AlertCircle, Camera, Check, Copy, Image as ImageIcon, Loader2, User, Wrench } from 'lucide-react';
import { motion } from 'motion/react';
import { formatAiModelDisplayName } from '@/lib/chat/ai-model-meta';
import { describeChatActivity } from '@/lib/chat/chat-stream-utils';
import { parseMessageBlocks } from '@/lib/chat/chat.types';
import { cn } from '@/lib/utils';
import { AiModelAvatar } from './ai-model-avatar';
import { CodeBlockCard, FormattedTextBlock } from './chat-message-blocks';
import type { AiProviderId, ChatMessage } from '@/lib/chat/chat.types';

interface ChatMessageItemProps {
  message: ChatMessage;
  fallbackProvider: AiProviderId;
  fallbackModel: string;
  isStreaming: boolean;
  animateEntrance?: boolean;
  onOpenAiSettings: () => void;
}

export const ChatMessageItem = memo(function ChatMessageItem({
  message,
  fallbackProvider,
  fallbackModel,
  isStreaming,
  animateEntrance = false,
  onOpenAiSettings,
}: ChatMessageItemProps) {
  const [copiedMsg, setCopiedMsg] = useState(false);
  const isUser = message.role === 'user';
  const blocks = parseMessageBlocks(message.content);
  const msgProvider = message.provider ?? fallbackProvider;
  const msgModel = message.model ?? fallbackModel;
  const aiLabel = formatAiModelDisplayName(msgModel, msgProvider);
  const activityLabel = isStreaming ? describeChatActivity(message) : '';
  const isDone = !isUser && !isStreaming && !message.error && (blocks.length > 0 || (message.tools?.length ?? 0) > 0);
  const canCopyMessage = !isStreaming && message.content.trim().length > 0;

  const handleCopyMessage = async () => {
    try {
      await navigator.clipboard.writeText(message.content);
      setCopiedMsg(true);
      window.setTimeout(() => setCopiedMsg(false), 1400);
    } catch { /* clipboard unavailable */ }
  };

  const Wrapper = animateEntrance ? motion.div : 'div';
  const wrapperMotion = animateEntrance
    ? { initial: { opacity: 0, y: 6 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.14, ease: [0.22, 1, 0.36, 1] as const } }
    : {};

  return (
    <Wrapper
      {...wrapperMotion}
      className={cn('group flex flex-col gap-1', isUser ? 'items-end' : 'items-start')}
    >
      <div className="flex w-full items-center justify-between gap-1.5 font-num text-[9.5px] text-ink-muted">
        <div className={cn('flex min-w-0 items-center gap-1.5', isUser && 'ml-auto')}>
          {isUser ? (
            <>
              <User className="h-3 w-3" />
              <span>You</span>
            </>
          ) : (
            <>
              <AiModelAvatar model={msgModel} provider={msgProvider} size="xs" />
              <span className="truncate font-medium text-ink-secondary">{aiLabel}</span>
            </>
          )}
          {message.symbol && <span className="shrink-0">· {message.symbol} {message.timeframe}</span>}
          {!isUser && isStreaming && (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-[3px] border border-amber-500/45 bg-amber-500/12 px-1.5 py-0.25 text-[8.5px] font-medium text-amber-200">
              <Loader2 className="h-2.5 w-2.5 animate-spin text-amber-300" />
              <span>Working</span>
            </span>
          )}
          {isDone && (
            <span
              title="Response complete"
              className="inline-flex shrink-0 items-center gap-0.5 text-[8.5px] text-bull-bright/80"
            >
              <Check className="h-2.5 w-2.5" />
              <span>Done</span>
            </span>
          )}
          {message.hasChartPng && (
            <span className="inline-flex shrink-0 items-center gap-0.5 rounded-[2px] border border-line bg-elevated px-1 text-[8.5px] text-ink-secondary">
              {message.imageName && !message.imageName.endsWith('chart')
                ? <ImageIcon className="h-2 w-2" />
                : <Camera className="h-2 w-2" />}
              <span>{message.imageName ? 'IMG' : 'PNG'}</span>
            </span>
          )}
        </div>

        {canCopyMessage && (
          <button
            type="button"
            onClick={() => void handleCopyMessage()}
            title="Copy full message"
            className={cn(
              'inline-flex shrink-0 items-center gap-1 rounded-[3px] border border-transparent px-1.5 py-0.25 text-[8.5px] transition-opacity cursor-pointer',
              copiedMsg
                ? 'border-bull/45 bg-bull/10 text-bull-bright opacity-100'
                : 'text-ink-muted opacity-0 hover:border-line hover:bg-hover hover:text-ink group-hover:opacity-100',
            )}
          >
            {copiedMsg ? <Check className="h-2.5 w-2.5" /> : <Copy className="h-2.5 w-2.5" />}
            <span>{copiedMsg ? 'Copied' : 'Copy'}</span>
          </button>
        )}
      </div>

      {/* Tool call trace pills */}
      {!isUser && message.tools && message.tools.length > 0 && (
        <div className="flex w-full flex-wrap gap-1">
          {message.tools.map((t) => (
            <span
              key={t.callId}
              title={
                t.status === 'error' && t.name === 'fetch_webpage'
                  ? 'Blocked by site (Cloudflare/bot protection, paywall, or JS-only) — analyst used other open sources'
                  : t.summary || t.name
              }
              className={cn(
                'inline-flex items-center gap-1 rounded-[3px] border px-1.5 py-0.5 font-num text-[9px] transition-colors duration-200',
                t.status === 'running'
                  ? 'border-amber-500/45 bg-amber-500/10 text-amber-200 animate-pulse'
                  : t.status === 'error'
                    ? 'border-bear/45 bg-bear/10 text-bear-bright'
                    : 'border-line bg-surface-deep text-ink-secondary',
              )}
            >
              {t.status === 'running' ? (
                <Loader2 className="h-2.5 w-2.5 animate-spin" />
              ) : t.status === 'error' ? (
                <AlertCircle className="h-2.5 w-2.5" />
              ) : (
                <Wrench className="h-2.5 w-2.5 text-bull-bright" />
              )}
              <span>{t.name}</span>
              {t.summary && <span className="text-ink-muted">· {t.summary}</span>}
            </span>
          ))}
        </div>
      )}

      <div
        data-allow-copy="true"
        className={cn(
          'max-w-full select-text cursor-text rounded-[6px] border px-2.5 py-2 text-[11px] leading-[1.48] break-words transition-colors duration-150',
          isUser
            ? 'w-fit max-w-[92%] border-white/25 bg-elevated text-ink'
            : 'w-full border-line bg-surface-deep text-[#dedede]',
        )}
      >
        {message.imagePreviewUrl && (
          <div className="mb-1.5 overflow-hidden rounded-[4px] border border-line bg-surface">
            <img
              src={message.imagePreviewUrl}
              alt={message.imageName ?? 'Attached image'}
              className="max-h-[150px] w-auto max-w-full object-contain"
            />
          </div>
        )}
        {blocks.length > 0 ? (
          blocks.map((b, idx) =>
            b.kind === 'code' ? (
              <CodeBlockCard key={idx} lang={b.lang || 'text'} code={b.content} isPine={Boolean(b.isPine)} />
            ) : (
              <FormattedTextBlock key={idx} text={b.content} />
            ),
          )
        ) : isStreaming ? (
          <span className="inline-flex items-center gap-1.5 font-num text-[10px] text-ink-muted">
            <span>Thinking</span>
            <span className="inline-flex items-center gap-0.5">
              {[0, 1, 2].map((d) => (
                <motion.span
                  key={d}
                  animate={{ opacity: [0.25, 1, 0.25], y: [0, -1.5, 0] }}
                  transition={{ duration: 0.9, repeat: Infinity, delay: d * 0.16, ease: 'easeInOut' }}
                  className="h-1 w-1 rounded-full bg-ink-secondary"
                />
              ))}
            </span>
          </span>
        ) : null}

        {isStreaming && blocks.length > 0 && (
          <div className="mt-2 flex items-center gap-1.5 border-t border-line-muted pt-1.5 font-num text-[9.5px] text-amber-200/90">
            <Loader2 className="h-2.5 w-2.5 shrink-0 animate-spin text-amber-300" />
            <span className="truncate">{activityLabel}</span>
          </div>
        )}

        {message.error && (
          <div className="mt-1.5 flex flex-col gap-1.5 rounded-[4px] border border-bear/45 bg-bear/12 p-2 text-[10px] text-bear-bright">
            <span className="inline-flex items-start gap-1.5">
              <AlertCircle className="mt-0.5 h-3 w-3 shrink-0" />
              <span>{message.error}</span>
            </span>
            <button
              type="button"
              onClick={onOpenAiSettings}
              className="w-fit rounded-[3px] border border-line-focus bg-surface px-2 py-0.5 text-[9.5px] font-medium text-ink hover:bg-hover cursor-pointer"
            >
              Open AI Chat Settings
            </button>
          </div>
        )}
      </div>
    </Wrapper>
  );
});
