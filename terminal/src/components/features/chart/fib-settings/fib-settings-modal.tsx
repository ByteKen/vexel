import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Pencil, RotateCcw, X } from 'lucide-react';
import { ALL_TOOL_ITEMS } from '@/constants/drawing-tools';
import { getSymbolSpec } from '@/constants/symbols';
import { classifyDrawingFamily } from '@/lib/drawings/drawing-style-utils';
import { cloneFibConfig, resolveFibConfig } from '@/lib/drawings/fib-presets';
import { cn } from '@/lib/utils';
import { useDrawingDefaultsStore } from '@/stores/drawing-defaults-state';
import { useDrawingStore } from '@/stores/drawing-state';
import { useFibTemplatesStore } from '@/stores/fib-templates-state';
import { DrawingStyleTab } from './drawing-style-tabs';
import { FibCoordinatesTab, FibVisibilityTab } from './fib-coords-visibility-tabs';
import { FibStyleTab } from './fib-style-tab';
import { FibTemplateMenu } from './fib-template-menu';
import type { DrawingItem } from '@/lib/drawings/drawing.types';
import type { FibConfig } from '@/lib/drawings/fib.types';

type TabId = 'style' | 'coordinates' | 'visibility';

function cloneDrawing(d: DrawingItem): DrawingItem {
  return {
    ...d,
    p1: { ...d.p1 },
    p2: d.p2 ? { ...d.p2 } : undefined,
    path: d.path?.map((p) => ({ ...p })),
    fibConfig: d.fibConfig ? cloneFibConfig(d.fibConfig) : undefined,
    vpConfig: d.vpConfig ? { ...d.vpConfig } : undefined,
    positionConfig: d.positionConfig ? { ...d.positionConfig } : undefined,
    visibleTimeframes: d.visibleTimeframes ? [...d.visibleTimeframes] : undefined,
  };
}

