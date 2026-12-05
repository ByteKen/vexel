import { ChevronRight, FolderSearch } from 'lucide-react';
import { SegmentedTabs } from '@/components/ui/segmented-tabs';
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
          {form.transport === 'NAMED_PIPE' ? 'Named Pipe' : 'Local TCP'}
          {form.autoStartOnBoot ? ' · Auto-start' : ''}
          {form.isolatedPortable ? ' · Portable' : ''}
        </span>
      </button>

      {open && (
        <div className="flex flex-col gap-2.5 border-t border-line px-2.5 py-2.5 text-[10.5px]">
          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[9px] font-semibold uppercase tracking-[0.08em] text-ink-muted">
                MT5 Terminal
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
                  <option key={t.executablePath} value={t.executablePath} className="bg-black">
                    {t.executablePath}{t.isPortable ? ' (Portable)' : ''}
                  </option>
                ))}
              </select>
            ) : (
              <span className="truncate rounded-[4px] border border-line bg-elevated px-2 py-1 font-num text-[9.5px] text-ink-secondary">
                {form.terminalPath || 'Not detected — click Browse folder…'}
              </span>
            )}
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] text-ink-secondary">Bridge transport</span>
            <SegmentedTabs
              items={TRANSPORTS}
              value={form.transport}
              onChange={(transport) => onPatch({ transport })}
              layoutGroup="mt5-transport"
              variant="pill"
              itemClassName="text-[10px] px-2"
            />
          </div>

          <label className="flex items-center justify-between gap-2 text-[10px] cursor-pointer">
            <span className="text-ink-secondary">Start on Windows boot</span>
            <input
              type="checkbox"
              checked={form.autoStartOnBoot}
              onChange={(e) => onPatch({ autoStartOnBoot: e.target.checked })}
              className="h-3.5 w-3.5 accent-white"
            />
          </label>
          <label className="flex items-center justify-between gap-2 text-[10px] cursor-pointer">
            <span className="text-ink-secondary">
              Isolate in <code className="font-num text-[9.5px]">/portable</code> worker
            </span>
            <input
              type="checkbox"
              checked={form.isolatedPortable}
              onChange={(e) => onPatch({ isolatedPortable: e.target.checked })}
              className="h-3.5 w-3.5 accent-white"
            />
          </label>
        </div>
      )}
    </div>
  );
}
