import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search, SlidersHorizontal, X } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { StatusDot } from '@/components/ui/status-dot';
import {
  formatAiModelDisplayName,
  getProviderSortRank,
  sortModelsByBrandOrder,
} from '@/lib/chat/ai-model-meta';
import { cn } from '@/lib/utils';
import { useChatStore } from '@/stores/chat-state';
import { AiModelAvatar } from './ai-model-avatar';
import { ChatReasoningBar, formatReasoningBadge } from './chat-reasoning-bar';
import type { AiProviderId, ReasoningEffort } from '@/lib/chat/chat.types';

interface ChatModelPickerProps {
  onOpenSettings: () => void;
  compact?: boolean;
  placement?: 'up' | 'down';
}

export function ChatModelPicker({ onOpenSettings, compact = false, placement = 'down' }: ChatModelPickerProps) {
  const reducedMotion = useReducedMotion();
  const config = useChatStore((s) => s.config);
  const presets = useChatStore((s) => s.presets);
  const savedCustomModels = useChatStore((s) => s.savedCustomModels);
  const keyStatuses = useChatStore((s) => s.keyStatuses);
  const updateConfig = useChatStore((s) => s.updateConfig);
  const removeCustomModel = useChatStore((s) => s.removeCustomModel);

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const rootRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) { setQuery(''); return; }
    const focusTimer = window.setTimeout(() => searchRef.current?.focus(), 40);
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const keyMap = useMemo(() => new Map(keyStatuses.map((k) => [k.provider, k.configured])), [keyStatuses]);

  const orderedPresets = useMemo(() => {
    return [...presets].sort((a, b) => {
      const aReady = !a.requiresKey || Boolean(keyMap.get(a.id));
      const bReady = !b.requiresKey || Boolean(keyMap.get(b.id));
      if (aReady !== bReady) return aReady ? -1 : 1;
      return getProviderSortRank(a.id) - getProviderSortRank(b.id);
    });
  }, [presets, keyMap]);

  const needle = query.trim().toLowerCase();
  const groups = useMemo(() => {
    return orderedPresets
      .map((preset) => {
        const ready = !preset.requiresKey || Boolean(keyMap.get(preset.id));
        const customList = (savedCustomModels[preset.id] ?? []).filter((m) => !preset.models.includes(m));
        const customSet = new Set(customList);
        const uniqueModels = Array.from(
          new Set([...preset.models, ...customList, ...(preset.id === config.provider ? [config.model] : [])]),
        ).filter(Boolean);
        const allModels = sortModelsByBrandOrder(uniqueModels, preset.id);
        const provHit = needle.length > 0 && preset.label.toLowerCase().includes(needle);
        const models = needle.length === 0 || provHit
          ? allModels
          : allModels.filter((m) => {
              const disp = formatAiModelDisplayName(m, preset.id).toLowerCase();
              return m.toLowerCase().includes(needle) || disp.includes(needle);
            });
        return { preset, ready, customSet, models };
      })
      .filter((g) => g.models.length > 0);
  }, [orderedPresets, keyMap, savedCustomModels, config.provider, config.model, needle]);

  const activePreset = presets.find((p) => p.id === config.provider);
  const activeReady = !activePreset?.requiresKey || Boolean(keyMap.get(config.provider));
  const activeLabel = formatAiModelDisplayName(config.model, config.provider);
  const effortBadge = formatReasoningBadge(config.reasoningEffort);
  const isUp = placement === 'up';

  const handleEffortChange = (reasoningEffort: ReasoningEffort) => {
    void updateConfig({ reasoningEffort });
  };

  const handleSelect = (provider: AiProviderId, model: string) => {
    setOpen(false);
    const preset = presets.find((p) => p.id === provider);
    void updateConfig({
      provider,
      model,
      customBaseUrl:
        provider === config.provider
          ? config.customBaseUrl
          : provider === 'ollama' ? (preset?.defaultBaseUrl ?? '') : '',
    });
  };

  return (
    <div ref={rootRef} className={cn('min-w-0', compact ? 'static shrink' : 'relative flex-1')}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="listbox"
        title={`${activeLabel} (${activePreset?.label ?? config.provider})`}
        className={cn(
          'flex min-w-0 items-center justify-between gap-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/45 cursor-pointer',
          compact
            ? 'h-[30px] max-w-[250px] rounded-[8px] border border-transparent bg-transparent px-2.5 hover:border-white/12 hover:bg-white/[0.06]'
            : 'h-[28px] w-full rounded-[6px] border border-line bg-surface px-2 hover:border-line-focus',
        )}
      >
        <span className="flex min-w-0 items-center gap-2">
          <AiModelAvatar model={config.model} provider={config.provider} size="sm" />
          <span className={cn('truncate font-medium', compact ? 'text-[12.5px] text-[#e6e6ee]' : 'font-num text-[11.5px] text-ink')}>{activeLabel}</span>
          {effortBadge && (
            <span className="shrink-0 rounded-[4px] bg-white/[0.08] px-1.5 py-0.5 text-[10px] font-medium leading-none text-[#c4c8d4]">
              {effortBadge}
            </span>
          )}
          <StatusDot tone={activeReady ? 'bull' : 'muted'} />
        </span>
        <ChevronDown className={cn('h-3.5 w-3.5 shrink-0 text-[#8a8a96] transition-transform', isUp !== open && 'rotate-180')} />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: isUp ? 6 : -5, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: isUp ? 6 : -5, scale: 0.98 }}
            transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
            className={cn(
              'absolute left-0 right-0 z-50 w-full overflow-hidden rounded-[12px] border border-white/15 bg-[#0e0e13] shadow-[0_20px_50px_rgba(0,0,0,0.9)]',
              isUp ? 'bottom-[calc(100%+10px)] origin-bottom' : 'top-[calc(100%+10px)] origin-top',
              !compact && 'top-[32px]',
            )}
          >
            <div className="flex items-center gap-2 border-b border-white/[0.08] bg-[#121218] px-3 py-2">
              <Search className="h-3.5 w-3.5 shrink-0 text-[#838390]" />
              <input
                ref={searchRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search models…"
                aria-label="Search models"
                className="w-full bg-transparent text-[12.5px] text-[#f0f0f5] placeholder:text-[#838390] outline-none"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="Clear search"
                  className="rounded-[4px] p-0.5 text-[#8a8a96] hover:text-white cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div className={cn('overflow-y-auto p-1.5', isUp ? 'max-h-[290px]' : 'max-h-[240px]')}>
              {groups.length === 0 ? (
                <div className="px-3 py-6 text-center text-[12px] text-[#8a8a96]">No matching models</div>
              ) : (
                groups.map(({ preset, ready, customSet, models }, idx) => (
                  <div key={preset.id} className={cn(idx > 0 && 'mt-1.5 border-t border-white/[0.06] pt-1.5')}>
                    <div className="flex items-center justify-between px-2.5 pb-1 pt-1 text-[10.5px] font-semibold uppercase tracking-[0.07em] text-[#8a8a96]">
                      <span>{preset.label}</span>
                      <span className={cn('font-num text-[10px]', ready ? 'text-bull-bright' : 'text-[#787884]')}>
                        {ready ? (preset.requiresKey ? 'Key ready' : 'Local') : 'No key'}
                      </span>
                    </div>
                    {models.map((m) => {
                      const selected = preset.id === config.provider && m === config.model;
                      const isSavedCustom = customSet.has(m);
                      return (
                        <div
                          key={`${preset.id}:${m}`}
                          className={cn(
                            'group flex w-full items-center justify-between gap-2 rounded-[7px] px-2.5 py-2 transition-colors',
                            selected ? 'bg-white/[0.11] text-white' : 'text-[#c8c8d2] hover:bg-white/[0.06] hover:text-white',
                          )}
                        >
                          <button
                            type="button"
                            onClick={() => handleSelect(preset.id, m)}
                            className="flex min-w-0 flex-1 items-center gap-2.5 text-left focus-visible:outline-none cursor-pointer"
                          >
                            <AiModelAvatar model={m} provider={preset.id} size="sm" />
                            <span className={cn('truncate text-[12.5px]', selected ? 'font-semibold' : 'font-normal')}>
                              {formatAiModelDisplayName(m, preset.id)}
                            </span>
                            {isSavedCustom && (
                              <span className="shrink-0 rounded-[4px] border border-white/12 bg-white/[0.04] px-1.5 py-0.5 font-num text-[9.5px] uppercase text-[#9a9aa6]">
                                saved
                              </span>
                            )}
                          </button>
                          <div className="flex shrink-0 items-center gap-1.5">
                            {selected && <Check className="h-4 w-4 text-white" />}
                            {isSavedCustom && (
                              <button
                                type="button"
                                title="Remove saved custom model"
                                onClick={(e) => { e.stopPropagation(); removeCustomModel(preset.id, m); }}
                                className="flex h-5 w-5 items-center justify-center rounded-[4px] text-[#8a8a96] opacity-0 transition-opacity hover:bg-bear/15 hover:text-bear-bright group-hover:opacity-100 focus-visible:opacity-100 cursor-pointer"
                              >
                                <X className="h-3 w-3" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ))
              )}
            </div>

            <ChatReasoningBar value={config.reasoningEffort} onChange={handleEffortChange} />

            <div className="border-t border-white/[0.08] bg-[#121218] p-1.5">
              <button
                type="button"
                onClick={() => { setOpen(false); onOpenSettings(); }}
                className="flex w-full items-center justify-center gap-2 rounded-[7px] px-3 py-2 text-[12px] font-medium text-[#c0c0ca] transition-colors hover:bg-white/[0.06] hover:text-white focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/45 cursor-pointer"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                <span>API Keys &amp; Custom Models…</span>
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
