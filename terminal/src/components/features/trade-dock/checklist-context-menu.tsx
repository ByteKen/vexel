import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Check, Pencil, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { motion } from 'motion/react';
import { cn } from '@/lib/utils';
import type { ChecklistItem } from '@/stores/trade-checklist-state';

export interface ChecklistMenuState {
  x: number;
  y: number;
  item: ChecklistItem | null;
}

interface ChecklistContextMenuProps {
  menu: ChecklistMenuState;
  hasChecked: boolean;
  onToggle: (id: string) => void;
  onEdit: (item: ChecklistItem) => void;
  onRemove: (id: string) => void;
  onAdd: () => void;
  onResetChecks: () => void;
  onRestoreDefaults: () => void;
  onClose: () => void;
}

const MENU_W = 196;
const PAD = 8;

export function ChecklistContextMenu({
  menu,
  hasChecked,
  onToggle,
  onEdit,
  onRemove,
  onAdd,
  onResetChecks,
  onRestoreDefaults,
  onClose,
}: ChecklistContextMenuProps) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    const onScroll = () => onClose();
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('keydown', onKey);
    window.addEventListener('wheel', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('wheel', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, [onClose]);

  const estH = menu.item ? (hasChecked ? 210 : 182) : (hasChecked ? 112 : 84);
  const left = Math.max(PAD, Math.min(menu.x, window.innerWidth - MENU_W - PAD));
  const top = Math.max(PAD, Math.min(menu.y, window.innerHeight - estH - PAD));
  const run = (fn: () => void) => { fn(); onClose(); };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <motion.div
      ref={ref}
      role="menu"
      aria-label="Checklist actions"
      initial={{ opacity: 0, scale: 0.97, y: -3 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.97 }}
      transition={{ duration: 0.1 }}
      style={{ left, top, width: MENU_W }}
      onPointerDown={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
      className="fixed z-[80] overflow-hidden rounded-[6px] border border-[#2f2f2f] bg-[#101010]/96 py-1 shadow-[0_18px_48px_rgba(0,0,0,0.92)] backdrop-blur-md select-none"
    >
      {menu.item && (
        <>
          <Row
            icon={<Check className="h-3.5 w-3.5" />}
            label={menu.item.checked ? 'Uncheck rule' : 'Mark checked'}
            onClick={() => run(() => onToggle(menu.item!.id))}
          />
          <Row
            icon={<Pencil className="h-3.5 w-3.5" />}
            label="Edit rule"
            onClick={() => run(() => onEdit(menu.item!))}
          />
          <Row
            icon={<Trash2 className="h-3.5 w-3.5" />}
            label="Remove rule"
            danger
            onClick={() => run(() => onRemove(menu.item!.id))}
          />
          <div className="my-1 h-px bg-[#242424]" />
        </>
      )}
      <Row icon={<Plus className="h-3.5 w-3.5" />} label="Add rule" onClick={() => run(onAdd)} />
      {hasChecked && (
        <Row icon={<RotateCcw className="h-3.5 w-3.5" />} label="Uncheck all" onClick={() => run(onResetChecks)} />
      )}
      <Row
        icon={<RotateCcw className="h-3.5 w-3.5" />}
        label="Restore defaults"
        onClick={() => run(onRestoreDefaults)}
      />
    </motion.div>,
    document.body,
  );
}

function Row({
  icon,
  label,
  danger,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  danger?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      className={cn(
        'flex w-full items-center gap-2 px-2.5 py-1.5 text-left text-[11px] transition-colors cursor-pointer',
        danger ? 'text-bear-bright hover:bg-bear/14' : 'text-[#dcdcdc] hover:bg-white/10 hover:text-white',
      )}
    >
      <span className={cn('shrink-0', danger ? 'text-bear-bright' : 'text-[#888888]')}>{icon}</span>
      <span className="truncate">{label}</span>
    </button>
  );
}
