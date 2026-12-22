import { useState } from 'react';
import { ChevronRight, Eye, EyeOff, Folder, FolderOpen, Lock, Settings, Trash2, Unlock } from 'lucide-react';
import { TvToolIcon } from '@/components/features/drawing-rail/tv-tool-icons';
import { cn } from '@/lib/utils';
import { resolveDrawingTreeLabel } from './object-tree-utils';
import type { DrawingItem } from '@/lib/drawings/drawing.types';
import type { ObjectTreeFolder } from './object-tree-utils';

interface DrawingTreeRowProps {
  item: DrawingItem;
  indented?: boolean;
  selected: boolean;
  multiSelected: boolean;
  offTimeframe: boolean;
  isDropTarget: boolean;
  onSelect: (e: React.MouseEvent) => void;
  onToggleHidden: () => void;
  onToggleLocked: () => void;
  onDelete: () => void;
  onDragStart: (e: React.DragEvent) => void;
  onDragOver: (e: React.DragEvent) => void;
  onDrop: () => void;
  onDragEnd: () => void;
}

export function DrawingTreeRow({
  item, indented = false, selected, multiSelected, offTimeframe, isDropTarget,
  onSelect, onToggleHidden, onToggleLocked, onDelete, onDragStart, onDragOver, onDrop, onDragEnd,
}: DrawingTreeRowProps) {
  const label = resolveDrawingTreeLabel(item);
  const dimmed = Boolean(item.hidden) || offTimeframe;

  return (
    <div
      draggable
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDrop={onDrop}
      onDragEnd={onDragEnd}
      onClick={onSelect}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(e as unknown as React.MouseEvent); } }}
      className={cn(
        'group relative flex h-[32px] items-center gap-2 rounded-[6px] px-2 text-[12px] transition-colors select-none cursor-pointer',
        indented && 'pl-7',
        selected || multiSelected
          ? 'bg-white/[0.1] text-white'
          : 'text-[#d4d6de] hover:bg-white/[0.045] hover:text-white',
        isDropTarget && 'ring-1 ring-inset ring-sky-400/70 bg-sky-400/10',
      )}
    >
      <span className={cn('flex h-[18px] w-[18px] shrink-0 items-center justify-center', dimmed ? 'opacity-40' : 'text-[#b4b8c6]')}>
        {item.kind === 'emoji' ? (
          <span className="text-[15px] leading-none">{item.label || '😀'}</span>
        ) : (
          <TvToolIcon id={item.kind} className="h-[16px] w-[16px]" />
        )}
      </span>

      <span className={cn('min-w-0 flex-1 truncate', dimmed && 'text-[#6c707e]')}>
        {label}
      </span>

      {offTimeframe && !item.hidden && (
        <span
          title="Hidden on current timeframe"
          className="shrink-0 rounded-[3px] border border-white/[0.08] bg-white/[0.03] px-1 py-0.25 font-num text-[9px] text-[#7a7e8c]"
        >
          TF
        </span>
      )}

      <div className="flex shrink-0 items-center gap-0.5">
        <RowIconButton label={item.locked ? 'Unlock' : 'Lock'} persistent={item.locked} active={item.locked} onClick={onToggleLocked}>
          {item.locked ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
        </RowIconButton>
        <RowIconButton label={item.hidden ? 'Show' : 'Hide'} persistent={Boolean(item.hidden)} active={Boolean(item.hidden)} onClick={onToggleHidden}>
          {item.hidden ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
        </RowIconButton>
        <RowIconButton label="Remove" danger onClick={onDelete}>
          <Trash2 className="h-3 w-3" />
        </RowIconButton>
      </div>
    </div>
  );
}

interface FolderTreeRowProps {
  folder: ObjectTreeFolder;
  count: number;
  isDropTarget: boolean;
  onToggleCollapse: () => void;
  onRename: (name: string) => void;
  onToggleLocked: () => void;
  onToggleHidden: () => void;
  onDelete: () => void;
  onDragOver: (e: React.DragEvent) => void;
  onDrop: () => void;
}

