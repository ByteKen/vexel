import { useState } from 'react';
import { ChevronRight, ShieldCheck } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { cn } from '@/lib/utils';
import { AiModelCombobox } from './ai-model-combobox';
import type { AiChatConfig, ProviderPreset, ReasoningEffort } from '@/lib/chat/chat.types';

const REASONING_OPTIONS: ReadonlyArray<{ id: ReasoningEffort; label: string; hint: string }> = [
  { id: 'auto', label: 'Auto', hint: "Use the model's native default reasoning depth" },
  { id: 'low', label: 'Low', hint: 'Fast replies with minimal thinking tokens' },
  { id: 'medium', label: 'Medium', hint: 'Balanced depth for daily chart & macro analysis' },
  { id: 'high', label: 'High', hint: 'Deep multi-step reasoning for complex setups & Pine scripts' },
];

const PLAYBOOK_RULE_CHIPS = [
  'Minimum 1:2 R:R required',
  'Skip setups 15m before high-impact USD news',
  'Only trade in the direction of the 1H trend',
  'Max 1% account risk per setup',
] as const;

interface AiChatModelSectionProps {
  config: AiChatConfig;
  activePreset: ProviderPreset | undefined;
  savedCustomModels: readonly string[];
  onRemoveCustomModel: (model: string) => void;
  onUpdate: (patch: Partial<AiChatConfig>) => void;
}

