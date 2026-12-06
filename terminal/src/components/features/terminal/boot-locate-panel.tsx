import { ArrowRight, Check, FolderSearch, Loader2, Play, Search } from 'lucide-react';
import { mt5PathPlaceholder } from '@/lib/platform';
import { cn } from '@/lib/utils';
import type { Mt5TerminalInfo } from '@/lib/market/market.types';

interface BootLocatePanelProps {
  manualPath: string;
  scanning: boolean;
  notice: string | null;
  terminals: readonly Mt5TerminalInfo[];
  onManualPathChange: (value: string) => void;
  onBrowse: () => void;
  onScan: (path: string) => void;
  onSelectTerminal: (term: Mt5TerminalInfo) => void;
}

export function BootLocatePanel({
  manualPath,
  scanning,
  notice,
  terminals,
  onManualPathChange,
  onBrowse,
  onScan,
  onSelectTerminal,
}: BootLocatePanelProps) {
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (manualPath.trim()) onScan(manualPath);
  };

  return (
    <div className="mx-[18px] mt-5 border-t border-line-muted pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-num text-[9.5px] uppercase tracking-[0.12em] text-ink-secondary">
          Locate MetaTrader 5 Directory
        </span>
        <span className="font-num text-[9px] text-ink-muted">
          Auto-scans up to 3 folders deep for terminal64.exe &amp; MQL5
        </span>
      </div>

      <form onSubmit={handleSubmit} className="mt-2.5 flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={scanning}
          onClick={onBrowse}
          className="inline-flex h-[32px] shrink-0 items-center gap-1.5 rounded-[4px] bg-white px-3 text-[11px] font-semibold text-black transition-colors hover:bg-neutral-200 disabled:opacity-50 cursor-pointer"
        >
          {scanning ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FolderSearch className="h-3.5 w-3.5" />}
          <span>Browse Folder…</span>
        </button>

        <input
          type="text"
          value={manualPath}
          onChange={(e) => onManualPathChange(e.target.value)}
          placeholder={mt5PathPlaceholder()}
          aria-label="MetaTrader 5 folder path"
          className="h-[32px] min-w-[200px] flex-1 rounded-[4px] border border-line bg-surface-deep px-2.5 font-num text-[11px] text-ink placeholder:font-sans placeholder:text-ink-muted outline-none focus:border-line-focus"
        />

        <button
          type="submit"
          disabled={scanning || !manualPath.trim()}
          className="inline-flex h-[32px] shrink-0 items-center gap-1 rounded-[4px] border border-line bg-elevated px-3 text-[11px] font-medium text-ink-secondary transition-colors hover:border-line-focus hover:text-ink disabled:opacity-40 cursor-pointer disabled:cursor-default"
        >
          <Search className="h-3.5 w-3.5" />
          <span>Scan</span>
        </button>
      </form>

      {notice && (
        <p
          className={cn(
            'mt-2.5 font-num text-[10px]',
            terminals.length > 0 ? 'text-bull-bright' : 'text-ink-secondary',
          )}
        >
          {notice}
        </p>
      )}

      {terminals.length > 0 && (
        <div className="mt-3 max-h-[156px] divide-y divide-line-muted overflow-y-auto border-y border-line-muted">
          {terminals.map((term) => {
            const canAutoBoot = Boolean(term.savedLogin && term.savedServer);
            return (
              <div key={term.executablePath} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <div className="truncate font-num text-[10.5px] text-ink" title={term.executablePath}>
                    {term.executablePath}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 font-num text-[9px]">
                    <StatusCheck ok label="terminal64.exe" />
                    <StatusCheck ok={Boolean(term.dataDir)} label={term.dataDir ? (term.isPortable ? 'MQL5 (Portable)' : 'MQL5 Data') : 'Open MT5 once'} />
                    <StatusCheck ok={term.eaInstalled} label={term.eaInstalled ? 'VexelBridge.ex5' : 'EA auto-install'} muted={!term.eaInstalled} />
                    {term.metaeditorPath && <StatusCheck ok label="metaeditor64.exe" muted />}
                    {canAutoBoot && (
                      <span className="text-ink-secondary">
                        #{term.savedLogin} · {term.savedServer}
                      </span>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onSelectTerminal(term)}
                  className="inline-flex h-[28px] shrink-0 items-center gap-1 rounded-[4px] border border-white/70 bg-white px-2.5 text-[10.5px] font-semibold text-black hover:bg-neutral-200 cursor-pointer"
                >
                  {canAutoBoot ? (
                    <>
                      <Play className="h-3 w-3 fill-black" /> Launch MT5
                    </>
                  ) : (
                    <>
                      Enter Login <ArrowRight className="h-3 w-3" />
                    </>
                  )}
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function StatusCheck({ ok, label, muted = false }: { ok: boolean; label: string; muted?: boolean }) {
  return (
    <span className={cn('inline-flex items-center gap-1', ok ? (muted ? 'text-ink-secondary' : 'text-bull-bright') : muted ? 'text-ink-muted' : 'text-warn')}>
      <Check className={cn('h-2.5 w-2.5', !ok && 'opacity-40')} />
      {label}
    </span>
  );
}
