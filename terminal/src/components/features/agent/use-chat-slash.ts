import { useEffect, useMemo, useState } from 'react';
import {
  extractTrailingSlashQuery,
  filterAgentSkills,
  removeSlashToken,
} from '@/lib/chat/chat-skills-storage';
import { useChatSkillsStore } from '@/stores/chat-skills-state';
import type { RefObject } from 'react';
import type { AgentSkill } from '@/lib/chat/chat-skills.types';

interface UseChatSlashArgs {
  draft: string;
  needsKey: boolean;
  streaming: boolean;
  composerRef: RefObject<HTMLDivElement | null>;
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  onDraftChange: (v: string) => void;
}

export function useChatSlash({
  draft,
  needsKey,
  streaming,
  composerRef,
  textareaRef,
  onDraftChange,
}: UseChatSlashArgs) {
  const [manualSlash, setManualSlash] = useState(false);
  const [dismissedDraft, setDismissedDraft] = useState<string | null>(null);
  const [slashIdx, setSlashIdx] = useState(0);

  const skills = useChatSkillsStore((s) => s.skills);
  const attachedIds = useChatSkillsStore((s) => s.attachedIds);
  const attachSkill = useChatSkillsStore((s) => s.attachSkill);
  const detachSkill = useChatSkillsStore((s) => s.detachSkill);

  const attachedSkills = useMemo(
    () => attachedIds.map((id) => skills.find((sk) => sk.id === id)).filter((sk): sk is AgentSkill => Boolean(sk)),
    [skills, attachedIds],
  );

  const slashMatch = useMemo(() => extractTrailingSlashQuery(draft), [draft]);
  const query = slashMatch?.query ?? '';
  const autoSlash = slashMatch !== null && dismissedDraft !== draft;
  const slashOpen = (manualSlash || autoSlash) && !needsKey && !streaming;
  const filteredSkills = useMemo(() => filterAgentSkills(skills, query), [skills, query]);
  const safeSlashIdx = filteredSkills.length > 0 ? Math.min(slashIdx, filteredSkills.length - 1) : 0;

  useEffect(() => { setSlashIdx(0); }, [query, manualSlash]);

  useEffect(() => {
    if (!slashOpen) return;
    const onDown = (e: MouseEvent) => {
      if (composerRef.current && !composerRef.current.contains(e.target as Node)) {
        setManualSlash(false);
        setDismissedDraft(draft);
      }
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [slashOpen, draft, composerRef]);

  const selectSkill = (skill: AgentSkill) => {
    attachSkill(skill.id);
    if (slashMatch) onDraftChange(removeSlashToken(draft, slashMatch.start));
    setManualSlash(false);
    setDismissedDraft(null);
    textareaRef.current?.focus();
  };

  const handleSlashKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>): boolean => {
    if (!slashOpen) return false;
    if (e.key === 'ArrowDown' && filteredSkills.length > 0) {
      e.preventDefault();
      setSlashIdx((i) => (i + 1) % filteredSkills.length);
      return true;
    }
    if (e.key === 'ArrowUp' && filteredSkills.length > 0) {
      e.preventDefault();
      setSlashIdx((i) => (i - 1 + filteredSkills.length) % filteredSkills.length);
      return true;
    }
    if ((e.key === 'Enter' || e.key === 'Tab') && filteredSkills[safeSlashIdx]) {
      e.preventDefault();
      selectSkill(filteredSkills[safeSlashIdx]);
      return true;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      setManualSlash(false);
      setDismissedDraft(draft);
      return true;
    }
    return false;
  };

  return {
    attachedIds,
    attachedSkills,
    detachSkill,
    slashOpen,
    query,
    filteredSkills,
    safeSlashIdx,
    setSlashIdx,
    toggleManualSlash: () => { setDismissedDraft(null); setManualSlash((v) => !v); },
    closeSlashMenu: () => setManualSlash(false),
    clearDismissed: () => setDismissedDraft(null),
    selectSkill,
    handleSlashKeyDown,
  };
}