export function AiChatModelSection({
  config,
  activePreset,
  savedCustomModels,
  onRemoveCustomModel,
  onUpdate,
}: AiChatModelSectionProps) {
  const [showAdvanced, setShowAdvanced] = useState(false);
  const showBaseUrl = config.provider === 'ollama' || config.provider === 'custom';
  const currentEffort: ReasoningEffort = config.reasoningEffort ?? 'auto';

  return (
    <section className="rounded-[6px] border border-line bg-surface-deep p-3.5 space-y-2.5">
      <AiModelCombobox
        provider={config.provider}
        model={config.model}
        activePreset={activePreset}
        savedCustomModels={savedCustomModels}
        onChangeModel={(model) => onUpdate({ model })}
        onRemoveCustomModel={onRemoveCustomModel}
      />

      {showBaseUrl && (
        <label className="flex flex-col gap-1 text-[10px] text-ink-muted">
          <span>Base URL (HTTPS required remotely · http://127.0.0.1 allowed locally)</span>
          <input
            type="text"
            value={config.customBaseUrl || activePreset?.defaultBaseUrl || ''}
            onChange={(e) => onUpdate({ customBaseUrl: e.target.value })}
            placeholder={activePreset?.defaultBaseUrl}
            className="h-[28px] rounded-[4px] border border-line bg-surface px-2 font-num text-[11px] text-ink outline-none focus:border-line-focus"
          />
        </label>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_auto] gap-2 items-end">
        <div className="flex flex-col gap-1">
          <div className="flex items-center justify-between text-[10px] text-ink-muted">
            <span>Reasoning Effort</span>
            <span className="font-num text-[9px]">
              {REASONING_OPTIONS.find((o) => o.id === currentEffort)?.hint}
            </span>
          </div>
          <div className="grid grid-cols-4 rounded-[4px] border border-line bg-surface p-0.5">
            {REASONING_OPTIONS.map((opt) => {
              const active = currentEffort === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  title={opt.hint}
                  onClick={() => onUpdate({ reasoningEffort: opt.id })}
                  className={cn(
                    'h-[22px] rounded-[3px] text-[10px] font-medium transition-colors cursor-pointer',
                    active ? 'bg-white font-semibold text-black' : 'text-ink-muted hover:text-ink',
                  )}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <button
          type="button"
          onClick={() => onUpdate({ enableTools: !config.enableTools })}
          className={cn(
            'h-[28px] rounded-[4px] border px-2.5 text-[10px] font-medium transition-colors cursor-pointer whitespace-nowrap',
            config.enableTools
              ? 'border-bull/50 bg-bull/14 text-bull-bright'
              : 'border-line bg-surface text-ink-muted hover:text-ink',
          )}
        >
          Tools: {config.enableTools ? 'ON' : 'OFF'}
        </button>

        <button
          type="button"
          disabled={!config.enableTools}
          onClick={() => onUpdate({ enableWebSearch: !config.enableWebSearch })}
          title="Allow the AI to search live financial news & read public https:// web pages (zero API key)"
          className={cn(
            'h-[28px] rounded-[4px] border px-2.5 text-[10px] font-medium transition-colors disabled:opacity-40 cursor-pointer whitespace-nowrap',
            config.enableTools && config.enableWebSearch
              ? 'border-bull/50 bg-bull/14 text-bull-bright'
              : 'border-line bg-surface text-ink-muted hover:text-ink',
          )}
        >
          Web Search: {config.enableWebSearch ? 'ON' : 'OFF'}
        </button>
      </div>

      <div className="flex flex-col gap-1.5 text-[10px] text-ink-muted">
        <div className="flex items-center justify-between gap-2">
          <span className="font-medium text-ink-secondary">My Trading Playbook (AI checks every setup against these rules)</span>
        </div>
        <div className="flex flex-wrap gap-1">
          {PLAYBOOK_RULE_CHIPS.map((rule) => {
            const added = config.customInstructions.toLowerCase().includes(rule.toLowerCase());
            return (
              <button
                key={rule}
                type="button"
                onClick={() => {
                  if (added) return;
                  const cur = config.customInstructions.trim();
                  onUpdate({ customInstructions: cur ? `${cur}\n- ${rule}` : `- ${rule}` });
                }}
                className={cn(
                  'rounded-[3px] border px-1.5 py-0.5 text-[9.5px] transition-colors cursor-pointer',
                  added
                    ? 'border-bull/45 bg-bull/10 text-bull-bright'
                    : 'border-line bg-surface text-ink-muted hover:border-line-focus hover:text-ink',
                )}
              >
                {added ? '✓ ' : '+ '}{rule}
              </button>
            );
          })}
        </div>
        <textarea
          rows={3}
          value={config.customInstructions}
          onChange={(e) => onUpdate({ customInstructions: e.target.value })}
          placeholder="e.g. - Trade Gold 10:30-12:00 killzone\n- Minimum 1:2 R:R\n- Wait for liquidity sweep before entry"
          className="resize-none rounded-[4px] border border-line bg-surface px-2 py-1.5 text-[10.5px] text-ink placeholder:text-ink-muted outline-none focus:border-line-focus"
        />
      </div>

      <div className="pt-0.5">
        <button
          type="button"
          onClick={() => setShowAdvanced((v) => !v)}
          className="inline-flex items-center gap-1 text-[10px] font-medium text-ink-muted hover:text-ink cursor-pointer"
        >
          <ChevronRight className={cn('h-3 w-3 transition-transform', showAdvanced && 'rotate-90')} />
          <span>Advanced (Creativity &amp; Reply Limit)</span>
        </button>
        <AnimatePresence initial={false}>
          {showAdvanced && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
              className="overflow-hidden"
            >
              <div className="mt-2 grid grid-cols-2 gap-2.5 rounded-[4px] border border-line-muted bg-surface/60 p-2.5">
                <label className="flex flex-col gap-1 text-[10px] text-ink-muted">
                  <span>Creativity / Temperature ({config.temperature.toFixed(2)})</span>
                  <input
                    type="range" min={0} max={1.2} step={0.05}
                    value={config.temperature}
                    onChange={(e) => onUpdate({ temperature: Number(e.target.value) })}
                    className="h-[24px] accent-white cursor-pointer"
                  />
                </label>
                <div className="flex flex-col gap-1 text-[10px] text-ink-muted">
                  <div className="flex items-center justify-between gap-1">
                    <span>Max Reply Length</span>
                    <button
                      type="button"
                      onClick={() => onUpdate({ maxTokens: config.maxTokens === 0 ? 4096 : 0 })}
                      className={cn(
                        'rounded-[2px] border px-1.5 py-0.25 font-num text-[9px] cursor-pointer',
                        config.maxTokens === 0
                          ? 'border-bull/45 bg-bull/12 text-bull-bright font-medium'
                          : 'border-line text-ink-muted hover:text-ink',
                      )}
                    >
                      {config.maxTokens === 0 ? 'Auto (No Limit)' : 'Set Unlimited'}
                    </button>
                  </div>
                  <input
                    type="number" min={256} max={131072} step={256}
                    value={config.maxTokens === 0 ? '' : config.maxTokens}
                    placeholder="Auto (Model Max)"
                    onChange={(e) => {
                      const raw = e.target.value.trim();
                      if (!raw) { onUpdate({ maxTokens: 0 }); return; }
                      const n = Number(raw);
                      if (Number.isFinite(n)) onUpdate({ maxTokens: Math.max(256, Math.min(131072, Math.round(n))) });
                    }}
                    className="h-[26px] rounded-[4px] border border-line bg-surface px-2 font-num text-[11px] text-ink placeholder:text-ink-muted outline-none focus:border-line-focus"
                  />
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <div className="flex items-center gap-1.5 border-t border-line-muted pt-2 text-[9.5px] text-ink-muted">
        <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-ink" />
        <span>Direct BYOK: requests go directly from your machine to your chosen provider. Live MT5 execution is structurally disabled for AI.</span>
      </div>
    </section>
  );
}
