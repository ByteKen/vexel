import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  ensureUniqueSlug,
  extractTrailingSlashQuery,
  filterAgentSkills,
  loadAgentSkills,
  normalizeSkillSlug,
  parseMarkdownSkillFile,
  removeSlashToken,
  saveAgentSkills,
} from '@/lib/chat/chat-skills-storage';
import { BUILTIN_AGENT_SKILLS } from '@/lib/chat/chat-skills.types';

function installMemoryWindow(): void {
  const store = new Map<string, string>();
  Object.defineProperty(globalThis, 'window', {
    value: {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => { store.set(k, v); },
        removeItem: (k: string) => { store.delete(k); },
        clear: () => { store.clear(); },
      },
    },
    configurable: true,
    writable: true,
  });
}

describe('chat-skills-storage', () => {
  beforeEach(() => installMemoryWindow());
  afterEach(() => { delete (globalThis as { window?: unknown }).window; });

  it('parses SKILL.md YAML frontmatter and plain markdown headings cleanly', () => {
    const md = [
      '---',
      'name: ICT Silver Bullet',
      'description: Look for 10:00-11:00 NY FVG sweep setups',
      '---',
      '1. Identify prior session liquidity.',
      '2. Wait for displacement + FVG.',
    ].join('\n');
    const parsed = parseMarkdownSkillFile('SKILL.md', md);
    expect(parsed.name).toBe('ICT Silver Bullet');
    expect(parsed.slug).toBe('ict-silver-bullet');
    expect(parsed.description).toBe('Look for 10:00-11:00 NY FVG sweep setups');
    expect(parsed.instructions).toContain('displacement + FVG');

    const plain = parseMarkdownSkillFile('orb-playbook.md', '# Opening Range Breakout\nMark first 15m high and low.');
    expect(plain.name).toBe('Opening Range Breakout');
    expect(plain.slug).toBe('opening-range-breakout');
    expect(plain.description).toContain('Opening Range Breakout');
  });

  it('detects trailing slash commands without false positives on URLs or ratios', () => {
    expect(extractTrailingSlashQuery('/')).toEqual({ start: 0, query: '' });
    expect(extractTrailingSlashQuery('/pine')).toEqual({ start: 0, query: 'pine' });
    expect(extractTrailingSlashQuery('check gold /risk-au')).toEqual({ start: 11, query: 'risk-au' });
    expect(extractTrailingSlashQuery('https://example.com/news')).toBeNull();
    expect(extractTrailingSlashQuery('risk 1/2 R:R')).toBeNull();
    expect(removeSlashToken('check gold /risk', 11)).toBe('check gold ');
    expect(removeSlashToken('/pine', 0)).toBe('');
  });

  it('persists custom skills, enforces unique slugs, and filters by slug/name/description', () => {
    const defaults = loadAgentSkills();
    expect(defaults.length).toBe(BUILTIN_AGENT_SKILLS.length);
    expect(normalizeSkillSlug('  /My Strategy!!  ')).toBe('my-strategy');
    expect(ensureUniqueSlug('risk-audit', defaults)).toBe('risk-audit-2');

    const custom = {
      id: 'sk-1',
      slug: 'ny-sweep',
      name: 'NY Open Sweep',
      description: 'Focus on NY open stop hunts',
      instructions: 'Check Asia & London extremes.',
      updatedAtUtc: '2026-12-20T05:00:00Z',
    };
    saveAgentSkills([custom, ...defaults]);
    const reloaded = loadAgentSkills();
    expect(reloaded[0].slug).toBe('ny-sweep');
    expect(filterAgentSkills(reloaded, 'sweep').map((s) => s.slug)).toEqual(['ny-sweep']);
    expect(filterAgentSkills(reloaded, 'repaint').map((s) => s.slug)).toEqual(['pine-v5']);
  });
});
