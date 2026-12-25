import { Bold, Italic, Pencil } from 'lucide-react';
import { TEXT_FONT_SIZES, resolveTextFontSize } from '@/lib/drawings/text-geometry-utils';
import { cn } from '@/lib/utils';
import { useDrawingStore } from '@/stores/drawing-state';
import { DrawingStylePopover } from './drawing-style-popover';
import type { DrawingItem } from '@/lib/drawings/drawing.types';

interface TextToolbarControlsProps {
  drawing: DrawingItem;
}

export function TextToolbarControls({ drawing }: TextToolbarControlsProps) {
  const updateDrawing = useDrawingStore((s) => s.updateDrawing);
  const editingTextId = useDrawingStore((s) => s.editingTextId);
  const startEditingText = useDrawingStore((s) => s.startEditingText);

  const fontSize = resolveTextFontSize(drawing);
  const isEditing = editingTextId === drawing.id;

  return (
    <div className="flex items-center gap-1.5">
      <DrawingStylePopover drawing={drawing} colorOnly />

      {/* Font Size */}
      <select
        aria-label="Text font size"
        title="Font size"
        value={fontSize}
        onChange={(e) => updateDrawing(drawing.id, { fontSize: Number(e.target.value) }, true)}
        className="h-[30px] rounded-[4px] border border-line bg-elevated px-2 font-num text-[11.5px] text-ink outline-none hover:border-line-focus cursor-pointer"
      >
        {TEXT_FONT_SIZES.map((sz) => (
          <option key={sz} value={sz} className="bg-elevated text-ink">
            {sz}px
          </option>
        ))}
      </select>

      {/* Bold & Italic */}
      <button
        type="button"
        title="Bold"
        aria-label="Toggle bold"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => updateDrawing(drawing.id, { fontBold: !drawing.fontBold }, true)}
        className={cn(
          'flex h-[30px] w-[30px] items-center justify-center rounded-[4px] border transition-colors cursor-pointer',
          drawing.fontBold
            ? 'border-white bg-white text-black'
            : 'border-line bg-elevated text-ink-secondary hover:text-ink',
        )}
      >
        <Bold className="h-3.5 w-3.5" />
      </button>
      <button
        type="button"
        title="Italic"
        aria-label="Toggle italic"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => updateDrawing(drawing.id, { fontItalic: !drawing.fontItalic }, true)}
        className={cn(
          'flex h-[30px] w-[30px] items-center justify-center rounded-[4px] border transition-colors cursor-pointer',
          drawing.fontItalic
            ? 'border-white bg-white text-black'
            : 'border-line bg-elevated text-ink-secondary hover:text-ink',
        )}
      >
        <Italic className="h-3.5 w-3.5" />
      </button>

      {/* Edit Directly on Chart */}
      <button
        type="button"
        title="Edit text on chart (or double-click text)"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => startEditingText(isEditing ? null : drawing.id)}
        className={cn(
          'inline-flex h-[30px] items-center gap-1.5 rounded-[4px] border px-2.5 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap',
          isEditing
            ? 'border-white bg-white text-black'
            : 'border-line bg-elevated text-ink-secondary hover:border-line-focus hover:text-ink',
        )}
      >
        <Pencil className="h-3 w-3" />
        <span>{isEditing ? 'Done' : 'Edit'}</span>
      </button>
    </div>
  );
}
