import { useMemo } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { TvToolIcon } from '@/components/features/drawing-rail/tv-tool-icons';
import { ALL_TOOL_ITEMS } from '@/constants/drawing-tools';
import { cn } from '@/lib/utils';
import { useDrawingPrefsStore } from '@/stores/drawing-prefs-state';
import { useWorkspaceStore } from '@/stores/workspace-state';
import {
  MAX_RADIAL_ITEMS,
  RADIAL_INNER_R,
  RADIAL_OUTER_R,
  buildOuterArcStroke,
  buildSectorArcPath,
  computeRadialSlots,
} from './radial-menu-utils';
import { useRadialFavorites } from './use-radial-favorites';

interface RadialFavoritesMenuProps {
  boundsRef: React.RefObject<HTMLDivElement | null>;
}

const WHEEL_SPRING = { type: 'spring' as const, stiffness: 540, damping: 30, mass: 0.65 };
const NODE_SPRING = { type: 'spring' as const, stiffness: 520, damping: 26, mass: 0.6 };
const SIZE = RADIAL_OUTER_R * 2 + 16;
const HALF = SIZE / 2;

export function RadialFavoritesMenu({ boundsRef }: RadialFavoritesMenuProps) {
  const activeTool = useWorkspaceStore((s) => s.activeTool);
  const setActiveTool = useWorkspaceStore((s) => s.setActiveTool);
  const favorites = useDrawingPrefsStore((s) => s.favorites);

  const items = useMemo(
    () => favorites.filter((id) => Boolean(ALL_TOOL_ITEMS[id])).slice(0, MAX_RADIAL_ITEMS),
    [favorites],
  );
  const slots = useMemo(() => computeRadialSlots(items.length), [items.length]);
  const { session, hoveredIdx, angleDeg, closeMenu, commitTool } = useRadialFavorites(boundsRef, items, setActiveTool);

  const hoveredTool = hoveredIdx >= 0 ? items[hoveredIdx] : null;
  const hoveredMeta = hoveredTool ? ALL_TOOL_ITEMS[hoveredTool] : null;
  const activeMeta = ALL_TOOL_ITEMS[activeTool];

  return (
    <AnimatePresence>
      {session && (
        <motion.div
          key="radial-favorites"
          data-radial-menu="true"
          initial={{ opacity: 0, scale: 0.72 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.84 }}
          transition={WHEEL_SPRING}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => { if (hoveredTool) commitTool(hoveredTool); }}
          onContextMenu={(e) => { e.preventDefault(); closeMenu(); }}
          style={{ left: session.x - HALF, top: session.y - HALF, width: SIZE, height: SIZE }}
          className={cn('pointer-events-auto absolute z-40 select-none', hoveredTool && 'cursor-pointer')}
        >
          {/* Frosted subtle-blue gradient glass dial */}
          <div
            style={{
              width: RADIAL_OUTER_R * 2,
              height: RADIAL_OUTER_R * 2,
              left: 8,
              top: 8,
              background:
                'radial-gradient(circle at 50% 30%, rgba(26, 52, 92, 0.86) 0%, rgba(12, 22, 42, 0.92) 56%, rgba(7, 11, 20, 0.96) 100%)',
            }}
            className="pointer-events-none absolute rounded-full border border-sky-400/22 shadow-[0_28px_70px_rgba(0,0,0,0.9),0_0_42px_rgba(56,189,248,0.13),inset_0_1px_0_rgba(186,230,253,0.16)] backdrop-blur-xl"
          />

          {/* SVG slice highlights, blue radial gradients & hairline dividers */}
          <svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`} className="pointer-events-none absolute inset-0">
            <defs>
              <radialGradient id="radial-wedge-hover" cx="50%" cy="50%" r="50%">
                <stop offset="30%" stopColor="#3b82f6" stopOpacity="0.22" />
                <stop offset="100%" stopColor="#60a5fa" stopOpacity="0.42" />
              </radialGradient>
              <radialGradient id="radial-wedge-active" cx="50%" cy="50%" r="50%">
                <stop offset="30%" stopColor="#3b82f6" stopOpacity="0.08" />
                <stop offset="100%" stopColor="#38bdf8" stopOpacity="0.16" />
              </radialGradient>
              <linearGradient id="radial-arc-grad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#60a5fa" />
                <stop offset="50%" stopColor="#bae6fd" />
                <stop offset="100%" stopColor="#38bdf8" />
              </linearGradient>
            </defs>
            {slots.map((s) => {
              const isHov = s.index === hoveredIdx;
              const isCur = items[s.index] === activeTool;
              return (
                <g key={s.index}>
                  <path
                    d={buildSectorArcPath(HALF, HALF, RADIAL_INNER_R + 2, RADIAL_OUTER_R - 2, s.startDeg, s.endDeg)}
                    fill={isHov ? 'url(#radial-wedge-hover)' : isCur ? 'url(#radial-wedge-active)' : 'rgba(148,163,184,0.025)'}
                    stroke={isHov ? 'rgba(147,197,253,0.45)' : 'rgba(147,197,253,0.09)'}
                    strokeWidth={1}
                  />
                  {isHov && (
                    <path
                      d={buildOuterArcStroke(HALF, HALF, RADIAL_OUTER_R - 1.5, s.startDeg, s.endDeg)}
                      fill="none"
                      stroke="url(#radial-arc-grad)"
                      strokeWidth={2.5}
                      strokeLinecap="round"
                      style={{ filter: 'drop-shadow(0 0 6px rgba(96, 165, 250, 0.72))' }}
                    />
                  )}
                </g>
              );
            })}
            {angleDeg !== null && (
              <circle
                cx={HALF + Math.cos((angleDeg * Math.PI) / 180) * (RADIAL_INNER_R - 1)}
                cy={HALF + Math.sin((angleDeg * Math.PI) / 180) * (RADIAL_INNER_R - 1)}
                r={3.2}
                fill="#bae6fd"
                style={{ filter: 'drop-shadow(0 0 5px rgba(96, 165, 250, 0.85))' }}
              />
            )}
          </svg>

          {/* Spring-staggered favorite tool nodes */}
          {slots.map((s) => {
            const toolId = items[s.index];
            const isHov = s.index === hoveredIdx;
            const isCur = toolId === activeTool;
            return (
              <motion.button
                key={toolId}
                type="button"
                aria-label={ALL_TOOL_ITEMS[toolId]?.label ?? toolId}
                initial={{ x: 0, y: 0, scale: 0.4, opacity: 0 }}
                animate={{ x: s.x, y: s.y, scale: isHov ? 1.22 : 1, opacity: 1 }}
                transition={{ ...NODE_SPRING, delay: s.index * 0.014 }}
                onClick={(e) => { e.stopPropagation(); commitTool(toolId); }}
                style={{ left: HALF - 24, top: HALF - 24 }}
                className={cn(
                  'absolute flex h-[48px] w-[48px] items-center justify-center rounded-full transition-colors cursor-pointer',
                  isHov
                    ? 'text-white drop-shadow-[0_0_10px_rgba(96,165,250,0.7)]'
                    : isCur
                      ? 'text-sky-100'
                      : 'text-slate-300/80',
                )}
              >
                <TvToolIcon id={toolId} className="h-[23px] w-[23px]" />
                {isCur && !isHov && (
                  <span className="absolute bottom-0.5 h-1.5 w-1.5 rounded-full bg-sky-400 shadow-[0_0_6px_rgba(56,189,248,0.8)]" />
                )}
              </motion.button>
            );
          })}

          {/* Center hub: hovered tool name or Crosshair reset */}
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); commitTool('crosshair'); }}
            title="Reset to Crosshair (Esc to cancel)"
            style={{ width: RADIAL_INNER_R * 2, height: RADIAL_INNER_R * 2, left: HALF - RADIAL_INNER_R, top: HALF - RADIAL_INNER_R }}
            className={cn(
              'absolute flex flex-col items-center justify-center rounded-full border bg-gradient-to-b from-[#0e192d]/96 to-[#070c16]/98 px-2 text-center shadow-[inset_0_1px_0_rgba(186,230,253,0.12)] transition-colors cursor-pointer',
              hoveredMeta ? 'border-sky-400/45' : 'border-sky-300/20 hover:border-sky-300/40',
            )}
          >
            <span className="max-w-[88px] truncate text-[12px] font-semibold leading-tight text-white">
              {hoveredMeta ? hoveredMeta.label : activeMeta?.label ?? 'Tools'}
            </span>
            <span className="mt-1 font-num text-[10px] text-sky-200/70">
              {hoveredMeta?.shortcut ?? (session.pinned ? 'Click · Esc' : 'Release Q')}
            </span>
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
