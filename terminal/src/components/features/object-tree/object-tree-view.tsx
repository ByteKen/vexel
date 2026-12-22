import { useMemo, useState } from 'react';
import { ChevronsUpDown, CopyPlus, Eye, EyeOff, FolderPlus, Trash2 } from 'lucide-react';
import { getSymbolSpec } from '@/constants/symbols';
import { isDrawingVisibleOnTimeframe } from '@/lib/drawings/fib-presets';
import { timeframeSeconds } from '@/lib/market/market-series-utils';
import { cn } from '@/lib/utils';
import { useDrawingStore } from '@/stores/drawing-state';
import { useWorkspaceStore } from '@/stores/workspace-state';
import { ObjectTreeIndicatorsSection } from './object-tree-indicators-section';
import { DrawingTreeRow, FolderTreeRow } from './object-tree-row';
import { useObjectTreeStore } from './object-tree-state';
import { groupSymbolDrawingsForTree } from './object-tree-utils';
import type { DrawingItem } from '@/lib/drawings/drawing.types';
import type { ObjectTreeFolder } from './object-tree-utils';

type DropTarget = { kind: 'drawing'; id: string } | { kind: 'folder'; id: string } | { kind: 'root' } | null;

export function ObjectTreeView() {
  const symbol = useWorkspaceStore((s) => s.symbol);
  const timeframe = useWorkspaceStore((s) => s.timeframe);
  const drawingsVisible = useWorkspaceStore((s) => s.drawingsVisible);
  const toggleDrawingsVisible = useWorkspaceStore((s) => s.toggleDrawingsVisible);

  const allDrawings = useDrawingStore((s) => s.drawings);
  const selectedId = useDrawingStore((s) => s.selectedId);
  const selectDrawing = useDrawingStore((s) => s.selectDrawing);
  const updateDrawing = useDrawingStore((s) => s.updateDrawing);
  const updateDrawingsBatch = useDrawingStore((s) => s.updateDrawingsBatch);
  const reorderDrawing = useDrawingStore((s) => s.reorderDrawing);
  const duplicateDrawing = useDrawingStore((s) => s.duplicateDrawing);
  const deleteDrawing = useDrawingStore((s) => s.deleteDrawing);
  const clearSymbol = useDrawingStore((s) => s.clearSymbol);

  const allFolders = useObjectTreeStore((s) => s.folders);
  const multiSelectedIds = useObjectTreeStore((s) => s.multiSelectedIds);
  const createFolder = useObjectTreeStore((s) => s.createFolder);
  const renameFolder = useObjectTreeStore((s) => s.renameFolder);
  const deleteFolder = useObjectTreeStore((s) => s.deleteFolder);
  const toggleFolderCollapsed = useObjectTreeStore((s) => s.toggleFolderCollapsed);
  const setAllFoldersCollapsed = useObjectTreeStore((s) => s.setAllFoldersCollapsed);
  const updateFolderFlags = useObjectTreeStore((s) => s.updateFolderFlags);
  const toggleMultiSelect = useObjectTreeStore((s) => s.toggleMultiSelect);
  const clearMultiSelection = useObjectTreeStore((s) => s.clearMultiSelection);

  const [dragId, setDragId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<DropTarget>(null);

  const spec = getSymbolSpec(symbol);
  const tree = useMemo(() => groupSymbolDrawingsForTree(allDrawings, allFolders, symbol), [allDrawings, allFolders, symbol]);
  const selectedIsOnSymbol = Boolean(selectedId && allDrawings.some((d) => d.id === selectedId && d.symbol === symbol));
  const anyFolderExpanded = tree.folders.some((f) => !f.folder.collapsed);

  const handleCreateFolder = () => {
    const folder = createFolder(symbol);
    const targetIds = multiSelectedIds.length > 0
      ? multiSelectedIds.filter((id) => allDrawings.some((d) => d.id === id && d.symbol === symbol))
      : selectedIsOnSymbol && selectedId ? [selectedId] : [];
    if (targetIds.length > 0) {
      updateDrawingsBatch(targetIds, { groupId: folder.id }, true);
      clearMultiSelection();
    }
  };

  const handleCloneSelected = () => {
    if (!selectedIsOnSymbol || !selectedId) return;
    duplicateDrawing(selectedId, timeframeSeconds(timeframe), spec.pipSize);
  };

  const handleFolderToggleHidden = (folder: ObjectTreeFolder, items: DrawingItem[]) => {
    const nextHidden = !folder.hidden;
    updateFolderFlags(folder.id, { hidden: nextHidden });
    if (items.length > 0) updateDrawingsBatch(items.map((d) => d.id), { hidden: nextHidden }, true);
  };

  const handleFolderToggleLocked = (folder: ObjectTreeFolder, items: DrawingItem[]) => {
    const nextLocked = !folder.locked;
    updateFolderFlags(folder.id, { locked: nextLocked });
    if (items.length > 0) updateDrawingsBatch(items.map((d) => d.id), { locked: nextLocked }, true);
  };

  const handleDeleteFolder = (folderId: string, items: DrawingItem[]) => {
    if (items.length > 0) updateDrawingsBatch(items.map((d) => d.id), { groupId: undefined }, true);
    deleteFolder(folderId);
  };

  const handleDropOnDrawing = (target: DrawingItem) => {
    if (!dragId || dragId === target.id) { setDragId(null); setDropTarget(null); return; }
    const src = allDrawings.find((d) => d.id === dragId);
    if (src && src.groupId !== target.groupId) updateDrawing(dragId, { groupId: target.groupId }, true);
    reorderDrawing(dragId, target.id);
    setDragId(null); setDropTarget(null);
  };

  const handleDropOnFolder = (folder: ObjectTreeFolder) => {
    if (!dragId) return;
    updateDrawing(dragId, { groupId: folder.id, hidden: folder.hidden || undefined, locked: folder.locked }, true);
    setDragId(null); setDropTarget(null);
  };

  const handleDropOnRoot = () => {
    if (!dragId) return;
    const src = allDrawings.find((d) => d.id === dragId);
    if (src?.groupId) updateDrawing(dragId, { groupId: undefined }, true);
    setDragId(null); setDropTarget(null);
  };

  const renderDrawingRow = (item: DrawingItem, indented = false) => (
    <DrawingTreeRow
      key={item.id}
      item={item}
      indented={indented}
      selected={selectedId === item.id}
      multiSelected={multiSelectedIds.includes(item.id)}
      offTimeframe={!isDrawingVisibleOnTimeframe(item, timeframe)}
      isDropTarget={dropTarget?.kind === 'drawing' && dropTarget.id === item.id && dragId !== item.id}
      onSelect={(e) => {
        if (e.ctrlKey || e.metaKey) { toggleMultiSelect(item.id); return; }
        clearMultiSelection();
        selectDrawing(item.hidden ? null : item.id);
      }}
      onToggleHidden={() => updateDrawing(item.id, { hidden: !item.hidden }, true)}
      onToggleLocked={() => updateDrawing(item.id, { locked: !item.locked }, true)}
      onDelete={() => deleteDrawing(item.id)}
      onDragStart={(e) => {
        e.dataTransfer.setData('text/plain', item.id);
        e.dataTransfer.effectAllowed = 'move';
        setDragId(item.id);
      }}
      onDragOver={(e) => { e.preventDefault(); setDropTarget({ kind: 'drawing', id: item.id }); }}
      onDrop={() => handleDropOnDrawing(item)}
      onDragEnd={() => { setDragId(null); setDropTarget(null); }}
    />
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <div className="flex h-[34px] shrink-0 items-center justify-between border-b border-line px-2.5">
        <div className="flex items-center gap-1">
          <ToolbarBtn title="Create group of drawings" onClick={handleCreateFolder}>
            <FolderPlus className="h-[15px] w-[15px]" />
          </ToolbarBtn>
          <ToolbarBtn title="Clone selected drawing" disabled={!selectedIsOnSymbol} onClick={handleCloneSelected}>
            <CopyPlus className="h-[15px] w-[15px]" />
          </ToolbarBtn>
          <ToolbarBtn
            title={anyFolderExpanded ? 'Collapse all groups' : 'Expand all groups'}
            disabled={tree.folders.length === 0}
            onClick={() => setAllFoldersCollapsed(symbol, anyFolderExpanded)}
          >
            <ChevronsUpDown className="h-[15px] w-[15px]" />
          </ToolbarBtn>
        </div>

        <div className="flex items-center gap-1">
          <ToolbarBtn title={drawingsVisible ? 'Hide all drawings' : 'Show all drawings'} active={!drawingsVisible} onClick={toggleDrawingsVisible}>
            {drawingsVisible ? <Eye className="h-[15px] w-[15px]" /> : <EyeOff className="h-[15px] w-[15px]" />}
          </ToolbarBtn>
          <ToolbarBtn title="Clear unlocked drawings on symbol" disabled={tree.totalCount === 0} danger onClick={() => clearSymbol(symbol)}>
            <Trash2 className="h-[15px] w-[15px]" />
          </ToolbarBtn>
        </div>
      </div>

      <div
        className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto px-2 py-2"
        onDragOver={(e) => { if (dragId) { e.preventDefault(); setDropTarget((cur) => cur ?? { kind: 'root' }); } }}
        onDrop={(e) => { if (e.target === e.currentTarget) handleDropOnRoot(); }}
      >
        {tree.folders.map(({ folder, items }) => (
          <div key={folder.id} className="flex flex-col gap-0.5">
            <FolderTreeRow
              folder={folder}
              count={items.length}
              isDropTarget={dropTarget?.kind === 'folder' && dropTarget.id === folder.id}
              onToggleCollapse={() => toggleFolderCollapsed(folder.id)}
              onRename={(name) => renameFolder(folder.id, name)}
              onToggleLocked={() => handleFolderToggleLocked(folder, items)}
              onToggleHidden={() => handleFolderToggleHidden(folder, items)}
              onDelete={() => handleDeleteFolder(folder.id, items)}
              onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); setDropTarget({ kind: 'folder', id: folder.id }); }}
              onDrop={() => handleDropOnFolder(folder)}
            />
            {!folder.collapsed && items.map((item) => renderDrawingRow(item, true))}
          </div>
        ))}

        {tree.ungrouped.map((item) => renderDrawingRow(item))}

        {tree.totalCount === 0 && tree.folders.length === 0 && (
          <div className="px-2 py-3 text-[11.5px] text-[#7c808e]">
            No drawings on {symbol} yet.
          </div>
        )}

        <ObjectTreeIndicatorsSection />
      </div>
    </div>
  );
}

function ToolbarBtn({
  title, disabled = false, active = false, danger = false, onClick, children,
}: {
  title: string; disabled?: boolean; active?: boolean; danger?: boolean; onClick: () => void; children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'flex h-[26px] w-[26px] items-center justify-center rounded-[5px] transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/45',
        disabled
          ? 'text-[#4c4f5c] cursor-not-allowed'
          : active
            ? 'bg-white/[0.12] text-white cursor-pointer'
            : danger
              ? 'text-[#8e92a2] hover:bg-bear/15 hover:text-bear-bright cursor-pointer'
              : 'text-[#8e92a2] hover:bg-white/[0.07] hover:text-white cursor-pointer',
      )}
    >
      {children}
    </button>
  );
}
