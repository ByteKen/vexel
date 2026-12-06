import { describe, expect, it } from 'vitest';
import { checkLatestGithubRelease, compareSemver } from '@/lib/updates/update-check-utils';

describe('update-check-utils', () => {
  it('compares semantic versions with or without leading v', () => {
    expect(compareSemver('0.2.0', '0.1.0')).toBe(1);
    expect(compareSemver('v1.0.0', '0.9.9')).toBe(1);
    expect(compareSemver('v0.1.0', '0.1.0')).toBe(0);
    expect(compareSemver('0.1.0', '0.1.1')).toBe(-1);
  });

  it('detects newer GitHub release and handles 404 cleanly', async () => {
    const fakeNewer = (async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        tag_name: 'v0.2.0',
        html_url: 'https://github.com/ByteKen/vexel/releases/tag/v0.2.0',
        body: 'Context Engine v2 and Settings modal',
        published_at: '2026-12-05T10:00:00Z',
      }),
    })) as unknown as typeof fetch;

    const avail = await checkLatestGithubRelease('0.1.0', 'ByteKen/vexel', fakeNewer);
    expect(avail.status).toBe('update-available');
    if (avail.status === 'update-available') {
      expect(avail.latest).toBe('0.2.0');
      expect(avail.url).toContain('v0.2.0');
    }

    const fake404 = (async () => ({ ok: false, status: 404 })) as unknown as typeof fetch;
    const none = await checkLatestGithubRelease('0.1.0', 'ByteKen/vexel', fake404);
    expect(none.status).toBe('no-releases');
  });
});
