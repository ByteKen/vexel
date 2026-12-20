import { useEffect, useRef, useState } from 'react';
import { FileUp, Plus, RotateCcw, Sparkles, Trash2, X } from 'lucide-react';
import { normalizeSkillSlug } from '@/lib/chat/chat-skills-storage';
import { cn } from '@/lib/utils';
import { useChatSkillsStore } from '@/stores/chat-skills-state';
import type { AgentSkill } from '@/lib/chat/chat-skills.types';

interface ChatSkillModalProps {
  open: boolean;
  initialSkill?: AgentSkill | null;
  onClose: () => void;
}

export function ChatSkillModal({ open, initialSkill, onClose }: ChatSkillModalProps) {
  const skills = useChatSkillsStore((s) => s.skills);
  const upsertSkill = useChatSkillsStore((s) => s.upsertSkill);
  const attachSkill = useChatSkillsStore((s) => s.attachSkill);
  const deleteSkill = useChatSkillsStore((s) => s.deleteSkill);
  const importMarkdownSkill = useChatSkillsStore((s) => s.importMarkdownSkill);
  const restoreStarterSkills = useChatSkillsStore((s) => s.restoreStarterSkills);

  const fileRef = useRef<HTMLInputElement>(null);
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [description, setDescription] = useState('');
  const [instructions, setInstructions] = useState('');
  const [statusNote, setStatusNote] = useState<string | null>(null);

  const loadIntoForm = (sk?: AgentSkill | null) => {
    setEditingId(sk?.id);
    setName(sk?.name ?? '');
    setSlug(sk?.slug ?? '');
    setSlugTouched(Boolean(sk));
    setDescription(sk?.description ?? '');
    setInstructions(sk?.instructions ?? '');
    setStatusNote(null);
  };

  useEffect(() => {
    if (open) loadIntoForm(initialSkill ?? null);
  }, [open, initialSkill]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const canSave = name.trim().length > 0 && instructions.trim().length > 0;
  const handleSave = (andAttach: boolean) => {
    const saved = upsertSkill({ id: editingId, name, slug: slug || name, description, instructions });
    if (!saved) return;
    if (andAttach) attachSkill(saved.id);
    loadIntoForm(saved);
    setStatusNote(andAttach ? `Saved & attached /${saved.slug}` : `Saved /${saved.slug}`);
    if (andAttach) onClose();
  };

  const handleImportFile = async (file: File | null) => {
    if (!file) return;
    try {
      const text = await file.text();
      const created = importMarkdownSkill(file.name, text);
      if (created) {
        loadIntoForm(created);
        setStatusNote(`Imported /${created.slug}`);
      } else {
        setStatusNote('Markdown file was empty.');
      }
    } catch {
      setStatusNote('Could not read markdown file.');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Manage Agent Skills"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
    >
      <input
        ref={fileRef}
        type="file"
        accept=".md,.markdown,.txt"
        className="hidden"
        onChange={(e) => { const f = e.target.files?.[0] ?? null; e.target.value = ''; void handleImportFile(f); }}
      />

      <div className="flex max-h-[84vh] w-full max-w-[680px] flex-col overflow-hidden rounded-[14px] border border-white/[0.12] bg-[#0c0c10] shadow-[0_24px_64px_rgba(0,0,0,0.85)]">
        <div className="flex items-center justify-between border-b border-white/[0.08] px-4 py-3">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-sky-300" />
            <div>
              <h3 className="m-0 text-[13.5px] font-semibold text-white">Agent Skills</h3>
              <p className="m-0 text-[11px] text-[#8a8c9a]">
                Opt-in workflows attached via <span className="font-num text-[#d4d6e0]">/</span> — never forced unless attached.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="inline-flex h-7 items-center gap-1.5 rounded-[7px] border border-white/[0.11] bg-white/[0.03] px-2.5 text-[11px] font-medium text-[#d4d6e0] hover:border-white/25 hover:text-white focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/45 cursor-pointer"
            >
              <FileUp className="h-3.5 w-3.5" />
              <span>Import .md</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Agent Skills"
              className="flex h-7 w-7 items-center justify-center rounded-[7px] text-[#8a8c9a] hover:bg-white/[0.06] hover:text-white focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/45 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="grid min-h-0 flex-1 grid-cols-1 sm:grid-cols-[210px_1fr]">
          <div className="flex flex-col border-b border-white/[0.07] bg-[#09090d] p-2.5 sm:border-b-0 sm:border-r">
            <button
              type="button"
              onClick={() => loadIntoForm(null)}
              className="mb-2 inline-flex h-7 items-center justify-center gap-1.5 rounded-[7px] border border-white/[0.11] bg-white/[0.04] px-2 text-[11.5px] font-medium text-white hover:bg-white/[0.08] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/45 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>New Skill</span>
            </button>

            <div className="flex-1 space-y-1 overflow-y-auto">
              {skills.map((sk) => (
                <div
                  key={sk.id}
                  className={cn(
                    'group/item flex items-center gap-1 rounded-[7px] px-2 py-1.5 transition-colors',
                    editingId === sk.id ? 'bg-white/[0.09]' : 'hover:bg-white/[0.045]',
                  )}
                >
                  <button
                    type="button"
                    onClick={() => loadIntoForm(sk)}
                    className="min-w-0 flex-1 text-left focus-visible:outline-none cursor-pointer"
                  >
                    <div className="truncate text-[11.5px] font-medium text-[#e8e8f0]">{sk.name}</div>
                    <div className="truncate font-num text-[10px] text-sky-300/85">/{sk.slug}</div>
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete ${sk.name}`}
                    onClick={() => { deleteSkill(sk.id); if (editingId === sk.id) loadIntoForm(null); }}
                    className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[5px] text-[#6d6f7d] opacity-0 hover:bg-bear/15 hover:text-bear-bright group-hover/item:opacity-100 focus-visible:opacity-100 cursor-pointer"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={restoreStarterSkills}
              className="mt-2 inline-flex items-center justify-center gap-1 rounded-[6px] py-1 text-[10.5px] text-[#7c7e8c] hover:bg-white/[0.04] hover:text-[#c8cad6] cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Restore starter templates</span>
            </button>
          </div>

          <div className="flex flex-col gap-2.5 overflow-y-auto p-4">
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <label className="flex flex-col gap-1">
                <span className="text-[11px] font-medium text-[#b4b6c4]">Skill Name</span>
                <input
                  type="text" value={name} maxLength={48} placeholder="e.g. ICT Liquidity Sweep"
                  onChange={(e) => {
                    setName(e.target.value);
                    if (!slugTouched) setSlug(normalizeSkillSlug(e.target.value));
                  }}
                  className="h-8 rounded-[7px] border border-white/[0.11] bg-[#08080c] px-2.5 text-[12px] text-white placeholder:text-[#666876] outline-none focus:border-white/30"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[11px] font-medium text-[#b4b6c4]">Slash Command</span>
                <div className="flex h-8 items-center rounded-[7px] border border-white/[0.11] bg-[#08080c] px-2.5 focus-within:border-white/30">
                  <span className="font-num text-[12px] text-[#747684]">/</span>
                  <input
                    type="text" value={slug} maxLength={32} placeholder="ict-sweep"
                    onChange={(e) => { setSlugTouched(true); setSlug(e.target.value.replace(/^\/+/, '')); }}
                    className="min-w-0 flex-1 bg-transparent pl-0.5 font-num text-[12px] text-sky-200 placeholder:text-[#666876] outline-none"
                  />
                </div>
              </label>
            </div>

            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-medium text-[#b4b6c4]">Short Description</span>
              <input
                type="text" value={description} maxLength={140}
                placeholder="One-line summary shown in the / command menu"
                onChange={(e) => setDescription(e.target.value)}
                className="h-8 rounded-[7px] border border-white/[0.11] bg-[#08080c] px-2.5 text-[12px] text-white placeholder:text-[#666876] outline-none focus:border-white/30"
              />
            </label>

            <label className="flex flex-1 flex-col gap-1">
              <span className="text-[11px] font-medium text-[#b4b6c4]">Instructions (Markdown)</span>
              <textarea
                rows={7} value={instructions} maxLength={4000}
                placeholder="Write the methodology, checklist, or output format this skill should follow when attached…"
                onChange={(e) => setInstructions(e.target.value)}
                className="min-h-[140px] flex-1 resize-y rounded-[8px] border border-white/[0.11] bg-[#08080c] p-2.5 font-num text-[11.5px] leading-[1.5] text-[#e6e6ee] placeholder:text-[#666876] outline-none focus:border-white/30"
              />
            </label>

            <div className="flex items-center justify-between gap-2 pt-1">
              <span className="text-[11px] text-bull-bright">{statusNote ?? ''}</span>
              <div className="flex items-center gap-2">
                <button
                  type="button" disabled={!canSave} onClick={() => handleSave(false)}
                  className="h-8 rounded-[7px] border border-white/[0.13] px-3 text-[11.5px] font-medium text-[#d8d8e2] hover:border-white/30 hover:text-white disabled:opacity-40 cursor-pointer"
                >
                  Save
                </button>
                <button
                  type="button" disabled={!canSave} onClick={() => handleSave(true)}
                  className="h-8 rounded-[7px] bg-white px-3 text-[11.5px] font-semibold text-black hover:bg-neutral-200 disabled:opacity-40 cursor-pointer"
                >
                  Save & Attach
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
