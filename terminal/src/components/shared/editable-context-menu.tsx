import { useEffect, useRef } from 'react';
import { ClipboardPaste, Copy, Eraser, Scissors, TextSelect } from 'lucide-react';
import { motion } from 'motion/react';
import { cn } from '@/lib/utils';

export type EditableElement = HTMLInputElement | HTMLTextAreaElement;

export interface EditableContextMenuState {
  x: number;
  y: number;
  target: EditableElement;
}

interface EditableContextMenuProps {
  menu: EditableContextMenuState;
  onClose: () => void;
}

const MENU_SPRING = { type: 'spring' as const, stiffness: 520, damping: 34, mass: 0.65 };

/** Updates a controlled React `<input>` or `<textarea>` value and emits an `input` event. */
function applyControlledEdit(el: EditableElement, nextValue: string, caretPos: number): void {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
  if (setter) setter.call(el, nextValue);
  else el.value = nextValue;
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.focus();
  try {
    el.setSelectionRange(caretPos, caretPos);
  } catch {
    // Non-selectable input types (e.g. number) ignore setSelectionRange
  }
}

export function EditableContextMenu({ menu, onClose }: EditableContextMenuProps) {
  const ref = useRef<HTMLDivElement>(null);
  const el = menu.target;

  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      if (ref.current?.contains(e.target as Node)) return;
      onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  const start = el.selectionStart ?? el.value.length;
  const end = el.selectionEnd ?? start;
  const selectedText = start !== end ? el.value.slice(start, end) : '';
  const hasSelection = selectedText.length > 0;
  const hasValue = el.value.length > 0;
  const canEdit = !el.readOnly && !el.disabled;

  const handleCut = () => {
    if (!hasSelection || !canEdit) return;
    void navigator.clipboard.writeText(selectedText).catch(() => {});
    const next = el.value.slice(0, start) + el.value.slice(end);
    applyControlledEdit(el, next, start);
    onClose();
  };

  const handleCopy = () => {
    if (!hasSelection) return;
    void navigator.clipboard.writeText(selectedText).catch(() => {});
    el.focus();
    onClose();
  };

  const handlePaste = async () => {
    if (!canEdit) return;
    onClose();
    try {
      const text = await navigator.clipboard.readText();
      if (!text) { el.focus(); return; }
      const curStart = el.selectionStart ?? start;
      const curEnd = el.selectionEnd ?? end;
      const next = el.value.slice(0, curStart) + text + el.value.slice(curEnd);
      applyControlledEdit(el, next, curStart + text.length);
    } catch {
      el.focus();
    }
  };

  const handleSelectAll = () => {
    el.focus();
    el.select();
    onClose();
  };

  const handleClear = () => {
    if (!canEdit || !hasValue) return;
    applyControlledEdit(el, '', 0);
    onClose();
  };

  const vw = typeof window !== 'undefined' ? window.innerWidth : 1200;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  const left = Math.max(8, Math.min(menu.x, vw - 194));
  const top = Math.max(8, Math.min(menu.y, vh - 196));

  return (
    <motion.div
      ref={ref}
      role="menu"
      initial={{ opacity: 0, scale: 0.94, y: -4 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.95, y: -3 }}
      transition={MENU_SPRING}
      onContextMenu={(e) => e.preventDefault()}
      style={{ left, top }}
      className="fixed z-[90] min-w-[182px] overflow-hidden rounded-[8px] border border-line bg-elevated/96 p-1 text-[12px] text-ink shadow-[0_18px_44px_rgba(0,0,0,0.75)] backdrop-blur-xl select-none"
    >
      <MenuRow
        icon={<Scissors className="h-3.5 w-3.5" />}
        label="Cut"
        shortcut="Ctrl+X"
        disabled={!hasSelection || !canEdit}
        onClick={handleCut}
      />
      <MenuRow
        icon={<Copy className="h-3.5 w-3.5" />}
        label="Copy"
        shortcut="Ctrl+C"
        disabled={!hasSelection}
        onClick={handleCopy}
      />
      <MenuRow
        icon={<ClipboardPaste className="h-3.5 w-3.5" />}
        label="Paste"
        shortcut="Ctrl+V"
        disabled={!canEdit}
        onClick={() => void handlePaste()}
      />
      <div className="my-1 h-px bg-line-muted" />
      <MenuRow
        icon={<TextSelect className="h-3.5 w-3.5" />}
        label="Select all"
        shortcut="Ctrl+A"
        disabled={!hasValue}
        onClick={handleSelectAll}
      />
      {canEdit && hasValue && (
        <MenuRow
          icon={<Eraser className="h-3.5 w-3.5" />}
          label="Clear"
          onClick={handleClear}
        />
      )}
    </motion.div>
  );
}

function MenuRow({
  icon, label, shortcut, disabled, onClick,
}: {
  icon: React.ReactNode; label: string; shortcut?: string; disabled?: boolean; onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      disabled={disabled}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={cn(
        'flex w-full items-center gap-2.5 rounded-[5px] px-2.5 py-1.5 text-left transition-colors',
        disabled
          ? 'cursor-default text-ink-muted opacity-40'
          : 'text-ink hover:bg-hover cursor-pointer',
      )}
    >
      <span className="text-ink-secondary">{icon}</span>
      <span className="flex-1">{label}</span>
      {shortcut && <span className="font-num text-[10px] text-ink-muted">{shortcut}</span>}
    </button>
  );
}
