import { Check, Pencil, Plus, Sparkles } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { MAX_ATTACHED_SKILLS } from '@/lib/chat/chat-skills.types';
import { cn } from '@/lib/utils';
import type { AgentSkill } from '@/lib/chat/chat-skills.types';

interface ChatSlashMenuProps {
  open: boolean;
  placement: 'up' | 'down';
  skills: readonly AgentSkill[];
  attachedIds: readonly string[];
  activeIndex: number;
  query: string;
  onHighlight: (idx: number) => void;
  onSelect: (skill: AgentSkill) => void;
  onEditSkill: (skill: AgentSkill) => void;
  onManageSkills: () => void;
}

export function ChatSlashMenu({
  open,
  placement,
  skills,
  attachedIds,
  activeIndex,
  query,
  onHighlight,
  onSelect,
  onEditSkill,
  onManageSkills,
}: ChatSlashMenuProps) {
  const reducedMotion = useReducedMotion();
  const atLimit = attachedIds.length >= MAX_ATTACHED_SKILLS;

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          role="listbox"
          aria-label="Agent Skills"
          initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: placement === 'up' ? 6 : -6, scale: 0.985 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: placement === 'up' ? 4 : -4, scale: 0.985 }}
          transition={{ duration: 0.13, ease: [0.16, 1, 0.3, 1] }}
          className={cn(
            'absolute inset-x-0 z-40 overflow-hidden rounded-[12px] border border-white/[0.13] bg-[#0e0e13] shadow-[0_14px_38px_rgba(0,0,0,0.74)]',
            placement === 'up' ? 'bottom-full mb-2' : 'top-full mt-2',
          )}
        >
          <div className="flex items-center justify-between border-b border-white/[0.07] px-3 py-1.5">
            <span className="inline-flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.05em] text-[#8a8c9a]">
              <Sparkles className="h-3 w-3 text-sky-300" />
              <span>Agent Skills</span>
              {query && <span className="font-num lowercase text-[#c8cad6]">/{query}</span>}
            </span>
            <span className="font-num text-[10px] text-[#747684]">
              {attachedIds.length}/{MAX_ATTACHED_SKILLS} attached
            </span>
          </div>

          <div className="max-h-[210px] overflow-y-auto p-1.5">
            {skills.length === 0 ? (
              <div className="px-2.5 py-3 text-center text-[11.5px] text-[#848694]">
                No matching skills for <span className="font-num text-[#d4d6e0]">/{query}</span>
              </div>
            ) : (
              skills.map((skill, idx) => {
                const isAttached = attachedIds.includes(skill.id);
                const isSelected = idx === activeIndex;
                return (
                  <div
                    key={skill.id}
                    role="option"
                    aria-selected={isSelected}
                    onMouseEnter={() => onHighlight(idx)}
                    className={cn(
                      'group/sk flex items-start gap-2 rounded-[8px] px-2.5 py-2 transition-colors',
                      isSelected ? 'bg-white/[0.08]' : 'hover:bg-white/[0.045]',
                    )}
                  >
                    <button
                      type="button"
                      onMouseDown={(e) => { e.preventDefault(); onSelect(skill); }}
                      className="flex min-w-0 flex-1 flex-col items-start gap-0.5 text-left focus-visible:outline-none cursor-pointer"
                    >
                      <span className="flex w-full items-center gap-1.5">
                        <span className="rounded-[4px] border border-sky-400/25 bg-sky-400/10 px-1.5 py-0.2 font-num text-[10px] font-medium text-sky-200">
                          /{skill.slug}
                        </span>
                        <span className="truncate text-[12px] font-medium text-[#f0f0f6]">
                          {skill.name}
                        </span>
                        {isAttached && (
                          <Check className="ml-auto h-3.5 w-3.5 shrink-0 text-bull-bright" />
                        )}
                      </span>
                      {skill.description && (
                        <span className="line-clamp-1 text-[11px] text-[#8b8d9b]">
                          {skill.description}
                        </span>
                      )}
                    </button>

                    <button
                      type="button"
                      title={`Edit ${skill.name}`}
                      aria-label={`Edit ${skill.name}`}
                      onMouseDown={(e) => { e.preventDefault(); e.stopPropagation(); onEditSkill(skill); }}
                      className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-[5px] text-[#7a7c8a] opacity-0 transition-opacity hover:bg-white/[0.08] hover:text-white group-hover/sk:opacity-100 focus-visible:opacity-100 cursor-pointer"
                    >
                      <Pencil className="h-3 w-3" />
                    </button>
                  </div>
                );
              })
            )}
          </div>

          <div className="flex items-center justify-between border-t border-white/[0.07] bg-[#0b0b0f] px-2.5 py-1.5">
            <span className="text-[10px] text-[#747684]">
              {atLimit ? 'Max 3 skills attached' : '↑↓ navigate · Enter attach · Esc close'}
            </span>
            <button
              type="button"
              onMouseDown={(e) => { e.preventDefault(); onManageSkills(); }}
              className="inline-flex items-center gap-1 rounded-[5px] px-2 py-0.5 text-[11px] font-medium text-sky-300 hover:bg-sky-400/10 hover:text-sky-200 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/45 cursor-pointer"
            >
              <Plus className="h-3 w-3" />
              <span>New / Manage</span>
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
