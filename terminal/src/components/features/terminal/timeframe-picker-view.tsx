import { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronRight, Plus, Star, Trash2 } from 'lucide-react';
import { motion } from 'motion/react';
import { formatTimeframeLong, TIMEFRAME_CATALOG } from '@/lib/market/timeframe-utils';
import { cn } from '@/lib/utils';
import { useTimeframePrefsStore } from '@/stores/timeframe-prefs-state';
import type { TimeframeCategory, TimeframeUnit } from '@/lib/market/timeframe-utils';
import type { Timeframe } from '@/lib/market/market.types';

const TF_SPRING = { type: 'spring' as const, stiffness: 540, damping: 38, mass: 0.55 };

const GROUPS: ReadonlyArray<{ id: TimeframeCategory; label: string }> = [
  { id: 'minutes', label: 'Minutes' }, { id: 'hours', label: 'Hours' }, { id: 'days', label: 'Days / Weeks / Months' },
];
const UNIT_OPTIONS: ReadonlyArray<{ value: TimeframeUnit; label: string }> = [
  { value: 'm', label: 'Minutes' }, { value: 'H', label: 'Hours' }, { value: 'D', label: 'Days' }, { value: 'W', label: 'Weeks' }, { value: 'M', label: 'Months' },
];

interface TimeframePickerViewProps {
  timeframe: Timeframe;
  onSelect: (tf: Timeframe) => void;
}

