import { BUILTIN_AGENT_SKILLS, MAX_STORED_SKILLS } from './chat-skills.types';
import type { AgentSkill, AgentSkillInput } from './chat-skills.types';

const SKILLS_STORAGE_KEY = 'tavi.ai.agent.skills.v1';
const SEEDED_BUILTINS_KEY = 'tavi.ai.agent.skills.seeded.v1';

function mergeNewBuiltins(saved: AgentSkill[]): AgentSkill[] {
  try {
    const rawSeeded = window.localStorage.getItem(SEEDED_BUILTINS_KEY);
    const seeded = new Set<string>(rawSeeded ? (JSON.parse(rawSeeded) as string[]) : []);
    const existingIds = new Set(saved.map((s) => s.id));
    const additions = BUILTIN_AGENT_SKILLS.filter((b) => !seeded.has(b.id) && !existingIds.has(b.id));
    for (const b of BUILTIN_AGENT_SKILLS) seeded.add(b.id);
    window.localStorage.setItem(SEEDED_BUILTINS_KEY, JSON.stringify([...seeded]));
    if (additions.length === 0) return saved;
    const merged = [...additions, ...saved].slice(0, MAX_STORED_SKILLS);
    window.localStorage.setItem(SKILLS_STORAGE_KEY, JSON.stringify(merged));
    return merged;
  } catch {
    return saved;
  }
}

export function normalizeSkillSlug(raw: string): string {
  const clean = raw
    .trim()
    .toLowerCase()
    .replace(/^\/+/, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  return clean || 'custom-skill';
}

export function loadAgentSkills(): AgentSkill[] {
  if (typeof window === 'undefined') return [...BUILTIN_AGENT_SKILLS];
  try {
    const raw = window.localStorage.getItem(SKILLS_STORAGE_KEY);
    if (!raw) return [...BUILTIN_AGENT_SKILLS];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [...BUILTIN_AGENT_SKILLS];
    const loaded = (parsed as Partial<AgentSkill>[])
      .filter((s): s is AgentSkill => Boolean(s && typeof s.id === 'string' && typeof s.name === 'string' && typeof s.instructions === 'string'))
      .slice(0, MAX_STORED_SKILLS)
      .map((s) => ({
        id: s.id,
        slug: normalizeSkillSlug(s.slug || s.name),
        name: s.name.trim().slice(0, 48),
        description: (s.description ?? '').trim().slice(0, 140),
        instructions: s.instructions.trim().slice(0, 4000),
        builtin: Boolean(s.builtin),
        updatedAtUtc: s.updatedAtUtc || new Date().toISOString(),
      }));
    return mergeNewBuiltins(loaded);
  } catch {
    return [...BUILTIN_AGENT_SKILLS];
  }
}

export function saveAgentSkills(skills: readonly AgentSkill[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SKILLS_STORAGE_KEY, JSON.stringify(skills.slice(0, MAX_STORED_SKILLS)));
  } catch { /* quota */ }
}

export function ensureUniqueSlug(desired: string, existing: readonly AgentSkill[], excludeId?: string): string {
  const base = normalizeSkillSlug(desired);
  const taken = new Set(existing.filter((s) => s.id !== excludeId).map((s) => s.slug));
  if (!taken.has(base)) return base;
  for (let i = 2; i <= 50; i += 1) {
    const candidate = `${base.slice(0, 28)}-${i}`;
    if (!taken.has(candidate)) return candidate;
  }
  return `${base.slice(0, 24)}-${Date.now().toString(36).slice(-4)}`;
}

/** Parses a `SKILL.md` or plain `.md` file (supporting optional YAML frontmatter) into a skill draft. */
export function parseMarkdownSkillFile(filename: string, rawText: string): AgentSkillInput {
  const normalized = rawText.replace(/\r\n/g, '\n').trim();
  const baseName = filename.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim();
  let name = baseName && baseName.toLowerCase() !== 'skill' ? baseName : 'Imported Skill';
  let description = '';
  let body = normalized;

  const fmMatch = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(normalized);
  if (fmMatch) {
    const header = fmMatch[1];
    body = fmMatch[2].trim();
    const nameLine = /^name\s*:\s*["']?(.+?)["']?\s*$/m.exec(header);
    const descLine = /^description\s*:\s*["']?(.+?)["']?\s*$/m.exec(header);
    if (nameLine?.[1]?.trim()) name = nameLine[1].trim();
    if (descLine?.[1]?.trim()) description = descLine[1].trim();
  } else {
    const heading = /^#\s+(.+)$/m.exec(body);
    if (heading?.[1]?.trim()) name = heading[1].trim();
  }

  if (!description) {
    const firstLine = body
      .split('\n')
      .map((l) => l.replace(/^#+\s*/, '').trim())
      .find((l) => l.length > 0 && !l.startsWith('```'));
    description = (firstLine ?? 'Custom imported markdown skill').slice(0, 140);
  }

  return {
    name: name.slice(0, 48),
    slug: normalizeSkillSlug(name),
    description: description.slice(0, 140),
    instructions: body.slice(0, 4000),
  };
}

export interface SlashTokenMatch {
  start: number;
  query: string;
}

/** Detects a trailing `/query` command trigger at line start or after whitespace (ignores URLs / ratios). */
export function extractTrailingSlashQuery(draft: string): SlashTokenMatch | null {
  const match = /(^|[\s])\/([a-zA-Z0-9_-]*)$/.exec(draft);
  if (!match) return null;
  const start = match.index + match[1].length;
  return { start, query: match[2].toLowerCase() };
}

/** Removes the active trailing `/query` token cleanly after a user selects a skill from the menu. */
export function removeSlashToken(draft: string, tokenStart: number): string {
  const before = draft.slice(0, Math.max(0, tokenStart));
  return before.endsWith(' ') ? before : before.trimEnd();
}

export function filterAgentSkills(skills: readonly AgentSkill[], query: string): AgentSkill[] {
  const q = query.trim().toLowerCase().replace(/^\/+/, '');
  if (!q) return [...skills];
  return skills.filter(
    (s) =>
      s.slug.includes(q) ||
      s.name.toLowerCase().includes(q) ||
      s.description.toLowerCase().includes(q),
  );
}
