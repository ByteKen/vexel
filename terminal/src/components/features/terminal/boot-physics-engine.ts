export type BootPhysicsStage = 'idle' | 'detecting' | 'locate' | 'launching' | 'handshake' | 'ready' | 'error';

export interface SpringScalar { y: number; v: number; }
export interface ImpulseRing { xNorm: number; yNorm: number; age: number; duration: number; }
export interface PointerField { active: boolean; xNorm: number; yNorm: number; vyNorm: number; }

export interface SpringCandle {
  index: number;
  targetO: number; targetC: number; targetH: number; targetL: number;
  o: SpringScalar; c: SpringScalar; h: SpringScalar; l: SpringScalar;
  colorMix: number; energy: number; bull: boolean;
}

export interface BootPhysicsState {
  candles: SpringCandle[]; stage: BootPhysicsStage;
  elapsed: number; stageElapsed: number;
  scanX: number; scanActive: boolean; lastScannedIdx: number; nextTickAt: number;
  basePrice: number; priceSpan: number; pillY: SpringScalar;
  rings: ImpulseRing[]; pointer: PointerField;
}

/**
 * Curated 28-bar market microstructure pattern (normalized vertical coordinates in [-0.75, +0.75]):
 * range compression -> stop-hunt sweep -> BOS impulse -> flag re-accumulation -> clean expansion.
 */
const STRUCTURE_BARS: ReadonlyArray<readonly [number, number, number, number]> = [
  [-0.04, 0.03, 0.09, -0.09], [0.03, -0.02, 0.07, -0.08], [-0.02, 0.06, 0.12, -0.05], [0.06, 0.01, 0.10, -0.06],
  [0.01, -0.05, 0.05, -0.11], [-0.05, 0.02, 0.08, -0.09], [0.02, -0.04, 0.06, -0.10], [-0.04, -0.11, 0.01, -0.17],
  [-0.11, -0.24, -0.08, -0.31], [-0.24, -0.40, -0.20, -0.56], [-0.40, -0.28, -0.21, -0.67], [-0.28, -0.14, -0.08, -0.36],
  [-0.14, -0.04, 0.04, -0.20], [-0.04, 0.14, 0.21, -0.07], [0.14, 0.26, 0.34, 0.10], [0.26, 0.21, 0.32, 0.15],
  [0.21, 0.35, 0.42, 0.18], [0.35, 0.30, 0.41, 0.24], [0.30, 0.38, 0.46, 0.26], [0.38, 0.29, 0.41, 0.22],
  [0.29, 0.22, 0.32, 0.14], [0.22, 0.17, 0.27, 0.09], [0.17, 0.24, 0.30, 0.11], [0.24, 0.20, 0.29, 0.14],
  [0.20, 0.36, 0.43, 0.18], [0.36, 0.47, 0.56, 0.33], [0.47, 0.42, 0.54, 0.36], [0.42, 0.57, 0.68, 0.39],
];

export const CANDLE_COUNT = STRUCTURE_BARS.length;

const makeSpring = (y = 0, v = 0): SpringScalar => ({ y, v });

export function createBootPhysicsState(
  initialStage: BootPhysicsStage = 'detecting',
  settled = false,
  basePrice = 3784.0,
  priceSpan = 36.0,
): BootPhysicsState {
  const candles: SpringCandle[] = STRUCTURE_BARS.map(([o, c, h, l], index) => ({
    index, targetO: o, targetC: c, targetH: h, targetL: l,
    o: makeSpring(settled ? o : 0), c: makeSpring(settled ? c : 0),
    h: makeSpring(settled ? h : 0), l: makeSpring(settled ? l : 0),
    colorMix: settled ? 0.9 : 0, energy: settled ? Math.abs(c - o) * 0.45 : 0, bull: c >= o,
  }));

  const last = candles[candles.length - 1];
  const state: BootPhysicsState = {
    candles, stage: initialStage, elapsed: 0, stageElapsed: 0,
    scanX: -0.08, scanActive: false, lastScannedIdx: -1, nextTickAt: 0.45,
    basePrice, priceSpan, pillY: makeSpring(settled ? last.targetC : 0),
    rings: [], pointer: { active: false, xNorm: 0.5, yNorm: 0, vyNorm: 0 },
  };
  if (!settled) triggerStageImpulse(state, initialStage);
  return state;
}

