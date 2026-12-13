import { useCallback, useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Trash2 } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { getSymbolSpec } from '@/constants/symbols';
import { agentClient } from '@/lib/bridge/agent-client';
import { formatAiModelDisplayName } from '@/lib/chat/ai-model-meta';
import { CHAT_QUICK_PROMPTS } from '@/lib/chat/chat.types';
import { useAgentStore } from '@/stores/agent-state';
import { useChatStore } from '@/stores/chat-state';
import { useEconomicCalendarStore } from '@/stores/economic-calendar-state';
import { useWorkspaceStore } from '@/stores/workspace-state';
import { AiModelAvatar } from './ai-model-avatar';
import { ChatComposer } from './chat-composer';
import { ChatMessageItem } from './chat-message-item';
import { ChatModelPicker } from './chat-model-picker';
import { GhostScenarioCard } from './ghost-scenario-card';
import { useChatLazyScroll } from './use-chat-lazy-scroll';

export function AgentChatView() {
  const symbol = useWorkspaceStore((s) => s.symbol);
  const timeframe = useWorkspaceStore((s) => s.timeframe);
  const bridgeConnected = useWorkspaceStore((s) => s.bridge.connected);
  const ghostVisible = useWorkspaceStore((s) => s.ghostSetupVisible);
  const toggleGhost = useWorkspaceStore((s) => s.toggleGhostSetup);
  const loadTicketPreset = useWorkspaceStore((s) => s.loadTicketPreset);
  const openSettingsModal = useWorkspaceStore((s) => s.openSettingsModal);

  const proposedGhost = useAgentStore((s) => s.proposedGhost);
  const setProposedGhost = useAgentStore((s) => s.setProposedGhost);

  const hydrated = useChatStore((s) => s.hydrated);
  const config = useChatStore((s) => s.config);
  const presets = useChatStore((s) => s.presets);
  const keyStatuses = useChatStore((s) => s.keyStatuses);
  const messages = useChatStore((s) => s.messages);
  const streaming = useChatStore((s) => s.streaming);
  const activeRequestId = useChatStore((s) => s.activeRequestId);
  const attachedImage = useChatStore((s) => s.attachedImage);
  const hydrate = useChatStore((s) => s.hydrate);
  const captureChartAttachment = useChatStore((s) => s.captureChartAttachment);
  const setAttachedImage = useChatStore((s) => s.setAttachedImage);
  const updateConfig = useChatStore((s) => s.updateConfig);
  const sendMessage = useChatStore((s) => s.sendMessage);
  const stopStream = useChatStore((s) => s.stopStream);
  const clearHistory = useChatStore((s) => s.clearHistory);

  const [draft, setDraft] = useState('');
  const openAiSettings = useCallback(() => openSettingsModal('ai'), [openSettingsModal]);
  const feed = useChatLazyScroll(messages, streaming);

  useEffect(() => { void hydrate(); }, [hydrate]);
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
  const spec = getSymbolSpec(symbol);

  const handleSend = () => {
    if ((!draft.trim() && !attachedImage) || streaming || needsKey) return;
    const text = draft;
    setDraft('');
    feed.pinToBottom();
    void sendMessage(text);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <div className="flex shrink-0 items-center gap-1.5 border-b border-line bg-surface-deep px-2.5 py-1.5">
        <ChatModelPicker onOpenSettings={openAiSettings} />
        {messages.length > 0 && (
          <button
            type="button"
            onClick={clearHistory}
            disabled={streaming}
            title="Clear chat history"
            aria-label="Clear chat history"
            className="flex h-[24px] w-[24px] shrink-0 items-center justify-center rounded-[4px] border border-line text-ink-muted transition-colors hover:border-bear/50 hover:text-bear-bright disabled:opacity-40 cursor-pointer"
          >
            <Trash2 className="h-3 w-3" />
          </button>
        )}
      </div>

      <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
        <div
          ref={feed.scrollRef}
          onScroll={feed.handleFeedScroll}
          className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto p-2.5"
        >
          {feed.hiddenCount > 0 && (
            <button
              type="button"
              onClick={feed.loadOlderMessages}
              className="mx-auto inline-flex items-center gap-1 rounded-full border border-line bg-surface-deep px-2.5 py-1 font-num text-[9.5px] text-ink-muted transition-colors hover:border-line-focus hover:text-ink cursor-pointer"
            >
              <ArrowUp className="h-2.5 w-2.5" />
              <span>Load earlier messages ({feed.hiddenCount})</span>
            </button>
          )}

          <AnimatePresence>
            {proposedGhost && (
              <motion.div
                key={proposedGhost.id}
                initial={{ opacity: 0, y: -6, scale: 0.985 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -6, scale: 0.985 }}
                transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
              >
                <GhostScenarioCard
                  ghost={proposedGhost}
                  spec={spec}
                  ghostVisible={ghostVisible}
                  onToggleGhost={toggleGhost}
                  onDismiss={() => { setProposedGhost(null); void agentClient.clearGhost(); }}
                  onLoadTicket={(g) => loadTicketPreset({ symbol: g.symbol, side: g.side, orderType: g.orderType, entry: g.entry, sl: g.sl, tp: g.tp, lots: g.lots })}
                />
              </motion.div>
            )}
          </AnimatePresence>

          {messages.length === 0 && (
            <div className="mt-1 space-y-2">
              <div className="flex items-start gap-2 rounded-[5px] border border-line bg-surface-deep p-2.5 text-[10.5px] leading-relaxed text-ink-secondary">
                <AiModelAvatar model={config.model} provider={config.provider} size="md" className="mt-0.5" />
                <div className="min-w-0 flex-1">
                  <div className="font-num text-[10px] font-semibold text-ink">{activeModelName}</div>
                  <p className="mt-0.5 m-0">
                    Ask about <span className="font-medium text-ink">{symbol} ({timeframe})</span> structure, pinned drawings, chart visuals, or draft a Pine Script v5 strategy.
                  </p>
                </div>
              </div>
              {!needsKey && (
                <div className="grid grid-cols-2 gap-1.5">
                  {CHAT_QUICK_PROMPTS.map((q) => (
                    <button
                      key={q.id}
                      type="button"
                      disabled={streaming}
                      onClick={() => void sendMessage(q.prompt(symbol, timeframe))}
                      className="rounded-[4px] border border-line bg-elevated px-2 py-1.5 text-left text-[10px] font-medium text-ink-secondary transition-colors hover:border-line-focus hover:text-ink cursor-pointer"
                    >
                      {q.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {feed.visibleMessages.map((msg) => (
            <ChatMessageItem
              key={msg.id}
              message={msg}
              fallbackProvider={config.provider}
              fallbackModel={config.model}
              isStreaming={streaming && msg.id === activeRequestId}
              animateEntrance={feed.isFreshMessage(msg.id)}
              onOpenAiSettings={openAiSettings}
            />
          ))}
        </div>

        <AnimatePresence>
          {feed.showJumpDown && (
            <motion.button
              type="button"
              initial={{ opacity: 0, y: 8, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.94 }}
              transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
              onClick={() => feed.scrollToLatest(true)}
              className="absolute bottom-2.5 left-1/2 z-20 inline-flex -translate-x-1/2 items-center gap-1 rounded-full border border-line-focus bg-[#121212]/95 px-2.5 py-1 font-num text-[9.5px] font-medium text-ink shadow-lg backdrop-blur-sm hover:bg-hover cursor-pointer"
            >
              <ArrowDown className="h-3 w-3" />
              <span>Latest</span>
            </motion.button>
          )}
        </AnimatePresence>
      </div>

      <ChatComposer
        draft={draft}
        symbol={symbol}
        timeframe={timeframe}
        modelName={activeModelName}
        providerLabel={activePreset?.label ?? config.provider}
        needsKey={needsKey}
        hydrated={hydrated}
        streaming={streaming}
        attachedImage={attachedImage}
        enableTools={config.enableTools}
        onDraftChange={setDraft}
        onSend={handleSend}
        onStop={() => void stopStream()}
        onCaptureChart={captureChartAttachment}
        onAttachImage={setAttachedImage}
        onToggleTools={() => void updateConfig({ enableTools: !config.enableTools })}
        onOpenSettings={openAiSettings}
      />
    </div>
  );
}
