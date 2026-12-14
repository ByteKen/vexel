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
import { ChatContextMenu } from './chat-context-menu';
import { ChatMessageItem } from './chat-message-item';
import { ChatModelPicker } from './chat-model-picker';
import { GhostScenarioCard } from './ghost-scenario-card';
import { useChatLazyScroll } from './use-chat-lazy-scroll';
import type { ChatContextMenuState } from './chat-context-menu';

const FLOAT_SPRING = { type: 'spring' as const, stiffness: 460, damping: 32, mass: 0.7 };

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
  const [contextMenu, setContextMenu] = useState<ChatContextMenuState | null>(null);
  const openAiSettings = useCallback(() => openSettingsModal('ai'), [openSettingsModal]);
  const handleContextMenuRequest = useCallback((menu: ChatContextMenuState) => setContextMenu(menu), []);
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

  const handleQuoteReply = useCallback((quoted: string) => {
    setDraft((prev) => (prev ? `${quoted}${prev}` : quoted));
  }, []);

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <div className="flex shrink-0 items-center gap-1.5 border-b border-line bg-surface-deep px-3 py-2">
        <ChatModelPicker onOpenSettings={openAiSettings} />
        {messages.length > 0 && (
          <motion.button
            type="button"
            whileTap={{ scale: 0.92 }}
            onClick={clearHistory}
            disabled={streaming}
            title="Clear chat history"
            aria-label="Clear chat history"
            className="flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-[5px] border border-line text-ink-muted transition-colors hover:border-bear/50 hover:text-bear-bright disabled:opacity-40 cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </motion.button>
        )}
      </div>

      <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
        <div
          ref={feed.scrollRef}
          onScroll={feed.handleFeedScroll}
          onContextMenu={(e) => {
            e.preventDefault();
            const sel = window.getSelection()?.toString().trim() ?? '';
            if (sel) setContextMenu({ x: e.clientX, y: e.clientY, selection: sel });
          }}
          className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-3.5 py-3.5"
        >
          {feed.hiddenCount > 0 && (
            <button
              type="button"
              onClick={feed.loadOlderMessages}
              className="mx-auto inline-flex items-center gap-1.5 rounded-full border border-line bg-surface-deep px-3 py-1 font-num text-[11px] text-ink-muted transition-colors hover:border-line-focus hover:text-ink cursor-pointer"
            >
              <ArrowUp className="h-3 w-3" />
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
                transition={FLOAT_SPRING}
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
            <div className="mt-2 space-y-3">
              <div className="flex items-start gap-2.5 rounded-[8px] border border-white/10 bg-[#0d0d10] p-3.5 text-[12.5px] leading-[1.55] text-ink-secondary">
                <AiModelAvatar model={config.model} provider={config.provider} size="md" className="mt-0.5" />
                <div className="min-w-0 flex-1">
                  <div className="text-[12.5px] font-semibold text-white">{activeModelName}</div>
                  <p className="mt-1 m-0">
                    Ask about <span className="font-medium text-ink">{symbol} ({timeframe})</span> structure, session windows, chart visuals, or draft a Pine Script v5 strategy.
                  </p>
                </div>
              </div>
              {!needsKey && (
                <div className="grid grid-cols-2 gap-2">
                  {CHAT_QUICK_PROMPTS.map((q) => (
                    <motion.button
                      key={q.id}
                      type="button"
                      whileHover={{ y: -1 }}
                      whileTap={{ scale: 0.97 }}
                      disabled={streaming}
                      onClick={() => void sendMessage(q.prompt(symbol, timeframe))}
                      className="rounded-[7px] border border-white/10 bg-[#111115] px-3 py-2 text-left text-[12px] font-medium text-ink-secondary transition-colors hover:border-white/25 hover:text-white cursor-pointer"
                    >
                      {q.label}
                    </motion.button>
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
              onContextMenuRequest={handleContextMenuRequest}
            />
          ))}
        </div>

        <AnimatePresence>
          {feed.showJumpDown && (
            <motion.button
              type="button"
              initial={{ opacity: 0, y: 10, scale: 0.92 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10, scale: 0.92 }}
              transition={FLOAT_SPRING}
              onClick={() => feed.scrollToLatest(true)}
              className="absolute bottom-3 left-1/2 z-20 inline-flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-white/20 bg-[#121216]/95 px-3 py-1 font-num text-[11px] font-medium text-ink shadow-xl backdrop-blur-md hover:bg-hover cursor-pointer"
            >
              <ArrowDown className="h-3.5 w-3.5" />
              <span>Latest</span>
            </motion.button>
          )}
        </AnimatePresence>
      </div>

      <AnimatePresence>
        {contextMenu && (
          <ChatContextMenu
            menu={contextMenu}
            onClose={() => setContextMenu(null)}
            onQuoteReply={handleQuoteReply}
          />
        )}
      </AnimatePresence>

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