export function triggerStageImpulse(state: BootPhysicsState, nextStage: BootPhysicsStage): void {
  state.stage = nextStage;
  state.stageElapsed = 0;

  if (nextStage === 'detecting' || nextStage === 'locate') {
    state.scanActive = false;
    state.candles.forEach((c, i) => {
      const w = Math.sin(i * 0.42) * (nextStage === 'locate' ? 0.35 : 0.55);
      c.c.v += w; c.h.v += Math.abs(w) * 1.15; c.l.v -= Math.abs(w) * 1.15;
    });
  } else if (nextStage === 'launching') {
    state.candles.forEach((c, i) => {
      const kick = (c.targetC - c.targetO) * 4.2 + (i / CANDLE_COUNT) * 0.6;
      c.o.v += kick * 0.55; c.c.v += kick;
      c.h.v += Math.max(0.4, (c.targetH - c.targetC) * 7.5);
      c.l.v -= Math.max(0.4, (c.targetO - c.targetL) * 7.5);
    });
  } else if (nextStage === 'handshake') {
    state.scanX = -0.04; state.scanActive = true; state.lastScannedIdx = -1;
  } else if (nextStage === 'ready') {
    state.scanActive = false;
    state.candles.forEach((c) => { c.c.v += (c.bull ? 1 : -1) * 0.45; c.h.v += 0.55; });
  } else if (nextStage === 'error') {
    state.scanActive = false;
    state.candles.forEach((c, i) => {
      const weight = 0.45 + (i / CANDLE_COUNT) * 0.9;
      c.c.v -= 1.8 * weight; c.l.v -= 3.6 * weight;
    });
  }
}

export function injectLiquidityShock(state: BootPhysicsState, xNorm: number, yNorm: number): void {
  const clampedX = Math.max(0, Math.min(1, xNorm));
  const clampedY = Math.max(-0.85, Math.min(0.85, yNorm));
  state.rings.push({ xNorm: clampedX, yNorm: clampedY, age: 0, duration: 0.48 });
  if (state.rings.length > 5) state.rings.shift();

  const centerIdx = clampedX * (CANDLE_COUNT - 1);
  for (let i = 0; i < state.candles.length; i++) {
    const dist = Math.abs(i - centerIdx);
    if (dist > 7) continue;
    const falloff = Math.exp(-(dist * dist) / 8.5);
    const c = state.candles[i];
    const dir = clampedY >= c.c.y ? -1 : 1;
    const amp = 2.6 * falloff;
    c.c.v += dir * amp;
    c.o.v += dir * amp * 0.55;
    c.h.v += (dir > 0 ? 1.55 : 0.45) * amp;
    c.l.v -= (dir < 0 ? 1.55 : 0.45) * amp;
  }
}

function stepScalar(s: SpringScalar, target: number, k: number, damping: number, coupleForce: number, dt: number): void {
  const force = -k * (s.y - target) - damping * s.v + coupleForce;
  s.v += force * dt;
  s.y += s.v * dt;
}

