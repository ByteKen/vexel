import { useCallback, useEffect, useState } from 'react';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from 'motion/react';
import { formatAiModelDisplayName } from '@/lib/chat/ai-model-meta';
import { useBacktestLoopStore } from '@/stores/backtest-loop-state';
import { useChatSkillsStore } from '@/stores/chat-skills-state';
import { useChatStore } from '@/stores/chat-state';
import { useEconomicCalendarStore } from '@/stores/economic-calendar-state';
import { useWorkspaceStore } from '@/stores/workspace-state';
import { ChatActionDock } from './chat-action-dock';
import { ChatComposer } from './chat-composer';
import { ChatContextMenu } from './chat-context-menu';
import { ChatEmptyHero } from './chat-empty-hero';
import { ChatMessageItem } from './chat-message-item';
import { ChatSkillModal } from './chat-skill-modal';
import { useChatLazyScroll } from './use-chat-lazy-scroll';
import type { AgentSkill } from '@/lib/chat/chat-skills.types';
import type { ChatContextMenuState } from './chat-context-menu';

const FLOAT_SPRING = { type: 'spring' as const, stiffness: 460, damping: 32, mass: 0.7 };

export function AgentChatView() {
  const reducedMotion = useReducedMotion();
  const symbol = useWorkspaceStore((s) => s.symbol);
  const timeframe = useWorkspaceStore((s) => s.timeframe);
  const bridgeConnected = useWorkspaceStore((s) => s.bridge.connected);
  const openSettingsModal = useWorkspaceStore((s) => s.openSettingsModal);

  const hydrated = useChatStore((s) => s.hydrated);
  const config = useChatStore((s) => s.config);
  const presets = useChatStore((s) => s.presets);
  const keyStatuses = useChatStore((s) => s.keyStatuses);
  const threads = useChatStore((s) => s.threads);
  const messages = useChatStore((s) => s.messages);
  const streaming = useChatStore((s) => s.streaming);
  const activeRequestId = useChatStore((s) => s.activeRequestId);
  const attachedImage = useChatStore((s) => s.attachedImage);
  const aiLoopRunning = useBacktestLoopStore((s) => s.phase === 'running' && s.config.mode === 'ai_discovery');
  const agentBusy = streaming || aiLoopRunning;
  const chat = useChatStore.getState();

  const [draft, setDraft] = useState('');
  const [contextMenu, setContextMenu] = useState<ChatContextMenuState | null>(null);
  const [skillModal, setSkillModal] = useState<{ open: boolean; skill?: AgentSkill | null }>({ open: false });
  const openAiSettings = useCallback(() => openSettingsModal('ai'), [openSettingsModal]);
  const openSkillModal = useCallback((skill?: AgentSkill | null) => setSkillModal({ open: true, skill: skill ?? null }), []);
  const handleContextMenuRequest = useCallback((menu: ChatContextMenuState) => setContextMenu(menu), []);
  const feed = useChatLazyScroll(messages, agentBusy);

  useEffect(() => { void useChatStore.getState().hydrate(); }, []);
  useEffect(() => {
    if (!bridgeConnected) return;
    const cal = useEconomicCalendarStore.getState();
    void cal.ensureWeek('this');
    void cal.ensureWeek('next');
  }, [bridgeConnected]);

  const activePreset = presets.find((p) => p.id === config.provider) ?? presets[0];
  const keyStatus = keyStatuses.find((k) => k.provider === config.provider);
  const needsKey = Boolean(activePreset?.requiresKey && !keyStatus?.configured);
  const activeModelName = formatAiModelDisplayName(config.model, config.provider);
  const isEmpty = messages.length === 0;

  const handleSend = () => {
    if ((!draft.trim() && !attachedImage) || agentBusy || needsKey) return;
    let text = draft;
    const slashLead = text.trim().match(/^\/([a-z0-9-]+)(?:\s+([\s\S]*))?$/i);
    if (slashLead) {
      const slug = slashLead[1].toLowerCase();
      const skill = useChatSkillsStore.getState().skills.find((sk) => sk.slug === slug);
      if (skill) {
        useChatSkillsStore.getState().attachSkill(skill.id);
        text = slashLead[2]?.trim() || `Run /${skill.slug} on ${symbol} ${timeframe}.`;
      }
    }
    setDraft('');
    feed.pinToBottom();
    void chat.sendMessage(text);
  };

  const handleQuickPrompt = useCallback((prompt: string) => {
    if (agentBusy || needsKey) return;
    feed.pinToBottom();
    void useChatStore.getState().sendMessage(prompt);
  }, [agentBusy, needsKey, feed]);

  const handleQuoteReply = useCallback((quoted: string) => {
    setDraft((prev) => (prev ? `${quoted}${prev}` : quoted));
  }, []);

  const composerShared = {
    draft, symbol, timeframe, modelName: activeModelName, providerLabel: activePreset?.label ?? config.provider,
    needsKey, hydrated, streaming: agentBusy, loopRunning: aiLoopRunning, attachedImage,
    onDraftChange: setDraft, onSend: handleSend, onStop: () => void chat.stopStream(),
    onCaptureChart: chat.captureChartAttachment, onAttachImage: chat.setAttachedImage,
    onOpenSettings: openAiSettings, onOpenSkillModal: openSkillModal,
  };
  const latestThread = threads[0] ?? null;
  const latestAssistantId = [...messages].reverse().find((m) => m.role === 'assistant')?.id ?? null;

  return (
    <LayoutGroup id="tavi-chat">
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-surface">
        {isEmpty ? (
          <ChatEmptyHero
            symbol={symbol} timeframe={timeframe} needsKey={needsKey} streaming={streaming}
            latestThread={latestThread}
            onQuickPrompt={handleQuickPrompt} onResumeLatest={latestThread ? () => chat.selectThread(latestThread.id) : undefined}
            composer={<ChatComposer {...composerShared} layoutMode="centered" />}
          />
        ) : (
          <>
            <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
              <div
                ref={feed.scrollRef}
                onScroll={feed.handleFeedScroll}
                onContextMenu={(e) => {
                  e.preventDefault();
                  const sel = window.getSelection()?.toString().trim() ?? '';
                  if (sel) setContextMenu({ x: e.clientX, y: e.clientY, selection: sel });
                }}
                className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-4 py-4"
              >
                {feed.hiddenCount > 0 && (
                  <button
                    type="button"
                    onClick={feed.loadOlderMessages}
                    className="mx-auto inline-flex items-center gap-1.5 rounded-full border border-line bg-surface-deep px-3 py-1 font-num text-[11px] text-ink-muted transition-colors hover:border-line-focus hover:text-ink focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/45 cursor-pointer"
                  >
                    <ArrowUp className="h-3 w-3" />
                    <span>Load earlier messages ({feed.hiddenCount})</span>
                  </button>
                )}

                {feed.visibleMessages.map((msg) => (
                  <ChatMessageItem
                    key={msg.id}
                    message={msg}
                    fallbackProvider={config.provider}
                    fallbackModel={config.model}
                    activeSymbol={symbol}
                    activeTimeframe={timeframe}
                    isStreaming={streaming && msg.id === activeRequestId}
                    isLatestAssistant={msg.id === latestAssistantId}
                    animateEntrance={feed.isFreshMessage(msg.id)}
                    onOpenAiSettings={openAiSettings}
                    onContextMenuRequest={handleContextMenuRequest}
                    onQuoteReply={handleQuoteReply}
                    onSubmitQuestionAnswer={chat.submitQuestionAnswer}
                    onRevealTick={feed.followIfPinned}
                  />
                ))}
              </div>

              <AnimatePresence>
                {feed.showJumpDown && (
                  <motion.button
                    type="button"
                    initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 10, scale: 0.92 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 10, scale: 0.92 }}
                    transition={reducedMotion ? { duration: 0.1 } : FLOAT_SPRING}
                    onClick={() => feed.scrollToLatest(true)}
                    className="absolute bottom-3 left-1/2 z-20 inline-flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-white/20 bg-elevated/95 px-3 py-1 font-num text-[11px] font-medium text-ink shadow-xl backdrop-blur-md hover:bg-hover focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/45 cursor-pointer"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                    <span>Latest</span>
                  </motion.button>
                )}
              </AnimatePresence>
            </div>

            <ChatActionDock
              messages={messages}
              activeSymbol={symbol}
              activeTimeframe={timeframe}
              streamingRequestId={streaming ? activeRequestId : null}
            />

            <ChatComposer
              {...composerShared}
              layoutMode="docked"
              showNewChat={messages.length > 0}
              onNewChat={chat.startNewChat}
            />
          </>
        )}

        <ChatSkillModal
          open={skillModal.open}
          initialSkill={skillModal.skill}
          onClose={() => setSkillModal({ open: false, skill: null })}
        />

        <AnimatePresence>
          {contextMenu && (
            <ChatContextMenu
              menu={contextMenu}
              onClose={() => setContextMenu(null)}
              onQuoteReply={handleQuoteReply}
            />
          )}
        </AnimatePresence>
      </div>
    </LayoutGroup>
  );
}