/** Universal draggable 3-tab Settings dialog (Style / Coordinates / Visibility) for every drawing tool. */
export function FibSettingsModal() {
  const editingId = useFibTemplatesStore((s) => s.editingDrawingId);
  const closeSettings = useFibTemplatesStore((s) => s.closeSettings);
  const drawing = useDrawingStore((s) => (editingId ? s.drawings.find((d) => d.id === editingId) ?? null : null));
  const updateDrawing = useDrawingStore((s) => s.updateDrawing);
  const snapshotForUndo = useDrawingStore((s) => s.snapshotForUndo);
  const defaultsByKind = useDrawingDefaultsStore((s) => s.defaultsByKind);
  const setKindDefault = useDrawingDefaultsStore((s) => s.setKindDefault);
  const clearKindDefault = useDrawingDefaultsStore((s) => s.clearKindDefault);

  const [tab, setTab] = useState<TabId>('style');
  const [renaming, setRenaming] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const snapshotRef = useRef<DrawingItem | null>(null);
  const undoRecordedRef = useRef(false);
  const dragRef = useRef<{ startX: number; startY: number; ox: number; oy: number } | null>(null);

  useEffect(() => {
    if (!editingId) {
      snapshotRef.current = null;
      undoRecordedRef.current = false;
      setRenaming(false);
      setSavedNotice(false);
      setOffset({ x: 0, y: 0 });
      return;
    }
    const found = useDrawingStore.getState().drawings.find((d) => d.id === editingId);
    snapshotRef.current = found ? cloneDrawing(found) : null;
    undoRecordedRef.current = false;
    setSavedNotice(false);
    setTab('style');
  }, [editingId]);

  const handleCancel = () => {
    const snap = snapshotRef.current;
    if (snap && editingId) {
      updateDrawing(editingId, {
        label: snap.label, labelAlignH: snap.labelAlignH, labelAlignV: snap.labelAlignV, labelBg: snap.labelBg,
        color: snap.color, opacity: snap.opacity,
        p1: snap.p1, p2: snap.p2, slPrice: snap.slPrice, tpPrice: snap.tpPrice, path: snap.path,
        extendRight: snap.extendRight, lineStyle: snap.lineStyle, lineWidth: snap.lineWidth,
        fontSize: snap.fontSize, fontBold: snap.fontBold, fontItalic: snap.fontItalic, emojiSize: snap.emojiSize, emojiRotation: snap.emojiRotation,
        fibConfig: snap.fibConfig, vpConfig: snap.vpConfig, positionConfig: snap.positionConfig,
        visibleTimeframes: snap.visibleTimeframes,
      });
    }
    closeSettings();
  };

  useEffect(() => {
    if (!editingId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); handleCancel(); }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  });

  if (!editingId || !drawing) return null;

  const family = classifyDrawingFamily(drawing.kind);
  const fibCfg = family === 'fib' ? resolveFibConfig(drawing) : null;
  const spec = getSymbolSpec(drawing.symbol);
  const defaultTitle = ALL_TOOL_ITEMS[drawing.kind]?.label ?? 'Drawing settings';
  const hasSavedDefault = Boolean(defaultsByKind[drawing.kind]);

  const applyLive = (patch: Partial<DrawingItem>) => {
    if (!undoRecordedRef.current) { snapshotForUndo(); undoRecordedRef.current = true; }
    updateDrawing(drawing.id, patch, false);
  };

  const applyFibConfig = (next: FibConfig) => {
    applyLive({
      fibConfig: next,
      extendRight: next.extendMode === 'right' || next.extendMode === 'both',
      lineStyle: next.levelsLineStyle,
      lineWidth: next.levelsLineWidth,
    });
  };

  const startDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button, input')) return;
    dragRef.current = { startX: e.clientX, startY: e.clientY, ox: offset.x, oy: offset.y };
    const onMove = (ev: PointerEvent) => {
      if (!dragRef.current) return;
      setOffset({ x: dragRef.current.ox + (ev.clientX - dragRef.current.startX), y: dragRef.current.oy + (ev.clientY - dragRef.current.startY) });
    };
    const onUp = () => { dragRef.current = null; window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerup', onUp); };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  return createPortal(
    <div
      onMouseDown={(e) => { if (e.target === e.currentTarget) handleCancel(); }}
      className="fixed inset-0 z-[95] flex items-center justify-center bg-black/35"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`${defaultTitle} settings`}
        style={{ transform: `translate(${offset.x}px, ${offset.y}px)` }}
        onPointerDown={(e) => e.stopPropagation()}
        className="flex max-h-[84vh] w-[446px] max-w-[calc(100vw-24px)] flex-col rounded-[8px] border border-line bg-surface shadow-[0_24px_64px_rgba(0,0,0,0.68)]"
      >
        <div onPointerDown={startDrag} className="flex cursor-grab items-center justify-between px-5 pt-4 pb-3 active:cursor-grabbing">
          <div className="flex min-w-0 items-center gap-2">
            {renaming ? (
              <input
                type="text" autoFocus value={drawing.label} placeholder={defaultTitle}
                onChange={(e) => applyLive({ label: e.target.value })}
                onBlur={() => setRenaming(false)}
                onKeyDown={(e) => { if (e.key === 'Enter') setRenaming(false); }}
                className="h-[26px] w-56 rounded-[4px] border border-buy bg-surface-deep px-2 text-[14px] font-semibold text-white outline-none"
              />
            ) : (
              <>
                <h2 className="truncate text-[16px] font-semibold tracking-[-0.01em] text-white">
                  {drawing.label && family !== 'emoji' ? drawing.label : defaultTitle}
                </h2>
                {family !== 'emoji' && family !== 'volume-profile' && family !== 'position' && (
                  <button type="button" title="Rename drawing" onClick={() => setRenaming(true)} className="text-ink-muted transition-colors hover:text-white cursor-pointer">
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                )}
              </>
            )}
          </div>
          <button type="button" aria-label="Close" onClick={handleCancel} className="flex h-7 w-7 items-center justify-center rounded-[5px] text-ink-secondary hover:bg-hover hover:text-white cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex items-center gap-5 border-b border-line px-5 text-[12.5px]">
          {(['style', 'coordinates', 'visibility'] as const).map((t) => (
            <button
              key={t} type="button" onClick={() => setTab(t)}
              className={cn('relative pb-2.5 capitalize transition-colors cursor-pointer', tab === t ? 'font-semibold text-white' : 'text-ink-secondary hover:text-white')}
            >
              {t}
              {tab === t && <span className="absolute inset-x-0 bottom-0 h-[2px] rounded-full bg-white" />}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          {tab === 'style' && family === 'fib' && fibCfg && <FibStyleTab kind={drawing.kind} config={fibCfg} onChange={applyFibConfig} />}
          {tab === 'style' && family !== 'fib' && <DrawingStyleTab drawing={drawing} family={family} onPatch={applyLive} />}
          {tab === 'coordinates' && <FibCoordinatesTab drawing={drawing} precision={spec.precision} onPatch={applyLive} />}
          {tab === 'visibility' && <FibVisibilityTab visibleTimeframes={drawing.visibleTimeframes} onChange={(next) => applyLive({ visibleTimeframes: next })} />}
        </div>

        <div className="flex items-center justify-between border-t border-line px-5 py-3">
          {family === 'fib' && fibCfg ? (
            <FibTemplateMenu kind={drawing.kind} config={fibCfg} onApply={applyFibConfig} />
          ) : (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setKindDefault(drawing);
                  setSavedNotice(true);
                  window.setTimeout(() => setSavedNotice(false), 1600);
                }}
                className="h-[30px] rounded-[5px] border border-line bg-elevated px-2.5 text-[11px] font-medium text-ink-secondary hover:border-line-focus hover:text-ink cursor-pointer"
              >
                {savedNotice ? 'Saved Default ✓' : 'Save as Default'}
              </button>
              {hasSavedDefault && (
                <button
                  type="button" title="Reset tool default"
                  onClick={() => clearKindDefault(drawing.kind)}
                  className="flex h-[30px] w-[30px] items-center justify-center rounded-[5px] border border-line text-ink-muted hover:border-line-focus hover:text-ink cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          )}
          <div className="flex items-center gap-2">
            <button type="button" onClick={handleCancel} className="h-[32px] rounded-[5px] border border-line-focus bg-transparent px-4 text-[12px] font-medium text-white transition-colors hover:bg-hover cursor-pointer">
              Cancel
            </button>
            <button type="button" onClick={closeSettings} className="h-[32px] rounded-[5px] bg-white px-4 text-[12px] font-semibold text-black transition-colors hover:bg-neutral-200 cursor-pointer">
              Ok
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
