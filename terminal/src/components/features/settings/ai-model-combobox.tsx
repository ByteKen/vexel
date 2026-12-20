import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, X } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { AiModelAvatar } from '@/components/features/agent/ai-model-avatar';
import { formatAiModelDisplayName, sortModelsByBrandOrder } from '@/lib/chat/ai-model-meta';
import { cn } from '@/lib/utils';
import { SETTINGS_FOCUS_RING, SETTINGS_INPUT_CLASS } from './settings-primitives';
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
  const reducedMotion = useReducedMotion();
  const inputId = useId();
  const listId = useId();
  const [menuOpen, setMenuOpen] = useState(false);
  const [activeIdx, setActiveIdx] = useState(-1);
  const comboRef = useRef<HTMLDivElement>(null);

  const presetModels = useMemo(
    () => sortModelsByBrandOrder(activePreset?.models ?? [], provider),
    [activePreset?.models, provider],
  );
  const customModels = useMemo(
    () => sortModelsByBrandOrder(savedCustomModels.filter((m) => !presetModels.includes(m)), provider),
    [savedCustomModels, presetModels, provider],
  );
  const flatModels = useMemo(() => [...customModels, ...presetModels], [customModels, presetModels]);
  const hasMenuItems = flatModels.length > 0;

  useEffect(() => {
    if (!menuOpen) { setActiveIdx(-1); return; }
    const onDown = (e: MouseEvent) => {
      if (comboRef.current && !comboRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    const onEscCapture = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        setMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onEscCapture, true);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onEscCapture, true);
    };
  }, [menuOpen]);

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!hasMenuItems) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!menuOpen) { setMenuOpen(true); setActiveIdx(0); return; }
      setActiveIdx((i) => (i + 1) % flatModels.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!menuOpen) { setMenuOpen(true); setActiveIdx(flatModels.length - 1); return; }
      setActiveIdx((i) => (i <= 0 ? flatModels.length - 1 : i - 1));
    } else if (e.key === 'Enter' && menuOpen && activeIdx >= 0 && flatModels[activeIdx]) {
      e.preventDefault();
      onChangeModel(flatModels[activeIdx]);
      setMenuOpen(false);
    }
  };

  return (
    <div ref={comboRef} className="flex flex-col gap-1">
      <div className="flex items-center justify-between gap-2 text-[10.5px] text-ink-muted">
        <label htmlFor={inputId}>Model (select preset or type any custom ID)</label>
        <span className="font-num text-[10px] text-ink-muted">{activePreset?.label}</span>
      </div>

      <div className="relative flex items-center">
        <div className="pointer-events-none absolute left-2 flex items-center">
          <AiModelAvatar model={model} provider={provider} size="xs" bare />
        </div>
        <input
          id={inputId}
          type="text"
          role="combobox"
          aria-expanded={menuOpen && hasMenuItems}
          aria-controls={listId}
          aria-autocomplete="list"
          value={model}
          onFocus={() => setMenuOpen(true)}
          onKeyDown={handleInputKeyDown}
          onChange={(e) => onChangeModel(e.target.value)}
          placeholder={activePreset?.defaultModel ?? 'Enter model ID…'}
          className={cn(SETTINGS_INPUT_CLASS, 'w-full pl-7 pr-9 font-num')}
        />
        <button
          type="button"
          aria-label="Toggle model presets"
          aria-expanded={menuOpen && hasMenuItems}
          onClick={() => setMenuOpen((v) => !v)}
          className={cn(
            'absolute right-1 flex h-6 w-6 items-center justify-center rounded-[4px] text-ink-secondary transition-colors hover:bg-hover hover:text-ink cursor-pointer',
            SETTINGS_FOCUS_RING,
          )}
        >
          <ChevronDown className={cn('h-3.5 w-3.5 transition-transform', menuOpen && 'rotate-180')} />
        </button>

        <AnimatePresence>
          {menuOpen && hasMenuItems && (
            <motion.div
              id={listId}
              role="listbox"
              aria-label="Model presets"
              initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -4, scale: 0.985 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -4, scale: 0.985 }}
              transition={{ duration: reducedMotion ? 0 : 0.13, ease: [0.22, 1, 0.36, 1] }}
              className="absolute left-0 right-0 top-[calc(100%+4px)] z-30 max-h-[220px] origin-top overflow-y-auto rounded-[6px] border border-line-focus bg-surface-deep p-1 shadow-[0_14px_34px_rgba(0,0,0,0.9)]"
            >
              {customModels.length > 0 && (
                <div className="mb-1 border-b border-line-muted pb-1">
                  <div className="px-2 py-0.5 text-[9.5px] font-semibold uppercase tracking-[0.07em] text-ink-muted">
                    Saved Custom
                  </div>
                  {customModels.map((m, idx) => {
                    const selected = model === m;
                    const highlighted = activeIdx === idx;
                    return (
                      <div
                        key={`custom:${m}`}
                        role="option"
                        aria-selected={selected}
                        className={cn(
                          'group flex w-full items-center justify-between gap-1 rounded-[4px] px-2 py-1 transition-colors',
                          selected || highlighted ? 'bg-white/12 text-ink' : 'text-ink-secondary hover:bg-hover hover:text-ink',
                        )}
                      >
                        <button
                          type="button"
                          onClick={() => { onChangeModel(m); setMenuOpen(false); }}
                          className={cn('flex min-h-[24px] min-w-0 flex-1 items-center gap-2 rounded-[3px] text-left cursor-pointer', SETTINGS_FOCUS_RING)}
                        >
                          <AiModelAvatar model={m} provider={provider} size="xs" bare />
                          <span className="truncate font-num text-[11px] font-medium">
                            {formatAiModelDisplayName(m, provider)}
                          </span>
                          <span className="hidden sm:inline truncate font-num text-[10px] text-ink-muted">{m}</span>
                        </button>
                        <div className="flex shrink-0 items-center gap-1">
                          {selected && <Check className="h-3.5 w-3.5 text-white" />}
                          <button
                            type="button"
                            title="Remove saved custom model"
                            aria-label={`Remove saved custom model ${m}`}
                            onClick={(e) => { e.stopPropagation(); onRemoveCustomModel(m); }}
                            className={cn(
                              'flex h-6 w-6 items-center justify-center rounded-[4px] text-ink-muted transition-colors hover:bg-bear/15 hover:text-bear-bright cursor-pointer',
                              SETTINGS_FOCUS_RING,
                            )}
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {presetModels.map((m, pIdx) => {
                const selected = model === m;
                const highlighted = activeIdx === customModels.length + pIdx;
                return (
                  <button
                    key={m}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    onClick={() => { onChangeModel(m); setMenuOpen(false); }}
                    className={cn(
                      'flex min-h-[28px] w-full items-center justify-between gap-2 rounded-[4px] px-2 py-1 text-left transition-colors cursor-pointer',
                      SETTINGS_FOCUS_RING,
                      selected || highlighted ? 'bg-white/12 text-ink' : 'text-ink-secondary hover:bg-hover hover:text-ink',
                    )}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <AiModelAvatar model={m} provider={provider} size="xs" bare />
                      <span className="truncate font-num text-[11px] font-medium">
                        {formatAiModelDisplayName(m, provider)}
                      </span>
                      <span className="hidden sm:inline truncate font-num text-[10px] text-ink-muted">{m}</span>
                    </span>
                    {selected && <Check className="h-3.5 w-3.5 shrink-0 text-white" />}
                  </button>
                );
              })}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
