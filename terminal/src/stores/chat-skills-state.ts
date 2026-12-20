import { create } from 'zustand';
import {
  ensureUniqueSlug,
  loadAgentSkills,
  parseMarkdownSkillFile,
  saveAgentSkills,
} from '@/lib/chat/chat-skills-storage';
import { BUILTIN_AGENT_SKILLS, MAX_ATTACHED_SKILLS, MAX_STORED_SKILLS } from '@/lib/chat/chat-skills.types';
import type { AgentSkill, AgentSkillInput } from '@/lib/chat/chat-skills.types';

interface ChatSkillsStore {
  skills: AgentSkill[];
  attachedIds: string[];

  attachSkill: (id: string) => void;
  detachSkill: (id: string) => void;
  clearAttached: () => void;
  upsertSkill: (input: AgentSkillInput) => AgentSkill | null;
  deleteSkill: (id: string) => void;
  importMarkdownSkill: (filename: string, rawText: string) => AgentSkill | null;
  restoreStarterSkills: () => void;
  getAttachedSkills: () => AgentSkill[];
}

export const useChatSkillsStore = create<ChatSkillsStore>((set, get) => ({
  skills: loadAgentSkills(),
  attachedIds: [],

  attachSkill: (id) =>
    set((s) => {
      if (s.attachedIds.includes(id)) return s;
      if (!s.skills.some((sk) => sk.id === id)) return s;
      const next = [...s.attachedIds, id].slice(-MAX_ATTACHED_SKILLS);
      return { attachedIds: next };
    }),

  detachSkill: (id) =>
    set((s) => ({ attachedIds: s.attachedIds.filter((item) => item !== id) })),

  clearAttached: () => set({ attachedIds: [] }),

  upsertSkill: (input) => {
    const name = input.name.trim().slice(0, 48);
    const instructions = input.instructions.trim().slice(0, 4000);
    if (!name || !instructions) return null;
    const prev = get().skills;
    const now = new Date().toISOString();
    const slug = ensureUniqueSlug(input.slug || name, prev, input.id);
    const existing = input.id ? prev.find((s) => s.id === input.id) : undefined;
    const saved: AgentSkill = {
      id: existing?.id ?? `skill-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      slug,
      name,
      description: input.description.trim().slice(0, 140),
      instructions,
      builtin: existing?.builtin ?? false,
      updatedAtUtc: now,
    };
    const next = existing
      ? prev.map((s) => (s.id === existing.id ? saved : s))
      : [saved, ...prev].slice(0, MAX_STORED_SKILLS);
    saveAgentSkills(next);
    set({ skills: next });
    return saved;
  },

  deleteSkill: (id) =>
    set((s) => {
      const next = s.skills.filter((sk) => sk.id !== id);
      saveAgentSkills(next);
      return { skills: next, attachedIds: s.attachedIds.filter((a) => a !== id) };
    }),

  importMarkdownSkill: (filename, rawText) => {
    const parsed = parseMarkdownSkillFile(filename, rawText);
    const created = get().upsertSkill(parsed);
    if (created && get().attachedIds.length < MAX_ATTACHED_SKILLS) {
      get().attachSkill(created.id);
    }
    return created;
  },

  restoreStarterSkills: () =>
    set((s) => {
      const existingIds = new Set(s.skills.map((sk) => sk.id));
      const missing = BUILTIN_AGENT_SKILLS.filter((b) => !existingIds.has(b.id));
      if (missing.length === 0) return s;
      const next = [...s.skills, ...missing].slice(0, MAX_STORED_SKILLS);
      saveAgentSkills(next);
      return { skills: next };
    }),

  getAttachedSkills: () => {
    const { skills, attachedIds } = get();
    return attachedIds
      .map((id) => skills.find((sk) => sk.id === id))
      .filter((sk): sk is AgentSkill => Boolean(sk));
  },
}));
