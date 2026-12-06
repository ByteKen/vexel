import { describe, expect, it } from 'vitest';
import { shouldAutoPromptUpdate } from '@/stores/update-state';
import type { SharedUpdateOutcome } from '@/stores/update-state';

const SAMPLE_UPDATE: SharedUpdateOutcome = {
  status: 'update-available',
  current: '0.1.0',
  latest: '0.2.0',
  url: 'https://github.com/ByteKen/vexel/releases/tag/v0.2.0',
  notes: '## Highlights\n- In-app updater',
  publishedAt: '2026-12-06T00:00:00Z',
  checkedAt: '07:30:00',
  canInstallInApp: true,
  updaterNote: null,
};

describe('shouldAutoPromptUpdate', () => {
  it('returns true only for unskipped, unprompted newer updates', () => {
    expect(shouldAutoPromptUpdate(null, null, null)).toBe(false);
    expect(shouldAutoPromptUpdate({ status: 'up-to-date', current: '0.1.0', latest: '0.1.0', checkedAt: '07:30:00' }, null, null)).toBe(false);
    expect(shouldAutoPromptUpdate(SAMPLE_UPDATE, null, null)).toBe(true);
    expect(shouldAutoPromptUpdate(SAMPLE_UPDATE, '0.2.0', null)).toBe(false);
    expect(shouldAutoPromptUpdate(SAMPLE_UPDATE, '0.3.0', null)).toBe(false);
    expect(shouldAutoPromptUpdate(SAMPLE_UPDATE, '0.1.5', null)).toBe(true);
    expect(shouldAutoPromptUpdate(SAMPLE_UPDATE, null, '0.2.0')).toBe(false);
  });
});