/** Pinned favorite timeframe tabs paired with a TradingView-style categorized interval dropdown. */
export function TimeframePickerView({ timeframe, onSelect }: TimeframePickerViewProps) {
  const favorites = useTimeframePrefsStore((s) => s.favorites);
  const customIntervals = useTimeframePrefsStore((s) => s.customIntervals);
  const toggleFavorite = useTimeframePrefsStore((s) => s.toggleFavorite);
  const addCustomInterval = useTimeframePrefsStore((s) => s.addCustomInterval);
  const removeCustomInterval = useTimeframePrefsStore((s) => s.removeCustomInterval);

  const [open, setOpen] = useState(false);
  const [addingCustom, setAddingCustom] = useState(false);
  const [customCount, setCustomCount] = useState('90');
  const [customUnit, setCustomUnit] = useState<TimeframeUnit>('m');
  const [customError, setCustomError] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (!wrapRef.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('mousedown', onDown, true);
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('mousedown', onDown, true); window.removeEventListener('keydown', onKey); };
  }, [open]);

  const activeIsFavorite = favorites.includes(timeframe);
  const toggleGroup = (id: string) => setCollapsed((prev) => ({ ...prev, [id]: !prev[id] }));

  const handleAddCustom = (e: React.FormEvent) => {
    e.preventDefault();
    const res = addCustomInterval(Number.parseInt(customCount, 10), customUnit);
    if (!res.ok) { setCustomError(res.error); return; }
    setCustomError(null);
    setAddingCustom(false);
    onSelect(res.id);
    setOpen(false);
  };

  const handleDeleteCustom = (tf: Timeframe) => {
    removeCustomInterval(tf);
    if (timeframe === tf) onSelect('15m');
  };

  return (
    <div ref={wrapRef} className="relative flex min-w-0 shrink items-center gap-0.5">
      <nav aria-label="Timeframes" className="flex min-w-0 items-center gap-0.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {favorites.map((tf) => (
          <InlineTfButton key={tf} tf={tf} active={tf === timeframe} onClick={() => onSelect(tf)} />
        ))}
        {!activeIsFavorite && (
          <InlineTfButton tf={timeframe} active temporary onClick={() => setOpen((v) => !v)} />
        )}
      </nav>

      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label="All timeframes and custom intervals"
        title="All timeframes & custom intervals"
        className={cn(
          'flex h-[28px] w-[22px] items-center justify-center rounded-[4px] border transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-line-focus cursor-pointer',
          open
            ? 'border-line-focus bg-elevated text-ink'
            : 'border-transparent text-ink-muted hover:border-line hover:bg-elevated hover:text-ink',
        )}
      >
        <ChevronDown className={cn('h-3 w-3 transition-transform', open && 'rotate-180')} />
      </button>

      {open && (
        <div
          onMouseDown={(e) => e.stopPropagation()}
          className="absolute left-0 top-[35px] z-50 w-[236px] overflow-hidden rounded-[6px] border border-line-focus bg-elevated shadow-[0_14px_32px_rgba(0,0,0,0.85)]"
        >
          <div className="border-b border-line bg-surface-deep p-1.5">
            {!addingCustom ? (
              <button
                type="button"
                onClick={() => { setAddingCustom(true); setCustomError(null); }}
                className="flex w-full items-center gap-1.5 rounded-[4px] px-2 py-1.5 text-[11px] font-medium text-ink-secondary transition-colors hover:bg-hover hover:text-ink cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add custom interval…</span>
              </button>
            ) : (
              <form onSubmit={handleAddCustom} className="space-y-1.5 p-1">
                <div className="flex items-center gap-1">
                  <input
                    type="number"
                    min={1}
                    max={1440}
                    autoFocus
                    value={customCount}
                    onChange={(e) => { setCustomCount(e.target.value); setCustomError(null); }}
                    aria-label="Interval count"
                    className="h-[26px] w-[58px] rounded-[3px] border border-line bg-surface-deep px-2 font-num text-[11px] text-ink outline-none focus:border-line-focus"
                  />
                  <select
                    value={customUnit}
                    onChange={(e) => { setCustomUnit(e.target.value as TimeframeUnit); setCustomError(null); }}
                    aria-label="Interval unit"
                    className="h-[26px] flex-1 rounded-[3px] border border-line bg-surface-deep px-1.5 text-[11px] text-ink outline-none focus:border-line-focus"
                  >
                    {UNIT_OPTIONS.map((u) => (
                      <option key={u.value} value={u.value}>{u.label}</option>
                    ))}
                  </select>
                  <button
                    type="submit"
                    className="h-[26px] rounded-[3px] bg-white px-2 text-[10.5px] font-semibold text-black hover:bg-neutral-200 cursor-pointer"
                  >
                    Add
                  </button>
                </div>
                {customError && <p className="text-[9.5px] text-bear-bright">{customError}</p>}
              </form>
            )}
          </div>

          <div className="max-h-[380px] overflow-y-auto p-1 space-y-1">
            {customIntervals.length > 0 && (
              <GroupSection label="Custom" isCollapsed={Boolean(collapsed.custom)} onToggle={() => toggleGroup('custom')}>
                {customIntervals.map((tf) => (
                  <IntervalRow key={tf} label={formatTimeframeLong(tf)} active={tf === timeframe} starred={favorites.includes(tf)} onSelect={() => { onSelect(tf); setOpen(false); }} onStar={() => toggleFavorite(tf)} onDelete={() => handleDeleteCustom(tf)} />
                ))}
              </GroupSection>
            )}

            {GROUPS.map((group) => (
              <GroupSection key={group.id} label={group.label} isCollapsed={Boolean(collapsed[group.id])} onToggle={() => toggleGroup(group.id)}>
                {TIMEFRAME_CATALOG.filter((d) => d.category === group.id).map((item) => (
                  <IntervalRow key={item.id} label={item.longLabel} active={item.id === timeframe} starred={favorites.includes(item.id)} onSelect={() => { onSelect(item.id); setOpen(false); }} onStar={() => toggleFavorite(item.id)} />
                ))}
              </GroupSection>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function InlineTfButton({ tf, active, temporary, onClick }: { tf: Timeframe; active: boolean; temporary?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'relative flex h-[30px] items-center rounded-[4px] px-2 font-num text-[12px] font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-line-focus cursor-pointer',
        temporary ? 'bg-hover/80 text-accent-bright' : active ? 'text-accent-bright' : 'text-ink-secondary hover:bg-hover/60 hover:text-ink',
      )}
    >
      {tf}
      {active && (
        <motion.span layoutId="tf-active-bar" transition={TF_SPRING} className="absolute inset-x-1.5 bottom-0 h-[2px] rounded-full bg-accent" />
      )}
    </button>
  );
}

function GroupSection({ label, isCollapsed, onToggle, children }: { label: string; isCollapsed: boolean; onToggle: () => void; children: React.ReactNode }) {
  return (
    <div className="pt-1">
      <button
        type="button"
        onClick={onToggle}
        className="flex w-full items-center justify-between px-2 py-1 text-[9.5px] font-semibold uppercase tracking-[0.08em] text-ink-muted hover:text-ink-secondary cursor-pointer"
      >
        <span>{label}</span>
        {isCollapsed ? <ChevronRight className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
      </button>
      {!isCollapsed && <div className="space-y-0.5">{children}</div>}
    </div>
  );
}

function IntervalRow({ label, active, starred, onSelect, onStar, onDelete }: {
  label: string; active: boolean; starred: boolean; onSelect: () => void; onStar: () => void; onDelete?: () => void;
}) {
  return (
    <div className={cn('group flex items-center rounded-[4px] pr-1 transition-colors', active ? 'bg-hover text-ink' : 'text-ink-secondary hover:bg-hover/60 hover:text-ink')}>
      <button type="button" onClick={onSelect} className={cn('flex-1 truncate px-2 py-1.5 text-left text-[11.5px] cursor-pointer', active && 'font-semibold text-accent-bright')}>
        {label}
      </button>
      {onDelete && (
        <button type="button" title="Remove custom interval" onClick={onDelete} className="flex h-5 w-5 items-center justify-center rounded-[3px] text-ink-muted opacity-0 hover:bg-bear/15 hover:text-bear-bright group-hover:opacity-100 cursor-pointer">
          <Trash2 className="h-2.5 w-2.5" />
        </button>
      )}
      <button
        type="button"
        title={starred ? 'Unpin from toolbar' : 'Pin to toolbar'}
        onClick={onStar}
        className={cn(
          'flex h-5 w-5 items-center justify-center rounded-[3px] transition-opacity hover:bg-white/10 cursor-pointer',
          starred ? 'text-amber-300 opacity-100' : 'text-ink-muted opacity-0 group-hover:opacity-100 hover:text-ink',
        )}
      >
        <Star className={cn('h-3 w-3', starred && 'fill-current')} />
      </button>
    </div>
  );
}
