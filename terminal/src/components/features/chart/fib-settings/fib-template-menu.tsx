import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Trash2 } from 'lucide-react';
import { BUILTIN_FIB_TEMPLATES, cloneFibConfig, defaultFibConfigForKind } from '@/lib/drawings/fib-presets';
import { useFibTemplatesStore } from '@/stores/fib-templates-state';
import type { DrawingKind } from '@/lib/drawings/drawing.types';
import type { FibConfig } from '@/lib/drawings/fib.types';

interface FibTemplateMenuProps {
  kind: DrawingKind;
  config: FibConfig;
  onApply: (next: FibConfig) => void;
}

export function FibTemplateMenu({ kind, config, onApply }: FibTemplateMenuProps) {
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [name, setName] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  const templates = useFibTemplatesStore((s) => s.templates);
  const saveTemplate = useFibTemplatesStore((s) => s.saveTemplate);
  const deleteTemplate = useFibTemplatesStore((s) => s.deleteTemplate);
  const setKindDefault = useFibTemplatesStore((s) => s.setKindDefault);
  const clearKindDefault = useFibTemplatesStore((s) => s.clearKindDefault);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current?.contains(e.target as Node)) return;
      setOpen(false);
      setSaving(false);
    };
    window.addEventListener('mousedown', onDown, true);
    return () => window.removeEventListener('mousedown', onDown, true);
  }, [open]);

  const flash = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 1600);
  };

  const handleSave = () => {
    if (!name.trim()) return;
    saveTemplate(name.trim(), config);
    setName('');
    setSaving(false);
    setOpen(false);
    flash('Saved');
  };

  return (
    <div ref={wrapRef} className="relative flex items-center gap-2">
      <button
        type="button"
        onClick={() => { setOpen((v) => !v); setSaving(false); }}
        className="inline-flex h-[32px] items-center gap-1.5 rounded-[5px] border border-[#343434] bg-[#141414] px-3 text-[12px] text-[#d6d6d6] transition-colors hover:border-[#555555] hover:text-white cursor-pointer"
      >
        <span>Template</span>
        <ChevronDown className="h-3.5 w-3.5 text-ink-muted" />
      </button>
      {notice && <span className="text-[10.5px] text-bull">{notice}</span>}

      {open && (
        <div className="absolute bottom-[38px] left-0 z-30 w-[238px] rounded-[7px] border border-[#343434] bg-[#141414] py-1.5 shadow-[0_16px_42px_rgba(0,0,0,0.92)]">
          {saving ? (
            <div className="flex items-center gap-1.5 px-2.5 py-1.5">
              <input
                type="text"
                autoFocus
                value={name}
                placeholder="Template name…"
                onChange={(e) => setName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleSave();
                  if (e.key === 'Escape') { e.stopPropagation(); setSaving(false); }
                }}
                className="h-[26px] min-w-0 flex-1 rounded-[4px] border border-[#3a3a3a] bg-[#0b0b0b] px-2 text-[11.5px] text-ink outline-none focus:border-[#2962ff]"
              />
              <button
                type="button"
                onClick={handleSave}
                className="h-[26px] rounded-[4px] bg-white px-2.5 text-[11px] font-semibold text-black hover:bg-neutral-200 cursor-pointer"
              >
                Save
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setSaving(true)}
              className="flex w-full items-center px-3 py-1.5 text-left text-[11.5px] text-ink hover:bg-[#222222] cursor-pointer"
            >
              Save as…
            </button>
          )}
          <button
            type="button"
            onClick={() => { setKindDefault(kind, config); setOpen(false); flash('Default updated'); }}
            className="flex w-full items-center px-3 py-1.5 text-left text-[11.5px] text-ink hover:bg-[#222222] cursor-pointer"
          >
            Save as default for tool
          </button>
          <button
            type="button"
            onClick={() => { clearKindDefault(kind); onApply(defaultFibConfigForKind(kind)); setOpen(false); }}
            className="flex w-full items-center px-3 py-1.5 text-left text-[11.5px] text-ink-secondary hover:bg-[#222222] hover:text-white cursor-pointer"
          >
            Apply factory defaults
          </button>

          <div className="my-1 border-t border-[#262626]" />
          <div className="px-3 py-0.5 text-[9.5px] font-semibold uppercase tracking-[0.08em] text-ink-muted">
            Presets
          </div>
          {BUILTIN_FIB_TEMPLATES.map((tpl) => (
            <button
              key={tpl.id}
              type="button"
              onClick={() => { onApply(cloneFibConfig(tpl.config)); setOpen(false); }}
              className="flex w-full items-center truncate px-3 py-1.5 text-left text-[11.5px] text-[#d0d0d0] hover:bg-[#222222] hover:text-white cursor-pointer"
            >
              <span className="truncate">{tpl.name}</span>
            </button>
          ))}

          {templates.length > 0 && (
            <>
              <div className="my-1 border-t border-[#262626]" />
              <div className="px-3 py-0.5 text-[9.5px] font-semibold uppercase tracking-[0.08em] text-ink-muted">
                Saved
              </div>
              {templates.map((tpl) => (
                <div key={tpl.id} className="group flex items-center justify-between px-3 py-1 hover:bg-[#222222]">
                  <button
                    type="button"
                    onClick={() => { onApply(cloneFibConfig(tpl.config)); setOpen(false); }}
                    className="min-w-0 flex-1 truncate py-0.5 text-left text-[11.5px] text-white cursor-pointer"
                  >
                    {tpl.name}
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete template ${tpl.name}`}
                    onClick={() => deleteTemplate(tpl.id)}
                    className="ml-2 text-ink-muted opacity-0 transition-opacity hover:text-bear-bright group-hover:opacity-100 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </>
          )}
        </div>
      )}
    </div>
  );
}
