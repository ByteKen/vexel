import { useState } from 'react';
import { ArrowLeft, Eye, EyeOff, FolderSearch, Lock } from 'lucide-react';
import { credentialVaultName } from '@/lib/platform';
import { BrokerServerCombobox } from './broker-server-combobox';
import { Mt5AdvancedSection } from './mt5-advanced-section';
import type { Mt5AccountProfile, Mt5TerminalInfo } from '@/lib/market/market.types';

interface Mt5AccountFormViewProps {
  form: Mt5AccountProfile;
  password: string;
  hasVaultedMatch: boolean;
  terminals: readonly Mt5TerminalInfo[];
  detectedServers: readonly string[];
  scanning: boolean;
  busy: boolean;
  submitLabel: string;
  canGoBack?: boolean;
  loginInputRef: React.RefObject<HTMLInputElement | null>;
  serverInputRef: React.RefObject<HTMLInputElement | null>;
  onPatch: (patch: Partial<Mt5AccountProfile>) => void;
  onPasswordChange: (value: string) => void;
  onRefreshServers: () => void;
  onBrowseFolder?: () => void;
  onOpenMt5?: () => void;
  onCancel: () => void;
  onSubmit: (e: React.FormEvent) => void;
}

export function Mt5AccountFormView({
  form,
  password,
  hasVaultedMatch,
  terminals,
  detectedServers,
  scanning,
  busy,
  submitLabel,
  canGoBack = false,
  loginInputRef,
  serverInputRef,
  onPatch,
  onPasswordChange,
  onRefreshServers,
  onBrowseFolder,
  onOpenMt5,
  onCancel,
  onSubmit,
}: Mt5AccountFormViewProps) {
  const [showPwd, setShowPwd] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const vaultName = credentialVaultName();

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-2.5">
        <label className="flex flex-col gap-1">
          <span className="text-[9.5px] font-semibold uppercase tracking-[0.08em] text-ink-muted">Login ID</span>
          <input
            ref={loginInputRef}
            type="text"
            inputMode="numeric"
            placeholder="e.g. 10000001"
            value={form.login}
            onChange={(e) => onPatch({ login: e.target.value })}
            className="h-[34px] rounded-[4px] border border-line bg-elevated px-2.5 font-num text-[11.5px] text-ink placeholder:font-sans placeholder:text-[11px] placeholder:text-ink-muted outline-none focus:border-line-focus"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[9.5px] font-semibold uppercase tracking-[0.08em] text-ink-muted">Password</span>
          <div className="relative flex items-center">
            <input
              type={showPwd ? 'text' : 'password'}
              placeholder={hasVaultedMatch ? 'Optional (saved)' : 'Broker password'}
              value={password}
              onChange={(e) => onPasswordChange(e.target.value)}
              className="h-[34px] w-full rounded-[4px] border border-line bg-elevated pl-2.5 pr-8 font-num text-[11.5px] text-ink placeholder:font-sans placeholder:text-[11px] placeholder:text-ink-muted outline-none focus:border-line-focus"
            />
            <button
              type="button"
              tabIndex={-1}
              aria-label={showPwd ? 'Hide password' : 'Show password'}
              onClick={() => setShowPwd((v) => !v)}
              className="absolute right-1.5 flex h-6 w-6 items-center justify-center rounded-[3px] text-ink-muted hover:text-ink cursor-pointer"
            >
              {showPwd ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
            </button>
          </div>
        </label>
      </div>

      <BrokerServerCombobox
        inputRef={serverInputRef}
        value={form.server}
        onChange={(server) => onPatch({ server })}
        detectedServers={[...detectedServers]}
        onRefresh={onRefreshServers}
        refreshing={scanning}
        onOpenMt5={onOpenMt5}
      />

      {onBrowseFolder && !scanning && terminals.length === 0 && (
        <div className="flex items-center justify-between gap-2 rounded-[4px] border border-line-focus bg-surface-deep px-2.5 py-2 text-[10px]">
          <span className="text-ink-secondary">MT5 not found in standard folders.</span>
          <button
            type="button"
            onClick={onBrowseFolder}
            className="inline-flex shrink-0 items-center gap-1 rounded-[3px] bg-white px-2 py-1 text-[10px] font-semibold text-black hover:bg-neutral-200 cursor-pointer"
          >
            <FolderSearch className="h-3 w-3" /> Browse folder…
          </button>
        </div>
      )}

      <Mt5AdvancedSection
        open={showAdvanced}
        onToggle={() => setShowAdvanced((v) => !v)}
        form={form}
        terminals={terminals}
        onPatch={onPatch}
        onBrowseFolder={onBrowseFolder}
      />

      <div className="mt-0.5 flex items-center justify-between gap-2 border-t border-line-muted pt-3">
        <span
          title={`Passwords are encrypted in ${vaultName}. Temp INI is shredded after login.`}
          className="inline-flex items-center gap-1 text-[9.5px] text-ink-muted"
        >
          <Lock className="h-3 w-3" /> Vault encrypted
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex h-[32px] items-center gap-1 rounded-[4px] border border-line bg-elevated px-3 text-[11px] font-medium text-ink-secondary hover:border-line-focus hover:text-ink cursor-pointer"
          >
            {canGoBack ? <><ArrowLeft className="h-3 w-3" /> Back</> : 'Cancel'}
          </button>
          <button
            type="submit"
            disabled={busy}
            className="h-[32px] rounded-[4px] bg-white px-3.5 text-[11px] font-semibold text-black hover:bg-neutral-200 disabled:opacity-50 cursor-pointer"
          >
            {submitLabel}
          </button>
        </div>
      </div>
    </form>
  );
}
