import { describe, expect, it } from 'vitest';
import {
  CANDLE_COUNT,
  createBootPhysicsState,
  injectLiquidityShock,
  stepBootPhysics,
  triggerStageImpulse,
} from '@/components/features/terminal/boot-physics-engine';

describe('boot-physics-engine', () => {
  it('stays numerically stable under huge frame drops and converges cleanly on ready', () => {
    const state = createBootPhysicsState('detecting', false);
    expect(state.candles).toHaveLength(CANDLE_COUNT);

    // Simulate extreme tab-background pauses (5s dt) clamped cleanly by solver
    for (let i = 0; i < 10; i++) stepBootPhysics(state, 5.0);
    for (const c of state.candles) {
      expect(Number.isFinite(c.c.y)).toBe(true);
      expect(Number.isFinite(c.h.y)).toBe(true);
    }

    triggerStageImpulse(state, 'ready');
    for (let i = 0; i < 240; i++) stepBootPhysics(state, 1 / 60);

    const last = state.candles[CANDLE_COUNT - 1];
    expect(last.c.y).toBeCloseTo(last.targetC, 2);
    expect(state.pillY.y).toBeCloseTo(last.targetC, 2);
  });

  it('propagates coupled velocity to adjacent candles when a liquidity shock is injected', () => {
    const state = createBootPhysicsState('ready', true);
    state.elapsed = 10;
    const beforeNeighborV = state.candles[14].c.v;
    injectLiquidityShock(state, 0.5, 0.4);
    expect(state.rings).toHaveLength(1);
    expect(Math.abs(state.candles[14].c.v - beforeNeighborV)).toBeGreaterThan(0.5);

    stepBootPhysics(state, 1 / 60);
    expect(state.candles[14].energy).toBeGreaterThan(0);
  });
});
