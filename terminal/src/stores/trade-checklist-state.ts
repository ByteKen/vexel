import { create } from 'zustand';

export interface ChecklistItem {
  id: string;
  label: string;
  checked: boolean;
}

interface PersistedChecklist {
  items: ChecklistItem[];
  requireBeforeOrder: boolean;
  resetAfterOrder: boolean;
  collapsed: boolean;
}

const LS_KEY = 'vexel.preTradeChecklist.v1';
const MAX_LABEL_LEN = 120;

export const DEFAULT_CHECKLIST_ITEMS: readonly Omit<ChecklistItem, 'checked'>[] = [
  { id: 'chk-htf', label: 'HTF bias & structure aligned' },
  { id: 'chk-poi', label: 'Key POI / liquidity sweep confirmed' },
  { id: 'chk-news', label: 'No high-impact news within 15m' },
  { id: 'chk-risk', label: 'Invalidation (SL) & R:R defined' },
  { id: 'chk-mind', label: 'Calm state — no FOMO or revenge' },
];

export function createDefaultChecklist(): ChecklistItem[] {
  return DEFAULT_CHECKLIST_ITEMS.map((item) => ({ ...item, checked: false }));
}

function loadPersisted(): PersistedChecklist {
  const fallback: PersistedChecklist = {
    items: createDefaultChecklist(),
    requireBeforeOrder: false,
    resetAfterOrder: true,
    collapsed: false,
  };
  try {
    const raw = globalThis.localStorage?.getItem(LS_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<PersistedChecklist>;
    const items = Array.isArray(parsed.items)
      ? parsed.items
          .filter((i): i is ChecklistItem => Boolean(i && typeof i.id === 'string' && typeof i.label === 'string'))
          .map((i) => ({ id: i.id, label: i.label.trim().slice(0, MAX_LABEL_LEN), checked: Boolean(i.checked) }))
          .filter((i) => i.label.length > 0)
      : fallback.items;
    return {
      items,
      requireBeforeOrder: Boolean(parsed.requireBeforeOrder),
      resetAfterOrder: parsed.resetAfterOrder !== false,
      collapsed: Boolean(parsed.collapsed),
    };
  } catch {
    return fallback;
  }
}

function savePersisted(next: PersistedChecklist): void {
  try {
    globalThis.localStorage?.setItem(LS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

export function getChecklistProgress(items: readonly ChecklistItem[]): {
  checked: number;
  total: number;
  ready: boolean;
  pct: number;
} {
  const total = items.length;
  const checked = items.reduce((acc, item) => acc + (item.checked ? 1 : 0), 0);
  const ready = total === 0 || checked === total;
  const pct = total === 0 ? 100 : Math.round((checked / total) * 100);
  return { checked, total, ready, pct };
}

export function evaluateChecklistGuard(items: readonly ChecklistItem[], requireBeforeOrder: boolean): string | null {
  if (!requireBeforeOrder) return null;
  const { checked, total, ready } = getChecklistProgress(items);
  if (ready) return null;
  return `Pre-trade checklist incomplete (${checked}/${total} checked).`;
}

interface TradeChecklistState extends PersistedChecklist {
  toggleItem: (id: string) => void;
  addItem: (label: string) => void;
  removeItem: (id: string) => void;
  renameItem: (id: string, label: string) => void;
  resetChecks: () => void;
  restoreDefaults: () => void;
  setRequireBeforeOrder: (enabled: boolean) => void;
  setResetAfterOrder: (enabled: boolean) => void;
  toggleCollapsed: () => void;
}

const initial = loadPersisted();

function commit(
  set: (partial: Partial<PersistedChecklist>) => void,
  get: () => TradeChecklistState,
  patch: Partial<PersistedChecklist>,
): void {
  const cur = get();
  const next: PersistedChecklist = {
    items: patch.items ?? cur.items,
    requireBeforeOrder: patch.requireBeforeOrder ?? cur.requireBeforeOrder,
    resetAfterOrder: patch.resetAfterOrder ?? cur.resetAfterOrder,
    collapsed: patch.collapsed ?? cur.collapsed,
  };
  set(next);
  savePersisted(next);
}

export const useTradeChecklistStore = create<TradeChecklistState>((set, get) => ({
  ...initial,
  toggleItem: (id) =>
    commit(set, get, {
      items: get().items.map((item) => (item.id === id ? { ...item, checked: !item.checked } : item)),
    }),
  addItem: (rawLabel) => {
    const label = rawLabel.trim().slice(0, MAX_LABEL_LEN);
    if (!label) return;
    const item: ChecklistItem = { id: `chk-${Date.now()}-${Math.floor(Math.random() * 999)}`, label, checked: false };
    commit(set, get, { items: [...get().items, item] });
  },
  removeItem: (id) => commit(set, get, { items: get().items.filter((item) => item.id !== id) }),
  renameItem: (id, rawLabel) => {
    const label = rawLabel.trim().slice(0, MAX_LABEL_LEN);
    if (!label) return;
    commit(set, get, {
      items: get().items.map((item) => (item.id === id ? { ...item, label } : item)),
    });
  },
  resetChecks: () =>
    commit(set, get, { items: get().items.map((item) => (item.checked ? { ...item, checked: false } : item)) }),
  restoreDefaults: () => commit(set, get, { items: createDefaultChecklist() }),
  setRequireBeforeOrder: (requireBeforeOrder) => commit(set, get, { requireBeforeOrder }),
  setResetAfterOrder: (resetAfterOrder) => commit(set, get, { resetAfterOrder }),
  toggleCollapsed: () => commit(set, get, { collapsed: !get().collapsed }),
}));

export function checkPreTradeChecklistGuard(): string | null {
  const { items, requireBeforeOrder } = useTradeChecklistStore.getState();
  return evaluateChecklistGuard(items, requireBeforeOrder);
}

export function resetChecklistAfterOrder(): void {
  const state = useTradeChecklistStore.getState();
  if (state.resetAfterOrder && state.items.some((i) => i.checked)) {
    state.resetChecks();
  }
}
