import { describe, expect, it } from 'vitest';
import { SCRIPT_TEMPLATES } from '@/lib/script/script-templates';
import { useScriptStore } from '@/stores/script-state';

describe('useScriptStore built-in vs My Scripts', () => {
  it('toggles built-in scripts in place without creating duplicates in My Scripts', () => {
    const store = useScriptStore.getState();
    const initialCustom = store.scripts.filter((s) => !s.builtin).length;
    const builtins = store.scripts.filter((s) => s.builtin);
    expect(builtins.length).toBe(SCRIPT_TEMPLATES.length);

    const rsi = builtins.find((s) => !s.overlay);
    expect(rsi).toBeDefined();
    const rsiId = rsi!.id;
    expect(rsi?.enabled).toBe(false);

    store.toggleScriptEnabled(rsiId);
    const afterEnable = useScriptStore.getState().scripts;
    expect(afterEnable.find((s) => s.id === rsiId)?.enabled).toBe(true);
    expect(afterEnable.find((s) => s.id === rsiId)?.builtin).toBe(true);
    expect(afterEnable.filter((s) => !s.builtin).length).toBe(initialCustom);

    store.setInputOverride(rsiId, 'in_1', 21);
    expect(useScriptStore.getState().scripts.filter((s) => !s.builtin).length).toBe(initialCustom);

    store.deleteScript(rsiId);
    expect(useScriptStore.getState().scripts.some((s) => s.id === rsiId)).toBe(true);

    store.toggleScriptEnabled(rsiId);
    store.resetInputOverrides(rsiId);
    expect(useScriptStore.getState().scripts.find((s) => s.id === rsiId)?.enabled).toBe(false);
  });

  it('forks modified built-in code into My Scripts on save while keeping the built-in intact', () => {
    const store = useScriptStore.getState();
    const orig = store.scripts.find((s) => s.builtin);
    expect(orig).toBeDefined();
    const origId = orig!.id;

    store.selectScript(origId);
    store.updateDraft('//@version=6\nindicator("Custom EMA", overlay=true)\nplot(ta.ema(close, 9))');
    store.saveScript(true, 'Custom EMA');

    const state = useScriptStore.getState();
    const created = state.scripts.find((s) => !s.builtin && s.name === 'Custom EMA');
    expect(created).toBeDefined();
    expect(created?.enabled).toBe(true);
    expect(state.scripts.find((s) => s.id === origId)?.code).toBe(orig?.code);

    if (created) store.deleteScript(created.id);
  });
});
