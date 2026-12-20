import { useId } from 'react';
import { Check, Plus } from 'lucide-react';
import { cn } from '@/lib/utils';
import { AiModelCombobox } from './ai-model-combobox';
import {
  SETTINGS_FOCUS_RING,
  SETTINGS_INPUT_CLASS,
  SettingsSection,
} from './settings-primitives';
import type { AiChatConfig, ProviderPreset } from '@/lib/chat/chat.types';

const PLAYBOOK_RULE_CHIPS = [
  'Minimum 1:2 R:R required',
  'Skip setups 15m before high-impact USD news',
  'Only trade in the direction of the 1H trend',
  'Max 1% account risk per setup',
] as const;

const PLAYBOOK_PLACEHOLDER = [
  'e.g. - Trade Gold 10:30-12:00 killzone',
  '- Minimum 1:2 R:R',
  '- Wait for liquidity sweep before entry',
].join('\n');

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
  const baseUrlId = useId();
  const playbookId = useId();
  const showBaseUrl = config.provider === 'ollama' || config.provider === 'custom';

  return (
    <SettingsSection className="p-3.5 space-y-3" padded={false}>
      <AiModelCombobox
        provider={config.provider}
        model={config.model}
        activePreset={activePreset}
        savedCustomModels={savedCustomModels}
        onChangeModel={(model) => onUpdate({ model })}
        onRemoveCustomModel={onRemoveCustomModel}
      />

      {showBaseUrl && (
        <div className="flex flex-col gap-1">
          <label htmlFor={baseUrlId} className="text-[10.5px] text-ink-muted">
            Base URL (HTTPS required remotely · http://127.0.0.1 allowed locally)
          </label>
          <input
            id={baseUrlId}
            type="text"
            value={config.customBaseUrl || activePreset?.defaultBaseUrl || ''}
            onChange={(e) => onUpdate({ customBaseUrl: e.target.value })}
            placeholder={activePreset?.defaultBaseUrl}
            className={cn(SETTINGS_INPUT_CLASS, 'font-num')}
          />
        </div>
      )}

      <div className="flex flex-col gap-1.5">
        <label htmlFor={playbookId} className="text-[10.5px] font-medium text-ink-secondary">
          My Trading Playbook (AI checks every setup against these rules)
        </label>
        <div className="flex flex-wrap gap-1.5">
          {PLAYBOOK_RULE_CHIPS.map((rule) => {
            const added = config.customInstructions.toLowerCase().includes(rule.toLowerCase());
            return (
              <button
                key={rule}
                type="button"
                aria-pressed={added}
                onClick={() => {
                  if (added) return;
                  const cur = config.customInstructions.trim();
                  onUpdate({ customInstructions: cur ? `${cur}\n- ${rule}` : `- ${rule}` });
                }}
                className={cn(
                  'inline-flex min-h-[26px] items-center gap-1 rounded-[4px] border px-2 py-0.5 text-[10px] transition-colors cursor-pointer',
                  SETTINGS_FOCUS_RING,
                  added
                    ? 'border-bull/45 bg-bull/10 text-bull-bright'
                    : 'border-line bg-surface text-ink-secondary hover:border-line-focus hover:text-ink',
                )}
              >
                {added ? <Check className="h-3 w-3 shrink-0" /> : <Plus className="h-3 w-3 shrink-0" />}
                <span>{rule}</span>
              </button>
            );
          })}
        </div>
        <textarea
          id={playbookId}
          rows={3}
          value={config.customInstructions}
          onChange={(e) => onUpdate({ customInstructions: e.target.value })}
          placeholder={PLAYBOOK_PLACEHOLDER}
          className="resize-none rounded-[4px] border border-line bg-surface px-2.5 py-2 text-[11px] leading-relaxed text-ink placeholder:text-ink-muted outline-none transition-colors focus:border-line-focus focus:ring-1 focus:ring-white/35"
        />
      </div>
    </SettingsSection>
  );
}
