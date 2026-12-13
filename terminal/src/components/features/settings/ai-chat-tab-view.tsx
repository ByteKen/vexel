import { useEffect, useState } from 'react';
import {
  AlertCircle, Check, Eye, EyeOff, KeyRound, Loader2, Lock, PlugZap, Trash2,
} from 'lucide-react';
import { AiModelAvatar } from '@/components/features/agent/ai-model-avatar';
import { StatusDot } from '@/components/ui/status-dot';
import { cn } from '@/lib/utils';
import { useChatStore } from '@/stores/chat-state';
import { AiChatModelSection } from './ai-chat-model-section';
import type { AiProviderId } from '@/lib/chat/chat.types';

export function AiChatTabView() {
  const config = useChatStore((s) => s.config);
  const presets = useChatStore((s) => s.presets);
  const savedCustomModels = useChatStore((s) => s.savedCustomModels);
  const keyStatuses = useChatStore((s) => s.keyStatuses);
  const hydrate = useChatStore((s) => s.hydrate);
  const updateConfig = useChatStore((s) => s.updateConfig);
  const removeCustomModel = useChatStore((s) => s.removeCustomModel);
  const saveApiKey = useChatStore((s) => s.saveApiKey);
  const deleteApiKey = useChatStore((s) => s.deleteApiKey);
  const testConnection = useChatStore((s) => s.testConnection);

  const [keyDraft, setKeyDraft] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [savingKey, setSavingKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  useEffect(() => { void hydrate(); }, [hydrate]);

  const activePreset = presets.find((p) => p.id === config.provider) ?? presets[0];
  const activeKeyStatus = keyStatuses.find((k) => k.provider === config.provider);

  const selectProvider = (id: AiProviderId) => {
    const preset = presets.find((p) => p.id === id);
    setKeyDraft('');
    setFeedback(null);
    void updateConfig({
      provider: id,
      model: preset?.defaultModel ?? config.model,
      customBaseUrl: id === 'ollama' ? (preset?.defaultBaseUrl ?? '') : '',
    });
  };

  const handleSaveKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!keyDraft.trim()) return;
    setSavingKey(true);
    setFeedback(null);
    try {
      const st = await saveApiKey(config.provider, keyDraft.trim());
      setKeyDraft('');
      setFeedback({ ok: true, msg: `Saved ${activePreset?.label} key to OS Keychain (${st.keyHint ?? 'encrypted'}).` });
    } catch (err) {
      setFeedback({ ok: false, msg: err instanceof Error ? err.message : String(err) });
    } finally {
      setSavingKey(false);
    }
  };

  const handleRemoveKey = async () => {
    setFeedback(null);
    try {
      await deleteApiKey(config.provider);
      setFeedback({ ok: true, msg: `Removed ${activePreset?.label} API key from OS Keychain.` });
    } catch (err) {
      setFeedback({ ok: false, msg: err instanceof Error ? err.message : String(err) });
    }
  };

  const handleTest = async () => {
    setTesting(true);
    setFeedback(null);
    try {
      const res = await testConnection(config, keyDraft.trim() || undefined);
      setFeedback({ ok: true, msg: `Connected to ${res.model} in ${res.rttMs} ms (“${res.reply}”).` });
    } catch (err) {
      const msg = err && typeof err === 'object' && 'message' in err ? String((err as { message: unknown }).message) : String(err);
      setFeedback({ ok: false, msg });
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="space-y-3">
      <section className="rounded-[6px] border border-line bg-surface-deep p-3.5">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-[10px] font-semibold uppercase tracking-[0.08em] text-ink-secondary">
            AI Provider (BYOK · Local Rust Proxy)
          </span>
          <span className="inline-flex items-center gap-1 font-num text-[9.5px] text-ink-muted">
            <Lock className="h-3 w-3 text-ink" /> OS Keychain Encrypted
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
          {presets.map((p) => {
            const active = p.id === config.provider;
            const saved = keyStatuses.find((k) => k.provider === p.id)?.configured;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => selectProvider(p.id)}
                className={cn(
                  'flex items-center justify-between gap-1.5 rounded-[4px] border px-2 py-1.5 text-left text-[10.5px] transition-colors cursor-pointer',
                  active
                    ? 'border-white/80 bg-white font-semibold text-black'
                    : 'border-line bg-surface text-ink-secondary hover:border-line-focus hover:text-ink',
                )}
              >
                <span className="flex min-w-0 items-center gap-1.5">
                  <AiModelAvatar provider={p.id} size="xs" bare onLightBg={active} />
                  <span className="truncate">{p.label}</span>
                </span>
                {saved ? (
                  <StatusDot tone="bull" />
                ) : !p.requiresKey ? (
                  <span className={cn('shrink-0 font-num text-[8px] uppercase', active ? 'text-black/70' : 'text-ink-muted')}>Free</span>
                ) : null}
              </button>
            );
          })}
        </div>
      </section>

      <section className="rounded-[6px] border border-line bg-surface-deep p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-ink-secondary">
            <AiModelAvatar provider={config.provider} size="xs" bare />
            <KeyRound className="h-3 w-3 text-ink-muted" />
            <span>{activePreset?.label} API Key</span>
            {!activePreset?.requiresKey && <span className="font-normal text-ink-muted">(Optional)</span>}
          </div>
          {activeKeyStatus?.configured ? (
            <div className="flex items-center gap-1.5 font-num text-[10px] text-bull-bright">
              <Check className="h-3 w-3" />
              <span>Saved ({activeKeyStatus.keyHint ?? '••••'})</span>
              <button
                type="button"
                onClick={() => void handleRemoveKey()}
                title="Delete saved API key from OS Keychain"
                className="ml-1 inline-flex items-center gap-0.5 rounded-[3px] border border-line px-1.5 py-0.5 text-[9px] text-ink-muted hover:border-bear/60 hover:text-bear-bright cursor-pointer"
              >
                <Trash2 className="h-2.5 w-2.5" /> Remove
              </button>
            </div>
          ) : (
            <span className="font-num text-[9.5px] text-ink-muted">Not configured</span>
          )}
        </div>

        <form onSubmit={(e) => void handleSaveKey(e)} className="flex flex-wrap items-center gap-2">
          <div className="relative flex min-w-[220px] flex-1 items-center">
            <input
              type={showKey ? 'text' : 'password'}
              value={keyDraft}
              onChange={(e) => setKeyDraft(e.target.value)}
              placeholder={activeKeyStatus?.configured ? 'Paste a new key to replace saved key…' : `Paste ${activePreset?.label} API key…`}
              autoComplete="off"
              className="h-[30px] w-full rounded-[4px] border border-line bg-surface pl-2.5 pr-8 font-num text-[11px] text-ink placeholder:text-ink-muted outline-none focus:border-line-focus"
            />
            <button
              type="button"
              onClick={() => setShowKey((v) => !v)}
              aria-label={showKey ? 'Hide key' : 'Show key'}
              className="absolute right-2 text-ink-muted hover:text-ink cursor-pointer"
            >
              {showKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
            </button>
          </div>
          <button
            type="submit"
            disabled={savingKey || !keyDraft.trim()}
            className="inline-flex h-[30px] items-center gap-1.5 rounded-[4px] bg-white px-3 text-[10.5px] font-semibold text-black hover:bg-neutral-200 disabled:opacity-40 cursor-pointer"
          >
            <Lock className="h-3 w-3" />
            <span>{savingKey ? 'Saving…' : 'Save Key'}</span>
          </button>
          <button
            type="button"
            disabled={testing}
            onClick={() => void handleTest()}
            className="inline-flex h-[30px] items-center gap-1.5 rounded-[4px] border border-line bg-elevated px-2.5 text-[10.5px] font-medium text-ink hover:border-line-focus disabled:opacity-45 cursor-pointer"
          >
            {testing ? <Loader2 className="h-3 w-3 animate-spin" /> : <PlugZap className="h-3 w-3" />}
            <span>Test</span>
          </button>
        </form>

        {feedback && (
          <div className={cn(
            'flex items-center gap-1.5 rounded-[4px] border px-2.5 py-1.5 text-[10px]',
            feedback.ok ? 'border-bull/45 bg-bull/12 text-bull-bright' : 'border-bear/45 bg-bear/12 text-bear-bright',
          )}>
            {feedback.ok ? <Check className="h-3 w-3 shrink-0" /> : <AlertCircle className="h-3 w-3 shrink-0" />}
            <span>{feedback.msg}</span>
          </div>
        )}
      </section>

      <AiChatModelSection
        config={config}
        activePreset={activePreset}
        savedCustomModels={savedCustomModels[config.provider] ?? []}
        onRemoveCustomModel={(m) => removeCustomModel(config.provider, m)}
        onUpdate={(patch) => void updateConfig(patch)}
      />
    </div>
  );
}
