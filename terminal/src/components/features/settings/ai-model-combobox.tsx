import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { AiModelAvatar } from '@/components/features/agent/ai-model-avatar';
import { formatAiModelDisplayName } from '@/lib/chat/ai-model-meta';
import { cn } from '@/lib/utils';
import type { AiProviderId, ProviderPreset } from '@/lib/chat/chat.types';

interface AiModelComboboxProps {
  provider: AiProviderId;
  model: string;
  activePreset: ProviderPreset | undefined;
  savedCustomModels: readonly string[];
  onChangeModel: (model: string) => void;
  onRemoveCustomModel: (model: string) => void;
}

export function AiModelCombobox({
  provider,
  model,
  activePreset,
  savedCustomModels,
  onChangeModel,
  onRemoveCustomModel,
}: AiModelComboboxProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const comboRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (comboRef.current && !comboRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  const presetModels = activePreset?.models ?? [];
  const customModels = savedCustomModels.filter((m) => !presetModels.includes(m));
  const hasMenuItems = customModels.length > 0 || presetModels.length > 0;

  return (
    <div ref={comboRef} className="relative flex flex-col gap-1">
      <div className="flex items-center justify-between text-[10px] text-ink-muted">
        <span>Model (select preset or type any custom ID)</span>
        <span className="font-num text-[9px] text-ink-muted">{activePreset?.label}</span>
      </div>
      <div className="relative flex items-center">
        <div className="pointer-events-none absolute left-2 flex items-center">
          <AiModelAvatar model={model} provider={provider} size="xs" bare />
        </div>
        <input
          type="text"
          aria-label="Model ID"
          value={model}
          onFocus={() => setMenuOpen(true)}
          onChange={(e) => onChangeModel(e.target.value)}
          placeholder={activePreset?.defaultModel ?? 'Enter model ID…'}
          className="h-[30px] w-full rounded-[4px] border border-line bg-surface pl-7 pr-8 font-num text-[11px] text-ink placeholder:text-ink-muted outline-none focus:border-line-focus"
        />
        <button
          type="button"
          aria-label="Toggle model presets"
          onClick={() => setMenuOpen((v) => !v)}
          className="absolute right-1 flex h-[22px] w-[22px] items-center justify-center rounded-[3px] text-ink-muted hover:bg-hover hover:text-ink cursor-pointer"
        >
          <ChevronDown className={cn('h-3.5 w-3.5 transition-transform', menuOpen && 'rotate-180')} />
        </button>
      </div>

      <AnimatePresence>
        {menuOpen && hasMenuItems && (
          <motion.div
            initial={{ opacity: 0, y: -4, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.985 }}
            transition={{ duration: 0.13, ease: [0.22, 1, 0.36, 1] }}
            className="absolute left-0 right-0 top-[52px] z-30 max-h-[220px] origin-top overflow-y-auto rounded-[5px] border border-line-focus bg-[#0d0d0d] p-1 shadow-[0_14px_34px_rgba(0,0,0,0.9)]"
          >
            {customModels.length > 0 && (
              <div className="mb-1 border-b border-line-muted pb-1">
                <div className="px-2 py-0.5 text-[8.5px] font-semibold uppercase tracking-[0.07em] text-ink-muted">
                  Saved Custom
                </div>
                {customModels.map((m) => {
                  const selected = model === m;
                  return (
                    <div
                      key={`custom:${m}`}
                      className={cn(
                        'group flex w-full items-center justify-between gap-1 rounded-[4px] px-2 py-1 transition-colors',
                        selected ? 'bg-white/12 text-ink' : 'text-ink-secondary hover:bg-hover hover:text-ink',
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => { onChangeModel(m); setMenuOpen(false); }}
                        className="flex min-w-0 flex-1 items-center gap-2 text-left cursor-pointer"
                      >
                        <AiModelAvatar model={m} provider={provider} size="xs" bare />
                        <span className="truncate font-num text-[10.5px] font-medium">
                          {formatAiModelDisplayName(m, provider)}
                        </span>
                        <span className="hidden sm:inline truncate font-num text-[9.5px] text-ink-muted">{m}</span>
                      </button>
                      <div className="flex shrink-0 items-center gap-1">
                        {selected && <Check className="h-3 w-3 text-white" />}
                        <button
                          type="button"
                          title="Remove saved custom model"
                          onClick={(e) => { e.stopPropagation(); onRemoveCustomModel(m); }}
                          className="flex h-4 w-4 items-center justify-center rounded-[3px] text-ink-muted opacity-60 hover:bg-bear/15 hover:text-bear-bright group-hover:opacity-100 cursor-pointer"
                        >
                          <X className="h-2.5 w-2.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {presetModels.map((m) => {
              const selected = model === m;
              return (
                <button
                  key={m}
                  type="button"
                  onClick={() => { onChangeModel(m); setMenuOpen(false); }}
                  className={cn(
                    'flex w-full items-center justify-between gap-2 rounded-[4px] px-2 py-1.5 text-left transition-colors cursor-pointer',
                    selected ? 'bg-white/12 text-ink' : 'text-ink-secondary hover:bg-hover hover:text-ink',
                  )}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <AiModelAvatar model={m} provider={provider} size="xs" bare />
                    <span className="truncate font-num text-[10.5px] font-medium">
                      {formatAiModelDisplayName(m, provider)}
                    </span>
                    <span className="hidden sm:inline truncate font-num text-[9.5px] text-ink-muted">{m}</span>
                  </span>
                  {selected && <Check className="h-3 w-3 shrink-0 text-white" />}
                </button>
              );
            })}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
