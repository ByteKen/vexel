import { describe, expect, it } from 'vitest';
import {
  formatBytes,
  isSafeHttpsUrl,
  parseChangelogMarkdown,
  parseInlineMarkdown,
} from '@/lib/updates/changelog-utils';

describe('changelog-utils', () => {
  it('parses headings, bullets, numbered lists, blockquotes, rules, and paragraphs', () => {
    const md = [
      '## What changed',
      '',
      '- Added **in-app auto-updater** via `tauri-plugin-updater`',
      '* Fixed chart countdown sync',
      '1. First migration step',
      '> [!NOTE] Unsigned builds show SmartScreen once.',
      '---',
      'See [Release notes](https://github.com/ByteKen/vexel/releases/tag/v0.2.0) for details.',
    ].join('\n');

    const blocks = parseChangelogMarkdown(md);
    expect(blocks.map((b) => b.kind)).toEqual([
      'heading',
      'bullet',
      'bullet',
      'ordered',
      'quote',
      'rule',
      'paragraph',
    ]);
    expect(blocks[0]).toEqual({ kind: 'heading', level: 2, tokens: [{ kind: 'text', text: 'What changed' }] });
    expect(blocks[4]).toEqual({ kind: 'quote', tokens: [{ kind: 'text', text: 'Unsigned builds show SmartScreen once.' }] });
  });

  it('parses inline bold, code, and https-only links while rejecting unsafe schemes', () => {
    expect(parseInlineMarkdown('Use `v0.2.0` from **GitHub** [here](https://github.com/ByteKen/vexel)')).toEqual([
      { kind: 'text', text: 'Use ' },
      { kind: 'code', text: 'v0.2.0' },
      { kind: 'text', text: ' from ' },
      { kind: 'bold', text: 'GitHub' },
      { kind: 'text', text: ' ' },
      { kind: 'link', label: 'here', href: 'https://github.com/ByteKen/vexel' },
    ]);
    expect(isSafeHttpsUrl('https://github.com/ByteKen/vexel')).toBe(true);
    expect(isSafeHttpsUrl('http://example.com')).toBe(false);
    expect(isSafeHttpsUrl('javascript:alert(1)')).toBe(false);
    expect(parseInlineMarkdown('[bad](javascript:alert(1))')).toEqual([
      { kind: 'text', text: '[bad](javascript:alert(1))' },
    ]);
  });

  it('formats byte counts cleanly', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(12_800)).toBe('13 KB');
    expect(formatBytes(19_300_000)).toBe('18.4 MB');
  });
});
