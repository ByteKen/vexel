import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, SlidersHorizontal, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { StatusDot } from '@/components/ui/status-dot';
import { formatAiModelDisplayName } from '@/lib/chat/ai-model-meta';
import { cn } from '@/lib/utils';
import { useChatStore } from '@/stores/chat-state';
import { AiModelAvatar } from './ai-model-avatar';
import type { AiProviderId } from '@/lib/chat/chat.types';

interface ChatModelPickerProps {
  onOpenSettings: () => void;
}

export function ChatModelPicker({ onOpenSettings }: ChatModelPickerProps) {
  const config = useChatStore((s) => s.config);
  const presets = useChatStore((s) => s.presets);
  const savedCustomModels = useChatStore((s) => s.savedCustomModels);
  const keyStatuses = useChatStore((s) => s.keyStatuses);
  const updateConfig = useChatStore((s) => s.updateConfig);
  const removeCustomModel = useChatStore((s) => s.removeCustomModel);

  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const keyMap = useMemo(
    () => new Map(keyStatuses.map((k) => [k.provider, k.configured])),
    [keyStatuses],
  );

  // Float ready providers (saved key or local Ollama) to the top for fast switching
  const orderedPresets = useMemo(() => {
    return [...presets].sort((a, b) => {
      const aReady = !a.requiresKey || Boolean(keyMap.get(a.id));
      const bReady = !b.requiresKey || Boolean(keyMap.get(b.id));
      if (aReady !== bReady) return aReady ? -1 : 1;
      return 0;
    });
  }, [presets, keyMap]);

  const activePreset = presets.find((p) => p.id === config.provider);
  const activeReady = !activePreset?.requiresKey || Boolean(keyMap.get(config.provider));
  const activeLabel = formatAiModelDisplayName(config.model, config.provider);

  const handleSelect = (provider: AiProviderId, model: string) => {
    setOpen(false);
    const preset = presets.find((p) => p.id === provider);
    void updateConfig({
      provider,
      model,
      customBaseUrl:
        provider === config.provider
          ? config.customBaseUrl
          : provider === 'ollama'
            ? (preset?.defaultBaseUrl ?? '')
            : '',
    });
  };

  return (
    <div ref={rootRef} className="relative min-w-0 flex-1">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="listbox"
        title={`${activeLabel} (${activePreset?.label ?? config.provider})`}
        className="flex h-[24px] w-full min-w-0 items-center justify-between gap-1.5 rounded-[4px] border border-line bg-surface px-1.5 text-left transition-colors hover:border-line-focus cursor-pointer"
      >
        <span className="flex min-w-0 items-center gap-1.5">
          <AiModelAvatar model={config.model} provider={config.provider} size="xs" />
          <span className="truncate font-num text-[10.5px] font-medium text-ink">{activeLabel}</span>
          <StatusDot tone={activeReady ? 'bull' : 'muted'} />
        </span>
        <ChevronDown className={cn('h-3 w-3 shrink-0 text-ink-muted transition-transform', open && 'rotate-180')} />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -4, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.985 }}
            transition={{ duration: 0.13, ease: [0.22, 1, 0.36, 1] }}
            className="absolute left-0 right-0 top-[28px] z-40 origin-top overflow-hidden rounded-[6px] border border-line-focus bg-[#0d0d0d] shadow-[0_18px_42px_rgba(0,0,0,0.92)]"
          >
            <div className="max-h-[300px] overflow-y-auto p-1">
              {orderedPresets.map((preset) => {
                const ready = !preset.requiresKey || Boolean(keyMap.get(preset.id));
                const customList = (savedCustomModels[preset.id] ?? []).filter((m) => !preset.models.includes(m));
                const customSet = new Set(customList);
                const models = Array.from(
                  new Set([
                    ...(preset.id === config.provider ? [config.model] : []),
                    ...customList,
                    ...preset.models,
                  ]),
                ).filter(Boolean);

                return (
                  <div key={preset.id} className="mb-1 last:mb-0">
                    <div className="flex items-center justify-between px-2 py-1 text-[9px] font-semibold uppercase tracking-[0.07em] text-ink-muted">
                      <span>{preset.label}</span>
                      {ready ? (
                        <span className="font-num text-[8.5px] text-bull-bright">
                          {preset.requiresKey ? 'Key ready' : 'Local'}
                        </span>
                      ) : (
                        <span className="font-num text-[8.5px] text-ink-muted/70">No key</span>
                      )}
                    </div>
                    {models.map((m) => {
                      const selected = preset.id === config.provider && m === config.model;
                      const isSavedCustom = customSet.has(m);
                      return (
                        <div
                          key={`${preset.id}:${m}`}
                          className={cn(
                            'group flex w-full items-center justify-between gap-1 rounded-[4px] px-2 py-1 transition-colors',
                            selected ? 'bg-white/12 text-ink' : 'text-ink-secondary hover:bg-hover hover:text-ink',
                          )}
                        >
                          <button
                            type="button"
                            onClick={() => handleSelect(preset.id, m)}
                            className="flex min-w-0 flex-1 items-center gap-1.5 text-left cursor-pointer"
                          >
                            <AiModelAvatar model={m} provider={preset.id} size="xs" />
                            <span className="truncate font-num text-[10px]">
                              {formatAiModelDisplayName(m, preset.id)}
                            </span>
                            {isSavedCustom && (
                              <span className="shrink-0 rounded-[2px] border border-line px-1 font-num text-[8px] uppercase text-ink-muted">
                                saved
                              </span>
                            )}
                          </button>
                          <div className="flex shrink-0 items-center gap-1">
                            {selected && <Check className="h-3 w-3 text-white" />}
                            {isSavedCustom && (
                              <button
                                type="button"
                                title="Remove saved custom model"
                                onClick={(e) => { e.stopPropagation(); removeCustomModel(preset.id, m); }}
                                className="flex h-3.5 w-3.5 items-center justify-center rounded-[2px] text-ink-muted opacity-0 transition-opacity hover:bg-bear/15 hover:text-bear-bright group-hover:opacity-100 cursor-pointer"
                              >
                                <X className="h-2.5 w-2.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>

            <div className="border-t border-line bg-[#111111] p-1">
              <button
                type="button"
                onClick={() => { setOpen(false); onOpenSettings(); }}
                className="flex w-full items-center justify-center gap-1.5 rounded-[4px] px-2 py-1.5 text-[10px] font-medium text-ink-secondary hover:bg-hover hover:text-ink cursor-pointer"
              >
                <SlidersHorizontal className="h-3 w-3" />
                <span>API Keys &amp; Custom Models…</span>
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
