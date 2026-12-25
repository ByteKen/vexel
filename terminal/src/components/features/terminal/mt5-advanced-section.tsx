import { ChevronRight, FolderSearch } from 'lucide-react';
import { SegmentedTabs } from '@/components/ui/segmented-tabs';
import { isWindowsDesktop } from '@/lib/platform';
import type { Mt5AccountProfile, Mt5TerminalInfo, TransportKind } from '@/lib/market/market.types';

const TRANSPORTS: { id: TransportKind; label: string }[] = [
  { id: 'NAMED_PIPE', label: 'Named Pipe' },
  { id: 'LOCAL_TCP', label: 'Local TCP' },
];

interface Mt5AdvancedSectionProps {
  open: boolean;
  onToggle: () => void;
  form: Mt5AccountProfile;
  terminals: readonly Mt5TerminalInfo[];
  onPatch: (patch: Partial<Mt5AccountProfile>) => void;
  onBrowseFolder?: () => void;
}

export function Mt5AdvancedSection({
  open,
  onToggle,
  form,
  terminals,
  onPatch,
  onBrowseFolder,
}: Mt5AdvancedSectionProps) {
  const isWin = isWindowsDesktop();
  const effectiveTransport: TransportKind = isWin ? form.transport : 'LOCAL_TCP';

  return (
    <div className="rounded-[4px] border border-line bg-surface-deep">
      <button
        type="button"
        onClick={onToggle}
        className="flex w-full items-center justify-between px-2.5 py-2 text-[10px] text-ink-secondary hover:text-ink cursor-pointer"
      >
        <span className="inline-flex items-center gap-1 font-medium">
          <ChevronRight className={`h-3 w-3 transition-transform ${open ? 'rotate-90' : ''}`} />
          Advanced
        </span>
        <span className="font-num text-[9.5px] text-ink-muted">
          {effectiveTransport === 'NAMED_PIPE' ? 'Named Pipe' : 'Local TCP'}
          {form.isolatedPortable ? ' · Portable' : ''}
        </span>
      </button>

      {open && (
        <div className="flex flex-col gap-2.5 border-t border-line px-2.5 py-2.5 text-[10.5px]">
          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[9px] font-semibold uppercase tracking-[0.08em] text-ink-muted">
                MT5 Terminal
                {form.isolatedPortable && (
                  <span className="rounded-[2px] border border-line bg-elevated px-1 py-0.2 font-num text-[8px] font-normal normal-case tracking-normal text-ink-secondary">
                    portable
                  </span>
                )}
              </span>
              {onBrowseFolder && (
                <button
                  type="button"
                  onClick={onBrowseFolder}
                  className="inline-flex items-center gap-1 rounded-[3px] border border-line bg-elevated px-1.5 py-0.5 text-[9.5px] font-medium text-ink-secondary hover:border-line-focus hover:text-ink cursor-pointer"
                >
                  <FolderSearch className="h-2.5 w-2.5" /> Browse folder…
                </button>
              )}
            </div>
            {terminals.length > 1 ? (
              <select
                value={form.terminalPath}
                onChange={(e) => {
                  const chosen = terminals.find((t) => t.executablePath === e.target.value);
                  onPatch({ terminalPath: e.target.value, isolatedPortable: Boolean(chosen?.isPortable) });
                }}
                className="h-[28px] rounded-[4px] border border-line bg-elevated px-2 font-num text-[10px] text-ink outline-none"
              >
                {terminals.map((t) => (
                  <option key={t.executablePath} value={t.executablePath} className="bg-elevated">
                    {t.executablePath}{t.isPortable ? ' (Portable)' : ''}
                  </option>
                ))}
              </select>
            ) : (
              <input
                type="text"
                value={form.terminalPath}
                onChange={(e) => onPatch({ terminalPath: e.target.value })}
                placeholder="Paste MT5 folder or terminal64.exe path, or click Browse folder…"
                spellCheck={false}
                className="h-[28px] rounded-[4px] border border-line bg-elevated px-2 font-num text-[10px] text-ink placeholder:text-ink-muted outline-none focus:border-line-focus"
              />
            )}
          </div>

          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[10px] text-ink-secondary">Bridge transport</div>
              <div className="text-[9px] text-ink-muted">
                {effectiveTransport === 'NAMED_PIPE'
                  ? 'Fastest local IPC (auto-falls back to TCP)'
                  : '127.0.0.1:7410 · Winsock / MQL5 TCP'}
              </div>
            </div>
            {isWin ? (
              <SegmentedTabs
                items={TRANSPORTS}
                value={form.transport}
                onChange={(transport) => onPatch({ transport })}
                layoutGroup="mt5-transport"
                variant="pill"
                itemClassName="text-[10px] px-2"
              />
            ) : (
              <span className="shrink-0 rounded-[3px] border border-line bg-elevated px-2 py-0.5 font-num text-[9.5px] text-ink-secondary">
                Local TCP
              </span>
            )}
          </div>

          {!isWin && (
            <div className="flex flex-col gap-1">
              <span className="text-[9px] font-semibold uppercase tracking-[0.08em] text-ink-muted">
                Wine / Runner binary (optional)
              </span>
              <input
                type="text"
                value={form.wineRunnerPath ?? ''}
                onChange={(e) => onPatch({ wineRunnerPath: e.target.value || undefined })}
                placeholder="Auto-detect (Wine, CrossOver, Whisky, Bottles) or paste path…"
                spellCheck={false}
                className="h-[28px] rounded-[4px] border border-line bg-elevated px-2 font-num text-[10px] text-ink placeholder:text-ink-muted outline-none focus:border-line-focus"
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