export function FolderTreeRow({
  folder, count, isDropTarget,
  onToggleCollapse, onRename, onToggleLocked, onToggleHidden, onDelete, onDragOver, onDrop,
}: FolderTreeRowProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(folder.name);

  const commit = () => {
    setEditing(false);
    if (draft.trim() && draft.trim() !== folder.name) onRename(draft.trim());
    else setDraft(folder.name);
  };

  return (
    <div
      onDragOver={onDragOver}
      onDrop={onDrop}
      onClick={() => { if (!editing) onToggleCollapse(); }}
      onDoubleClick={(e) => { e.stopPropagation(); setDraft(folder.name); setEditing(true); }}
      className={cn(
        'group flex h-[32px] items-center gap-1.5 rounded-[6px] px-1.5 text-[12px] text-[#dce0ea] transition-colors select-none cursor-pointer hover:bg-white/[0.045]',
        isDropTarget && 'ring-1 ring-inset ring-sky-400/75 bg-sky-400/12',
      )}
    >
      <ChevronRight className={cn('h-3.5 w-3.5 shrink-0 text-[#7c808e] transition-transform duration-150', !folder.collapsed && 'rotate-90')} />
      {folder.collapsed
        ? <Folder className="h-3.5 w-3.5 shrink-0 text-[#9ca0ae]" />
        : <FolderOpen className="h-3.5 w-3.5 shrink-0 text-[#b6bac8]" />}

      {editing ? (
        <input
          autoFocus
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onClick={(e) => e.stopPropagation()}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commit();
            if (e.key === 'Escape') { setDraft(folder.name); setEditing(false); }
          }}
          className="h-[22px] min-w-0 flex-1 rounded-[4px] border border-white/25 bg-[#121218] px-1.5 text-[12px] text-white outline-none"
        />
      ) : (
        <span className={cn('min-w-0 flex-1 truncate font-medium', folder.hidden && 'text-[#6c707e]')}>
          {folder.name}
        </span>
      )}

      <span className="shrink-0 font-num text-[10px] text-[#7a7e8c] group-hover:hidden">{count}</span>

      <div className="flex shrink-0 items-center gap-0.5">
        <RowIconButton label={folder.locked ? 'Unlock group' : 'Lock group'} persistent={folder.locked} active={folder.locked} onClick={onToggleLocked}>
          {folder.locked ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
        </RowIconButton>
        <RowIconButton label={folder.hidden ? 'Show group' : 'Hide group'} persistent={folder.hidden} active={folder.hidden} onClick={onToggleHidden}>
          {folder.hidden ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
        </RowIconButton>
        <RowIconButton label="Ungroup & delete folder" danger onClick={onDelete}>
          <Trash2 className="h-3 w-3" />
        </RowIconButton>
      </div>
    </div>
  );
}

interface IndicatorTreeRowProps {
  icon: React.ReactNode;
  label: string;
  subtitle?: string;
  accentColor?: string;
  hidden: boolean;
  onToggleHidden: () => void;
  onOpenSettings: () => void;
  onRemove: () => void;
}

export function IndicatorTreeRow({
  icon, label, subtitle, accentColor, hidden, onToggleHidden, onOpenSettings, onRemove,
}: IndicatorTreeRowProps) {
  return (
    <div className="group flex h-[32px] items-center gap-2 rounded-[6px] px-2 text-[12px] text-[#d4d6de] transition-colors select-none hover:bg-white/[0.045] hover:text-white">
      <span className={cn('flex h-[18px] w-[18px] shrink-0 items-center justify-center', hidden ? 'opacity-40' : 'text-[#9ea2b0]')}>
        {icon}
      </span>
      <span className="flex min-w-0 flex-1 items-center gap-1.5">
        {accentColor && <span aria-hidden="true" style={{ backgroundColor: accentColor }} className={cn('h-1.5 w-1.5 shrink-0 rounded-full', hidden && 'opacity-35')} />}
        <span className={cn('truncate', hidden && 'text-[#6c707e]')}>{label}</span>
        {subtitle && <span className="shrink-0 font-num text-[10.5px] text-[#7c808e]">{subtitle}</span>}
      </span>
      <div className="flex shrink-0 items-center gap-0.5">
        <RowIconButton label="Settings" onClick={onOpenSettings}><Settings className="h-3 w-3" /></RowIconButton>
        <RowIconButton label={hidden ? 'Show' : 'Hide'} persistent={hidden} active={hidden} onClick={onToggleHidden}>
          {hidden ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
        </RowIconButton>
        <RowIconButton label="Remove" danger onClick={onRemove}><Trash2 className="h-3 w-3" /></RowIconButton>
      </div>
    </div>
  );
}

function RowIconButton({
  label, persistent = false, active = false, danger = false, onClick, children,
}: {
  label: string;
  persistent?: boolean;
  active?: boolean;
  danger?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={(e) => { e.stopPropagation(); onClick(); }}
      className={cn(
        'flex h-[22px] w-[22px] items-center justify-center rounded-[4px] transition-opacity focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/45 cursor-pointer',
        persistent ? 'opacity-100' : 'opacity-0 group-hover:opacity-100',
        active
          ? 'text-white hover:bg-white/[0.1]'
          : danger
            ? 'text-[#8e92a0] hover:bg-bear/15 hover:text-bear-bright'
            : 'text-[#8e92a0] hover:bg-white/[0.08] hover:text-white',
      )}
    >
      {children}
    </button>
  );
}
