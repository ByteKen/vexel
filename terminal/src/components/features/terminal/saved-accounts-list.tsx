import { ArrowRightLeft, ExternalLink, EyeOff, Power, Trash2 } from 'lucide-react';
import { StatusDot } from '@/components/ui/status-dot';
import { formatMoney } from '@/lib/risk/risk-utils';
import { cn } from '@/lib/utils';
import type { BridgeStatus } from '@/lib/market/market.types';
import type { SavedMt5Account } from '@/lib/persistence/mt5-accounts-storage';

interface SavedAccountsListProps {
  bridge: BridgeStatus;
  activeLogin: string;
  balance: number;
  accounts: SavedMt5Account[];
  busy: boolean;
  switchingKey: string | null;
  onShowMt5: () => void;
  onHideMt5: () => void;
  onDisconnect: () => void;
  onSwitchAccount: (account: SavedMt5Account) => void;
  onRemoveAccount: (account: SavedMt5Account) => void;
}

export function SavedAccountsList({
  bridge,
  activeLogin,
  balance,
  accounts,
  busy,
  switchingKey,
  onShowMt5,
  onHideMt5,
  onDisconnect,
  onSwitchAccount,
  onRemoveAccount,
}: SavedAccountsListProps) {
  const isSameAsLive = (a: SavedMt5Account) =>
    bridge.connected &&
    a.login === activeLogin &&
    a.server.toLowerCase() === bridge.serverName.toLowerCase();

  return (
    <div className="flex flex-col gap-2.5">
      {bridge.connected && (
        <div className="rounded-[6px] border border-bull/35 bg-bull/8 p-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[11.5px] font-semibold text-ink">
                <StatusDot tone="bull" pulse />
                <span className="truncate font-num">Connected to #{activeLogin || 'MT5'}</span>
                {bridge.eaVersion && (
                  <span className="rounded-[2px] border border-line bg-surface-deep px-1 py-0.2 font-num text-[8.5px] font-normal text-ink-muted">
                    v{bridge.eaVersion}
                  </span>
                )}
              </div>
              <div className="mt-0.5 truncate font-num text-[10px] text-ink-secondary">
                {bridge.serverName} · {balance > 0 ? formatMoney(balance) : '—'} · {bridge.rttMs.toFixed(1)}ms
              </div>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={onDisconnect}
              title="Disconnect & stop managed MT5"
              className="inline-flex h-[24px] shrink-0 items-center gap-1 rounded-[3px] border border-line bg-surface px-2 text-[9.5px] font-medium text-bear-bright transition-colors hover:border-bear/60 disabled:opacity-40 cursor-pointer"
            >
              <Power className="h-2.5 w-2.5" /> Disconnect
            </button>
          </div>

          <div className="mt-2 flex items-center gap-1.5 border-t border-bull/20 pt-2">
            <button
              type="button"
              onClick={onShowMt5}
              className="inline-flex h-[22px] items-center gap-1 rounded-[3px] border border-line bg-surface px-2 text-[9.5px] text-ink-secondary hover:border-line-focus hover:text-ink cursor-pointer"
            >
              <ExternalLink className="h-2.5 w-2.5" /> Show MT5
            </button>
            <button
              type="button"
              onClick={onHideMt5}
              className="inline-flex h-[22px] items-center gap-1 rounded-[3px] border border-line bg-surface px-2 text-[9.5px] text-ink-secondary hover:border-line-focus hover:text-ink cursor-pointer"
            >
              <EyeOff className="h-2.5 w-2.5" /> Hide from taskbar
            </button>
          </div>
        </div>
      )}

      {accounts.length > 0 && (
        <div className="flex flex-col gap-1">
          <div className="flex items-center justify-between text-[9.5px] font-semibold uppercase tracking-[0.08em] text-ink-muted">
            <span>Saved Accounts ({accounts.length})</span>
            <span className="font-normal normal-case tracking-normal">1-click switch</span>
          </div>
          <div className="max-h-[156px] divide-y divide-line-muted overflow-y-auto rounded-[5px] border border-line bg-surface-deep">
            {accounts.map((acct) => {
              const live = isSameAsLive(acct);
              const isSwitching = switchingKey === acct.key;
              return (
                <div
                  key={acct.key}
                  className={cn(
                    'group flex items-center justify-between gap-2 px-2.5 py-2 text-[10.5px]',
                    live ? 'bg-white/[0.04]' : 'hover:bg-hover/60',
                  )}
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <StatusDot tone={live ? 'bull' : 'muted'} />
                    <div className="min-w-0 font-num">
                      <div className="truncate font-semibold text-ink">#{acct.login}</div>
                      <div className="truncate font-sans text-[9.5px] text-ink-muted">{acct.server}</div>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {live ? (
                      <span className="rounded-[3px] border border-bull/40 bg-bull/14 px-1.5 py-0.5 font-num text-[8.5px] font-semibold text-bull-bright">
                        ACTIVE
                      </span>
                    ) : (
                      <>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => onSwitchAccount(acct)}
                          className="inline-flex h-[22px] items-center gap-1 rounded-[3px] border border-line bg-elevated px-2 text-[9.5px] font-medium text-ink transition-colors hover:border-white/50 hover:bg-white hover:text-black disabled:opacity-40 cursor-pointer"
                        >
                          <ArrowRightLeft className="h-2.5 w-2.5" />
                          {isSwitching ? 'Switching…' : bridge.connected ? 'Switch' : 'Connect'}
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          aria-label={`Remove account ${acct.login}`}
                          title="Forget account & delete vaulted password"
                          onClick={() => onRemoveAccount(acct)}
                          className="flex h-[22px] w-[22px] items-center justify-center rounded-[3px] text-ink-muted opacity-60 transition-opacity hover:text-bear-bright group-hover:opacity-100 cursor-pointer"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
