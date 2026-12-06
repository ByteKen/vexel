import { describe, expect, it } from 'vitest';
import {
  createDefaultChecklist,
  evaluateChecklistGuard,
  getChecklistProgress,
} from '@/stores/trade-checklist-state';

describe('trade-checklist-state', () => {
  it('computes checklist progress and treats empty list as ready', () => {
    const items = createDefaultChecklist();
    expect(getChecklistProgress(items)).toEqual({ checked: 0, total: 5, ready: false, pct: 0 });
    expect(getChecklistProgress([])).toEqual({ checked: 0, total: 0, ready: true, pct: 100 });

    const partial = items.map((item, idx) => ({ ...item, checked: idx < 3 }));
    expect(getChecklistProgress(partial)).toEqual({ checked: 3, total: 5, ready: false, pct: 60 });

    const all = items.map((item) => ({ ...item, checked: true }));
    expect(getChecklistProgress(all)).toEqual({ checked: 5, total: 5, ready: true, pct: 100 });
  });

  it('blocks orders only when requireBeforeOrder is enabled and rules remain unchecked', () => {
    const items = createDefaultChecklist();
    expect(evaluateChecklistGuard(items, false)).toBeNull();
    expect(evaluateChecklistGuard(items, true)).toBe('Pre-trade checklist incomplete (0/5 checked).');

    const partial = items.map((item, idx) => ({ ...item, checked: idx < 2 }));
    expect(evaluateChecklistGuard(partial, true)).toBe('Pre-trade checklist incomplete (2/5 checked).');

    const all = items.map((item) => ({ ...item, checked: true }));
    expect(evaluateChecklistGuard(all, true)).toBeNull();
    expect(evaluateChecklistGuard([], true)).toBeNull();
  });
});