export function stepBootPhysics(state: BootPhysicsState, rawDt: number): void {
  const dt = Math.min(0.032, Math.max(0.001, rawDt));
  state.elapsed += dt;
  state.stageElapsed += dt;

  const { stage, candles, pointer } = state;
  const ampScale = stage === 'detecting' ? 0.34 : stage === 'locate' ? 0.22 : stage === 'launching' ? 0.86 : stage === 'error' ? 0.55 : 1.0;
  const bodyK = stage === 'ready' ? 190 : stage === 'handshake' ? 132 : stage === 'detecting' || stage === 'locate' ? 78 : 108;
  const bodyDamp = stage === 'ready' ? 18.5 : stage === 'error' ? 9.5 : stage === 'launching' ? 7.2 : 8.4;
  const wickK = bodyK * 0.72;
  const wickDamp = bodyDamp * 0.74;
  const kCouple = stage === 'ready' ? 12 : 24;

  // Vernier calibration beam sweeps left-to-right during EA handshake
  if (state.scanActive) {
    state.scanX += dt * 0.62;
    const idx = Math.floor(state.scanX * CANDLE_COUNT);
    if (idx > state.lastScannedIdx && idx >= 0 && idx < CANDLE_COUNT) {
      for (let j = Math.max(0, state.lastScannedIdx + 1); j <= idx; j++) {
        const bar = candles[j];
        bar.c.v += (bar.bull ? 0.85 : -0.65);
        bar.h.v += 1.05;
        bar.l.v -= 0.75;
      }
      state.lastScannedIdx = idx;
    }
    if (state.scanX > 1.08) {
      state.scanX = -0.06;
      state.lastScannedIdx = -1;
    }
  }

  // Subtle ambient order-print micro-ticks so the leading tape breathes naturally
  if (stage !== 'ready' && stage !== 'error' && state.elapsed >= state.nextTickAt) {
    state.nextTickAt = state.elapsed + 0.52 + ((Math.sin(state.elapsed * 19.3) + 1) * 0.28);
    const activeIdx = stage === 'detecting'
      ? Math.floor(((state.elapsed * 5) % CANDLE_COUNT))
      : CANDLE_COUNT - 1 - (Math.floor(state.elapsed * 3) % 3);
    const bar = candles[activeIdx];
    const pulse = Math.sin(state.elapsed * 11.7) * 0.58;
    bar.c.v += pulse;
    bar.h.v += Math.abs(pulse) * 0.9;
    bar.l.v -= Math.abs(pulse) * 0.8;
  }

  // Two sub-steps keep coupled springs unconditionally crisp even at 60Hz jitter
  const subDt = dt * 0.5;
  for (let sub = 0; sub < 2; sub++) {
    for (let i = 0; i < CANDLE_COUNT; i++) {
      const c = candles[i];
      // Stagger left-to-right emergence during initial boot
      const reveal = Math.max(0, Math.min(1, (state.elapsed * 2.9) - i * 0.045));
      const breath = stage === 'ready' || stage === 'error'
        ? 0
        : Math.sin(state.elapsed * 1.9 + i * 0.36) * (stage === 'detecting' ? 0.035 : 0.018);

      const scale = ampScale * reveal;
      const tO = c.targetO * scale + breath;
      const tC = c.targetC * scale + breath;
      const tH = c.targetH * scale + breath;
      const tL = c.targetL * scale + breath;

      let couple = 0;
      if (i > 0) {
        const left = candles[i - 1];
        couple += (left.c.y - c.c.y) - (left.targetC - c.targetC) * scale;
      }
      if (i < CANDLE_COUNT - 1) {
        const right = candles[i + 1];
        couple += (right.c.y - c.c.y) - (right.targetC - c.targetC) * scale;
      }
      couple *= kCouple;

      if (pointer.active) {
        const barX = i / (CANDLE_COUNT - 1);
        const dx = (barX - pointer.xNorm) * CANDLE_COUNT;
        if (Math.abs(dx) < 3.6) {
          const w = Math.exp(-(dx * dx) / 4.2);
          const dy = pointer.yNorm - c.c.y;
          couple += Math.max(-18, Math.min(18, pointer.vyNorm * 14 * w - Math.sign(dy || 1) * Math.max(0, 0.22 - Math.abs(dy)) * 12 * w));
        }
      }

      stepScalar(c.o, tO, bodyK, bodyDamp, couple * 0.5, subDt);
      stepScalar(c.c, tC, bodyK, bodyDamp, couple, subDt);
      stepScalar(c.h, tH, wickK, wickDamp, couple * 0.35, subDt);
      stepScalar(c.l, tL, wickK, wickDamp, couple * 0.35, subDt);
    }
  }

  for (let i = 0; i < CANDLE_COUNT; i++) {
    const c = candles[i];
    const targetMix =
      stage === 'detecting' || stage === 'locate' ? 0
        : stage === 'error' ? (i === CANDLE_COUNT - 1 ? 1 : 0.08)
          : stage === 'launching' ? (i / CANDLE_COUNT < Math.min(1, state.stageElapsed * 0.85 + 0.18) ? 0.72 : 0.08)
            : stage === 'handshake' ? (i <= state.lastScannedIdx || state.stageElapsed > 1.6 ? 0.94 : 0.65)
              : 1;
    c.colorMix += (targetMix - c.colorMix) * Math.min(1, dt * 6.5);
    const kinetic = Math.abs(c.c.v) * 0.34 + Math.abs(c.h.v - c.l.v) * 0.08 + Math.abs(c.c.y - c.o.y) * 0.55;
    c.energy += (Math.min(1, kinetic) - c.energy) * Math.min(1, dt * 11);
  }

  pointer.vyNorm *= Math.exp(-dt * 12);
  const last = candles[CANDLE_COUNT - 1];
  stepScalar(state.pillY, last.c.y, 140, 16, 0, dt);

  for (let i = state.rings.length - 1; i >= 0; i--) {
    state.rings[i].age += dt;
    if (state.rings[i].age >= state.rings[i].duration) state.rings.splice(i, 1);
  }
}
