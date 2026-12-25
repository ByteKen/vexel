import { describe, expect, it } from 'vitest';
import { computeDrawingMovePatch } from '@/components/features/chart/drawing-drag-utils';
import { shiftTimeByLogicalDelta } from '@/components/features/chart/primitives/chart-coord-utils';
import { resolveActiveBuildCursor } from '@/components/features/chart/primitives/drawing-build-cursor';
import {
  applyProceduralBuild,
  buildRevealEntries,
  computeDrawingRevealProgress,
  computeRevealTotalMs,
} from '@/components/features/chart/primitives/drawing-reveal-utils';
import { getSymbolAiDrawingIds, resolveReplacedAiDrawingIds } from '@/lib/bridge/ai-chart-plan-convert';
import { aiChartPlanToDrawings } from '@/lib/bridge/ai-chart-plan.types';
import { supersedePendingChartPlansInMessages } from '@/lib/chat/chat-stream-utils';
import { hitTestDrawing } from '@/lib/drawings/drawing-geometry-utils';
import { isEditableLabelKind, resolveInlineEditorPlacement } from '@/lib/drawings/drawing-label-utils';
import type { AiChartPlan } from '@/lib/bridge/ai-chart-plan.types';

describe('aiChartPlanToDrawings, badge hit-testing & on-chart inline editing', () => {
  const samplePlan: AiChartPlan = {
    id: 'plan-42',
    symbol: 'GOLD',
    timeframe: '15m',
    title: 'GOLD 10:30-12:00 Sweep Long',
    bias: 'BULLISH',
    verdict: 'SETUP',
    summary: 'Sweep prior SSL and reclaim.',
    timeWindow: { startTime: 1765000000, endTime: 1765005400, label: '10:30-12:00' },
    levels: [
      { price: 3718.0, label: '1H SSL Sweep', kind: 'liquidity', timeframe: '1H' },
      { price: 3718.8, label: '15m Equilibrium', kind: 'trigger', timeframe: '15m' },
      { price: 3748.5, label: '1H BSL Target', kind: 'resistance', startTime: 1764910000, timeframe: '1H' },
    ],
    zones: [
      { startTime: 1764996400, endTime: 1765005400, low: 3716.0, high: 3721.0, label: '4H Demand OB', kind: 'demand', timeframe: '4H' },
    ],
    paths: [
      {
        label: 'Sweep -> Rally',
        tone: 'bull',
        points: [
          { time: 1765000000, price: 3722.0 },
          { time: 1765001800, price: 3717.5 },
          { time: 1765005400, price: 3748.0 },
        ],
      },
    ],
    drawings: [
      { kind: 'fib', p1: { time: 1764980000, price: 3700.0 }, p2: { time: 1765000000, price: 3748.5 }, label: 'Dealing Range Fib' },
      { kind: 'trendline', p1: { time: 1764985000, price: 3710.0 }, p2: { time: 1765000000, price: 3720.0 }, label: 'Rising TL' },
      { kind: 'callout', p1: { time: 1765000000, price: 3718.0 }, label: 'Reclaim trigger' },
    ],
    tradeBox: {
      side: 'LONG', orderType: 'LIMIT', entry: 3720.0, sl: 3712.0, tp: 3744.0,
      lots: 0.25, riskReward: 3.0, startTime: 1765000000, endTime: 1765005400,
    },
    createdAtUtc: '2026-12-14T00:00:00Z',
  };

  it('maximizes native editable Tavi drawing tools and staggers close horizontal-ray levels', () => {
    const items = aiChartPlanToDrawings(samplePlan, 'GOLD', '15m', {
      anchorTime: 1765000000, stepSec: 900, nowMs: 1000,
    });
    expect(items.map((d) => d.kind)).toEqual([
      'date-range', 'order-block', 'fib',
      'horizontal-ray', 'horizontal-ray', 'horizontal-ray',
      'trendline', 'path', 'callout', 'long-position',
    ]);
    expect(items[1].opacity).toBeLessThanOrEqual(0.15);
    expect(items[2].fibConfig?.levels.length).toBeGreaterThan(0);
    // Close unanchored levels stagger horizontally; explicitly anchored levels keep their exact origin candle
    expect(items[4].p1.time).toBeGreaterThan(items[3].p1.time);
    expect(items[5].p1.time).toBe(1764910000);
    expect(items[8].p2!.time).toBeGreaterThan(items[8].p1.time);
    expect(items.every((d) => d.locked === false)).toBe(true);
  });

  it('hits text badges on horizontal-ray and path drawings and places inline editors on rectangles', () => {
    const items = aiChartPlanToDrawings(samplePlan, 'GOLD', '15m', { anchorTime: 1765000000, stepSec: 900, nowMs: 1000 });
    const ob = items[1];
    const ray = items[3];
    const path = items[7];

    // Click directly on the horizontal-ray text badge or line body -> drags smoothly via 'body' without snapping edge
    const rayHit = hitTestDrawing(
      { x: 140, y: 188 },
      ray,
      { p1: { x: 100, y: 200 }, p2: null, slY: null, tpY: null, canvasWidth: 1000, canvasHeight: 600 },
    );
    expect(rayHit?.drawingId).toBe(ray.id);
    expect(rayHit?.handle).toBe('body');

    const lineBodyHit = hitTestDrawing(
      { x: 520, y: 200 },
      ray,
      { p1: { x: 100, y: 200 }, p2: null, slY: null, tpY: null, canvasWidth: 1000, canvasHeight: 600 },
    );
    expect(lineBodyHit?.handle).toBe('body');
    const moved = computeDrawingMovePatch(
      ray, 'body',
      { time: ray.p1.time + 3600, price: ray.p1.price },
      { time: ray.p1.time + 4500, price: ray.p1.price + 2.5 },
      2,
    );
    expect(moved.p1?.time).toBe(ray.p1.time + 900);
    expect(moved.p1?.price).toBeCloseTo(ray.p1.price + 2.5, 2);

    // Shifting by logical bar delta glides cleanly across a 48h weekend gap in 1 candle step
    const barsWithWeekend = [
      { time: 1765575000, open: 3700, high: 3705, low: 3699, close: 3703, volume: 10 },
      { time: 1765575900, open: 3703, high: 3706, low: 3702, close: 3704, volume: 10 }, // Fri close
      { time: 1765756800, open: 3705, high: 3710, low: 3704, close: 3708, volume: 10 }, // Mon open (+50h gap)
      { time: 1765757700, open: 3708, high: 3712, low: 3707, close: 3711, volume: 10 },
    ];
    expect(shiftTimeByLogicalDelta(barsWithWeekend, 900, 1765575900, 1)).toBe(1765756800);
    expect(shiftTimeByLogicalDelta(barsWithWeekend, 900, 1765756800, -1)).toBe(1765575900);

    // Click directly on the path arrow tip badge
    const pathHit = hitTestDrawing(
      { x: 440, y: 148 },
      path,
      {
        p1: { x: 200, y: 300 }, p2: { x: 400, y: 160 }, slY: null, tpY: null,
        path: [{ x: 200, y: 300 }, { x: 300, y: 340 }, { x: 400, y: 160 }],
        canvasWidth: 1000, canvasHeight: 600,
      },
    );
    expect(pathHit?.drawingId).toBe(path.id);

    // Rectangle / Order Block supports multiline on-chart editing directly inside the box
    expect(isEditableLabelKind(ob.kind)).toBe(true);
    const place = resolveInlineEditorPlacement(ob, {
      p1: { x: 250, y: 120 }, p2: { x: 520, y: 210 }, slY: null, tpY: null, canvasWidth: 1000, canvasHeight: 600,
    });
    expect(place?.mode).toBe('box');
    expect(place?.multiline).toBe(true);
    expect(place?.x).toBeGreaterThanOrEqual(250);
    expect(place?.y).toBeGreaterThanOrEqual(120);
  });

  it('builds bounded procedural choreography and stretches boxes, paths, and 3-step position R:R', () => {
    const items = aiChartPlanToDrawings(samplePlan, 'GOLD', '15m', 1765000000, 1000);
    const entries = buildRevealEntries(items);
    const total = computeRevealTotalMs(entries);
    expect(total).toBeGreaterThan(1000);
    expect(total).toBeLessThanOrEqual(4500);
    expect(entries[items[0].id].startMs).toBe(0);
    expect(entries[items[9].id].startMs).toBeGreaterThan(entries[items[1].id].startMs);
    expect(computeDrawingRevealProgress(entries[items[0].id], 0)).toBe(0);
    expect(computeDrawingRevealProgress(entries[items[9].id], total)).toBe(1);

    const mockCtx = { globalAlpha: 1, beginPath: () => {}, rect: () => {}, clip: () => {} } as unknown as CanvasRenderingContext2D;

    // Order Block stretches p2 diagonally from p1 -> final p2 while dragging
    const ob = items[1];
    const obMid = applyProceduralBuild(
      mockCtx, ob,
      { p1: { x: 100, y: 100 }, p2: { x: 300, y: 200 }, slY: null, tpY: null, canvasWidth: 1000, canvasHeight: 600 },
      0.5, entries[ob.id].startMs + 100, entries[ob.id],
    );
    expect(obMid.coords.p2!.x).toBeGreaterThan(100);
    expect(obMid.coords.p2!.x).toBeLessThan(300);
    expect(obMid.showBuildHandles).toBe(true);
    expect(obMid.toolLabel).toBe('Order Block');
    expect(obMid.cursorPoint).not.toBeNull();

    // Long Position runs 3-step build: 1) width -> 2) SL pull -> 3) TP pull
    const pos = items[9];
    const posCoords = { p1: { x: 400, y: 300 }, p2: { x: 560, y: 300 }, slY: 380, tpY: 160, canvasWidth: 1000, canvasHeight: 600 };
    const step1 = applyProceduralBuild(mockCtx, pos, posCoords, 0.2, entries[pos.id].startMs + 80, entries[pos.id]);
    expect(step1.coords.p2!.x).toBeGreaterThan(400);
    expect(step1.coords.slY).toBe(300);
    expect(step1.coords.tpY).toBe(300);

    const step2 = applyProceduralBuild(mockCtx, pos, posCoords, 0.55, entries[pos.id].startMs + 260, entries[pos.id]);
    expect(step2.coords.slY!).toBeGreaterThan(300);
    expect(step2.coords.tpY).toBe(300);

    const step3 = applyProceduralBuild(mockCtx, pos, posCoords, 0.85, entries[pos.id].startMs + 420, entries[pos.id]);
    expect(step3.coords.slY).toBe(380);
    expect(step3.coords.tpY!).toBeLessThan(300);
    expect(step3.coords.tpY!).toBeGreaterThan(160);

    // Cursor prioritizes latest actively-constructing drawing with its tool badge
    const cursor = resolveActiveBuildCursor([
      { point: { x: 10, y: 10 }, index: 1, weight: 1.4, toolLabel: 'Order Block' },
      { point: { x: 480, y: 210 }, index: 9, weight: 2.0, toolLabel: 'Long R:R' },
    ]);
    expect(cursor).toEqual({ point: { x: 480, y: 210 }, toolLabel: 'Long R:R' });
  });

  it('converts volume profile, anchored VWAP, 3-point fib-extension, shapes, and forecast in proper click layers', () => {
    const vpPlan: AiChartPlan = {
      ...samplePlan,
      levels: [],
      zones: [],
      paths: [],
      drawings: [
        { kind: 'frvp', p1: { time: 1764960000, price: 3700 }, p2: { time: 1765000000, price: 3745 }, label: 'Session FRVP' },
        { kind: 'anchored-vwap', p1: { time: 1764980000, price: 3705 }, label: 'Swing AVWAP' },
        {
          kind: 'fib-extension',
          p1: { time: 1764970000, price: 3700 },
          p2: { time: 1764985000, price: 3740 },
          p3: { time: 1764995000, price: 3715 },
          extendRight: true,
        },
        { kind: 'forecast', p1: { time: 1765000000, price: 3720 }, p2: { time: 1765005400, price: 3750 } },
        { kind: 'arrow-mark-up', p1: { time: 1765000000, price: 3718 }, label: 'Sweep Reclaim' },
      ],
    };
    const items = aiChartPlanToDrawings(vpPlan, 'GOLD', '15m', { anchorTime: 1765000000, stepSec: 900, nowMs: 1000 });
    expect(items.map((d) => d.kind)).toEqual([
      'date-range', 'frvp', 'anchored-vwap', 'fib-extension', 'forecast', 'arrow-mark-up', 'long-position',
    ]);
    expect(items[1].color).toBe('#2962ff');
    expect(items[2].color).toBe('#2962ff');
    expect(items[3].path).toHaveLength(3);
    expect(items[3].fibConfig?.extendMode).toBe('right');
    expect(items[5].color).toBe('#089981');
    const entries = buildRevealEntries(items);
    expect(entries[items[1].id].toolLabel).toBe('Volume Profile');
    expect(entries[items[2].id].toolLabel).toBe('Anchored VWAP');
  });

  it('replaces unlocked prior AI drawings on the same symbol by default and supersedes stale pending cards', () => {
    const aiItems = aiChartPlanToDrawings(samplePlan, 'GOLD', '15m', 1765000000, 1000);
    const keptPrevAi = { ...aiItems[3], id: 'ai-old-plan-lvl-1', locked: false };
    const lockedAi = { ...aiItems[0], id: 'ai-locked-1', locked: true };
    const manualGold = { ...aiItems[1], id: 'drw-manual-1', locked: false };
    const otherSymbolAi = { ...aiItems[2], id: 'ai-other-1', symbol: 'EURUSD' as const, locked: false };
    const all = [keptPrevAi, lockedAi, manualGold, otherSymbolAi];

    expect(getSymbolAiDrawingIds(all, 'GOLD')).toEqual([keptPrevAi.id]);
    expect(resolveReplacedAiDrawingIds(all, 'GOLD', true)).toEqual([keptPrevAi.id]);
    expect(resolveReplacedAiDrawingIds(all, 'GOLD', false)).toEqual([]);

    const msgs = [
      {
        id: 'req-1', role: 'assistant' as const, content: 'Old plan', tsUtc: '2026-12-14T00:00:00Z',
        chartPlans: [
          { callId: 'c1', plan: { ...samplePlan, id: 'plan-old', symbol: 'GOLD' as const }, status: 'pending' as const },
          { callId: 'c2', plan: { ...samplePlan, id: 'plan-eur', symbol: 'EURUSD' as const }, status: 'pending' as const },
        ],
      },
    ];
    const updated = supersedePendingChartPlansInMessages(msgs, 'GOLD', 'plan-new');
    expect(updated[0].chartPlans?.[0].status).toBe('cleared');
    expect(updated[0].chartPlans?.[1].status).toBe('pending');
  });
});
