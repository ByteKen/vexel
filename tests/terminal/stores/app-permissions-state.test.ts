import { beforeEach, describe, expect, it } from 'vitest';
import { useAppPermissionsStore } from '@/stores/app-permissions-state';

describe('app-permissions-state', () => {
  beforeEach(() => {
    useAppPermissionsStore.getState().resetAll();
  });

  it('prompts when a capability is set to ask and resolves false when denied', async () => {
    const store = useAppPermissionsStore.getState();
    expect(store.isAllowed('file_export')).toBe(false);

    const pendingPromise = store.requestPermission('file_export', 'tavi_performance_2026_12.png');
    expect(useAppPermissionsStore.getState().pending).toMatchObject({
      kind: 'file_export',
      detail: 'tavi_performance_2026_12.png',
    });

    useAppPermissionsStore.getState().respond(false, true);
    await expect(pendingPromise).resolves.toBe(false);
    expect(useAppPermissionsStore.getState().isAllowed('file_export')).toBe(false);
    expect(useAppPermissionsStore.getState().pending).toBeNull();
  });

  it('allows once without persisting when remember is false', async () => {
    const p1 = useAppPermissionsStore.getState().requestPermission('microphone', 'AI Chat local voice dictation');
    useAppPermissionsStore.getState().respond(true, false);
    await expect(p1).resolves.toBe(true);
    expect(useAppPermissionsStore.getState().isAllowed('microphone')).toBe(false);

    // Asking again opens the prompt again because it was allow-once
    const p2 = useAppPermissionsStore.getState().requestPermission('microphone');
    expect(useAppPermissionsStore.getState().pending?.kind).toBe('microphone');
    useAppPermissionsStore.getState().respond(false, false);
    await expect(p2).resolves.toBe(false);
  });

  it('persists always-allow when remember is true and supports resetting to ask', async () => {
    const p1 = useAppPermissionsStore.getState().requestPermission('file_export', 'chart.png');
    useAppPermissionsStore.getState().respond(true, true);
    await expect(p1).resolves.toBe(true);
    expect(useAppPermissionsStore.getState().isAllowed('file_export')).toBe(true);

    // Subsequent requests resolve immediately without opening a modal
    const immediate = await useAppPermissionsStore.getState().requestPermission('file_export', 'second.png');
    expect(immediate).toBe(true);
    expect(useAppPermissionsStore.getState().pending).toBeNull();

    // Settings can revoke back to ask
    useAppPermissionsStore.getState().setPermission('file_export', 'ask');
    expect(useAppPermissionsStore.getState().isAllowed('file_export')).toBe(false);
  });
});
