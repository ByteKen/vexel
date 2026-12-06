import { useState } from 'react';
import { Check, ChevronDown, ChevronRight, ClipboardCheck, Lock, Plus, RotateCcw } from 'lucide-react';
import { AnimatePresence } from 'motion/react';
import { cn } from '@/lib/utils';
import { getChecklistProgress, useTradeChecklistStore } from '@/stores/trade-checklist-state';
import { useWorkspaceStore } from '@/stores/workspace-state';
import { ChecklistContextMenu } from './checklist-context-menu';
import type { ChecklistItem } from '@/stores/trade-checklist-state';
import type { ChecklistMenuState } from './checklist-context-menu';

export function TradeChecklistCard() {
  const items = useTradeChecklistStore((s) => s.items);
  const requireBeforeOrder = useTradeChecklistStore((s) => s.requireBeforeOrder);
  const resetAfterOrder = useTradeChecklistStore((s) => s.resetAfterOrder);
  const collapsed = useTradeChecklistStore((s) => s.collapsed);
  const toggleItem = useTradeChecklistStore((s) => s.toggleItem);
  const addItem = useTradeChecklistStore((s) => s.addItem);
  const removeItem = useTradeChecklistStore((s) => s.removeItem);
  const renameItem = useTradeChecklistStore((s) => s.renameItem);
  const resetChecks = useTradeChecklistStore((s) => s.resetChecks);
  const restoreDefaults = useTradeChecklistStore((s) => s.restoreDefaults);
  const setRequireBeforeOrder = useTradeChecklistStore((s) => s.setRequireBeforeOrder);
  const setResetAfterOrder = useTradeChecklistStore((s) => s.setResetAfterOrder);
  const toggleCollapsed = useTradeChecklistStore((s) => s.toggleCollapsed);
  const clearGuardError = useWorkspaceStore((s) => s.clearGuardError);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [adding, setAdding] = useState(false);
  const [newRule, setNewRule] = useState('');
  const [menu, setMenu] = useState<ChecklistMenuState | null>(null);

  const { checked, total, ready, pct } = getChecklistProgress(items);
  const locked = requireBeforeOrder && !ready;

  const openMenu = (e: React.MouseEvent, item: ChecklistItem | null) => {
    e.preventDefault();
    e.stopPropagation();
    setMenu({ x: e.clientX, y: e.clientY, item });
  };

  const startEdit = (item: ChecklistItem) => {
    setAdding(false);
    setEditingId(item.id);
    setEditDraft(item.label);
  };

  const commitEdit = () => {
    if (editingId && editDraft.trim()) renameItem(editingId, editDraft);
    setEditingId(null);
    setEditDraft('');
  };

  const handleToggle = (id: string) => {
    toggleItem(id);
    clearGuardError();
  };

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRule.trim()) return;
    addItem(newRule);
    setNewRule('');
  };

  return (
    <section
      onContextMenu={(e) => openMenu(e, null)}
      className="flex flex-col gap-2 px-3 py-3 text-[10.5px]"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={toggleCollapsed}
          className="inline-flex min-w-0 items-center gap-1.5 text-[9.5px] font-semibold uppercase tracking-[0.09em] text-ink-muted hover:text-ink-secondary cursor-pointer"
        >
          {locked ? (
            <Lock className="h-3 w-3 shrink-0 text-bear-bright" />
          ) : (
            <ClipboardCheck className={cn('h-3 w-3 shrink-0', ready && total > 0 ? 'text-bull-bright' : 'text-ink-muted')} />
          )}
          <span className="truncate">Pre-Trade Checklist</span>
          {collapsed ? <ChevronRight className="h-3 w-3 shrink-0 opacity-60" /> : <ChevronDown className="h-3 w-3 shrink-0 opacity-60" />}
        </button>

        <span
          className={cn(
            'shrink-0 rounded-[3px] border px-1.5 py-0.5 font-num text-[8.5px] font-medium',
            locked
              ? 'border-bear/60 bg-bear/15 text-bear-bright'
              : ready && total > 0
                ? 'border-bull/50 bg-bull/14 text-bull-bright'
                : 'border-line bg-surface-deep text-ink-muted',
          )}
        >
          {locked ? `LOCK ${checked}/${total}` : ready && total > 0 ? `${checked}/${total} GO` : `${checked}/${total}`}
        </span>
      </div>

      {!collapsed && (
        <>
          <div className="h-[2px] w-full overflow-hidden rounded-full bg-line-muted">
            <div className={cn('h-full transition-[width] duration-200', locked ? 'bg-bear' : ready && total > 0 ? 'bg-bull' : 'bg-white')} style={{ width: `${total === 0 ? 0 : pct}%` }} />
          </div>

          <div className="flex flex-col gap-1">
            {items.length === 0 ? (
              <div className="flex items-center justify-between rounded-[4px] border border-dashed border-line bg-surface-deep px-2.5 py-2 text-[10px] text-ink-muted">
                <span>No rules configured.</span>
                <button type="button" onClick={restoreDefaults} className="font-num text-[9.5px] text-ink-secondary hover:text-ink cursor-pointer">
                  Restore defaults
                </button>
              </div>
            ) : (
              items.map((item) =>
                editingId === item.id ? (
                  <div key={item.id} className="flex items-center rounded-[4px] border border-line-focus bg-elevated px-2 py-1">
                    <input
                      type="text" autoFocus value={editDraft} maxLength={120}
                      onChange={(e) => setEditDraft(e.target.value)}
                      onBlur={commitEdit}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') { e.preventDefault(); commitEdit(); }
                        if (e.key === 'Escape') { e.preventDefault(); setEditingId(null); setEditDraft(''); }
                      }}
                      className="min-w-0 flex-1 bg-transparent text-[10px] text-ink outline-none"
                    />
                  </div>
                ) : (
                  <button
                    key={item.id}
                    type="button"
                    role="checkbox"
                    aria-checked={item.checked}
                    title="Click to toggle · Right-click to edit or remove"
                    onClick={() => handleToggle(item.id)}
                    onContextMenu={(e) => openMenu(e, item)}
                    className={cn(
                      'flex w-full items-center gap-2 rounded-[4px] border px-2 py-1.5 text-left text-[10px] transition-colors cursor-pointer',
                      menu?.item?.id === item.id
                        ? 'border-line-focus bg-hover/60 text-ink'
                        : item.checked
                          ? ready
                            ? 'border-bull/30 bg-bull/8 text-ink-secondary'
                            : 'border-line-muted bg-surface-deep/60 text-ink-muted'
                          : 'border-line bg-surface-deep text-ink-secondary hover:border-line-focus hover:text-ink',
                    )}
                  >
                    <span className={cn('flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-[2.5px] border transition-colors', item.checked ? (ready ? 'border-bull bg-bull text-black' : 'border-white bg-white text-black') : 'border-line-focus bg-elevated')}>
                      {item.checked && <Check className="h-2.5 w-2.5 stroke-[3]" />}
                    </span>
                    <span className={cn('min-w-0 flex-1 leading-tight', item.checked && 'line-through decoration-line-focus')}>
                      {item.label}
                    </span>
                  </button>
                ),
              )
            )}
          </div>

          {adding ? (
            <form onSubmit={handleAddSubmit} className="flex items-center gap-1">
              <input
                type="text" autoFocus value={newRule} maxLength={120}
                onChange={(e) => setNewRule(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Escape') { setAdding(false); setNewRule(''); } }}
                placeholder="Add discipline rule…"
                className="h-[26px] min-w-0 flex-1 rounded-[4px] border border-line bg-elevated px-2 text-[10px] text-ink placeholder:text-ink-muted outline-none focus:border-line-focus"
              />
              <button type="submit" disabled={!newRule.trim()} className="inline-flex h-[26px] shrink-0 items-center rounded-[4px] bg-white px-2 text-[9.5px] font-semibold text-black hover:bg-neutral-200 disabled:opacity-40 cursor-pointer">
                Add
              </button>
            </form>
          ) : (
            <div className="flex items-center justify-between px-0.5 text-[9.5px] text-ink-muted">
              <button type="button" onClick={() => setAdding(true)} className="inline-flex items-center gap-1 transition-colors hover:text-ink cursor-pointer">
                <Plus className="h-3 w-3" /> Add rule
              </button>
              {checked > 0 && (
                <button type="button" onClick={resetChecks} className="inline-flex items-center gap-1 transition-colors hover:text-ink cursor-pointer">
                  <RotateCcw className="h-2.5 w-2.5" /> Reset
                </button>
              )}
            </div>
          )}

          <div className="flex flex-col gap-1.5 pt-0.5">
            <div className="flex items-center justify-between gap-2 rounded-[4px] border border-line bg-surface-deep px-2.5 py-1.5 text-[10px]">
              <span className="text-ink-secondary">Lock orders until all checked</span>
              <button
                type="button"
                role="switch"
                aria-checked={requireBeforeOrder}
                onClick={() => { setRequireBeforeOrder(!requireBeforeOrder); clearGuardError(); }}
                className={cn(
                  'flex h-[18px] w-[32px] shrink-0 items-center rounded-full border p-0.5 transition-colors cursor-pointer',
                  requireBeforeOrder ? 'border-white/50 bg-white justify-end' : 'border-line bg-elevated justify-start',
                )}
              >
                <span className={cn('h-3 w-3 rounded-full transition-colors', requireBeforeOrder ? 'bg-black' : 'bg-ink-muted')} />
              </button>
            </div>
            <label className="flex items-center justify-between gap-2 px-1 text-[9.5px] text-ink-muted cursor-pointer">
              <span>Auto-reset checks after order</span>
              <input
                type="checkbox"
                checked={resetAfterOrder}
                onChange={(e) => setResetAfterOrder(e.target.checked)}
                className="h-3 w-3 accent-white"
              />
            </label>
          </div>
        </>
      )}

      <AnimatePresence>
        {menu && (
          <ChecklistContextMenu
            menu={menu}
            hasChecked={checked > 0}
            onToggle={handleToggle}
            onEdit={startEdit}
            onRemove={(id) => { if (editingId === id) setEditingId(null); removeItem(id); }}
            onAdd={() => { if (collapsed) toggleCollapsed(); setAdding(true); }}
            onResetChecks={resetChecks}
            onRestoreDefaults={restoreDefaults}
            onClose={() => setMenu(null)}
          />
        )}
      </AnimatePresence>
    </section>
  );
}
