import { CANDLE_COUNT } from './boot-physics-engine';
import type { BootPhysicsState } from './boot-physics-engine';

const AXIS_W = 64;
const PAD_L = 18;
const PAD_R = 16;
const PAD_T = 18;
const PAD_B = 28;
const VOL_H = 18;
const LEVELS = [0.6, 0.3, 0, -0.3, -0.6] as const;

type Rgb = readonly [number, number, number];
const BULL_RGB: Rgb = [8, 153, 129];
const BEAR_RGB: Rgb = [242, 54, 69];
const MONO_BULL_RGB: Rgb = [224, 224, 224];
const MONO_BEAR_RGB: Rgb = [86, 86, 86];

function mixRgba(from: Rgb, to: Rgb, t: number, alpha: number): string {
  const r = Math.round(from[0] + (to[0] - from[0]) * t);
  const g = Math.round(from[1] + (to[1] - from[1]) * t);
  const b = Math.round(from[2] + (to[2] - from[2]) * t);
  return `rgba(${r},${g},${b},${alpha.toFixed(3)})`;
}

function drawRegistrationTicks(ctx: CanvasRenderingContext2D, l: number, t: number, r: number, b: number): void {
  const k = 7;
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(l + 0.5, t + k); ctx.lineTo(l + 0.5, t + 0.5); ctx.lineTo(l + k, t + 0.5);
  ctx.moveTo(r - k, t + 0.5); ctx.lineTo(r - 0.5, t + 0.5); ctx.lineTo(r - 0.5, t + k);
  ctx.moveTo(l + 0.5, b - k); ctx.lineTo(l + 0.5, b - 0.5); ctx.lineTo(l + k, b - 0.5);
  ctx.moveTo(r - k, b - 0.5); ctx.lineTo(r - 0.5, b - 0.5); ctx.lineTo(r - 0.5, b - k);
  ctx.stroke();
}

export function renderBootPhysicsFrame(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  state: BootPhysicsState,
): void {
  if (width < 120 || height < 80) return;
  ctx.clearRect(0, 0, width, height);

  const plotLeft = PAD_L;
  const plotRight = width - AXIS_W;
  const plotTop = PAD_T;
  const plotBottom = height - PAD_B;
  const plotH = Math.max(30, plotBottom - plotTop);
  const midY = plotTop + plotH * 0.52;
  const halfScaleY = plotH * 0.44;
  const toY = (norm: number) => midY - norm * halfScaleY;
  const toPrice = (norm: number) => state.basePrice + norm * (state.priceSpan * 0.5);

  const innerW = Math.max(24, Math.max(40, plotRight - plotLeft) - PAD_R * 2);
  const stepX = innerW / (CANDLE_COUNT - 1);
  const candleX = (i: number) => plotLeft + PAD_R + i * stepX;
  const bodyW = Math.max(3, Math.min(8, Math.floor(stepX * 0.48)));

  // Calibrated optical corner ticks & sparse darkroom grid
  drawRegistrationTicks(ctx, plotLeft, plotTop, plotRight, plotBottom);
  ctx.strokeStyle = 'rgba(255,255,255,0.032)';
  ctx.beginPath();
  for (let i = 0; i < CANDLE_COUNT; i += 4) {
    const x = Math.round(candleX(i)) + 0.5;
    ctx.moveTo(x, plotTop + 2); ctx.lineTo(x, plotBottom - 2);
  }
  for (const lv of LEVELS) {
    const y = Math.round(toY(lv)) + 0.5;
    ctx.moveTo(plotLeft + 2, y); ctx.lineTo(plotRight - 1, y);
  }
  ctx.stroke();

  // Dashed horizontal equilibrium baseline
  ctx.save();
  ctx.setLineDash([2, 4]);
  ctx.strokeStyle = 'rgba(255,255,255,0.095)';
  const eqY = Math.round(toY(0)) + 0.5;
  ctx.beginPath(); ctx.moveTo(plotLeft + 4, eqY); ctx.lineTo(plotRight - 2, eqY); ctx.stroke();
  ctx.restore();

  // Right price-axis divider + tabular labels
  const axisX = Math.round(plotRight) + 0.5;
  ctx.strokeStyle = 'rgba(255,255,255,0.085)';
  ctx.beginPath(); ctx.moveTo(axisX, plotTop); ctx.lineTo(axisX, plotBottom); ctx.stroke();
  ctx.font = '400 9px "JetBrains Mono", monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#4c4c4c';
  for (const lv of LEVELS) {
    const y = Math.round(toY(lv)) + 0.5;
    ctx.beginPath(); ctx.moveTo(axisX, y); ctx.lineTo(axisX + 3.5, y); ctx.stroke();
    ctx.fillText(toPrice(lv).toFixed(2), axisX + 8, y);
  }

  // Handshake vernier calibration scan beam (monochrome optical wash)
  if (state.scanActive && state.scanX >= 0 && state.scanX <= 1) {
    const sx = plotLeft + PAD_R + state.scanX * innerW;
    const grad = ctx.createLinearGradient(sx - 38, 0, sx, 0);
    grad.addColorStop(0, 'rgba(255,255,255,0)');
    grad.addColorStop(1, 'rgba(255,255,255,0.06)');
    ctx.fillStyle = grad;
    ctx.fillRect(Math.max(plotLeft, sx - 38), plotTop, Math.min(38, sx - plotLeft), plotH);
    ctx.strokeStyle = 'rgba(255,255,255,0.36)';
    ctx.beginPath(); ctx.moveTo(Math.round(sx) + 0.5, plotTop + 1); ctx.lineTo(Math.round(sx) + 0.5, plotBottom - 1); ctx.stroke();
  }

  // Spring-coupled equilibrium trace flexing live with candle midpoints
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.beginPath();
  for (let i = 0; i < CANDLE_COUNT; i++) {
    const c = state.candles[i];
    const x = candleX(i);
    const y = toY((c.o.y + c.c.y) * 0.5);
    if (i === 0) ctx.moveTo(x, y);
    else {
      const prev = state.candles[i - 1];
      const px = candleX(i - 1);
      const py = toY((prev.o.y + prev.c.y) * 0.5);
      ctx.quadraticCurveTo(px, py, (px + x) * 0.5, (py + y) * 0.5);
      if (i === CANDLE_COUNT - 1) ctx.lineTo(x, y);
    }
  }
  ctx.stroke();

  // Kinetic-energy tick-volume histogram ticks
  const volBaseY = plotBottom - 2;
  ctx.lineWidth = Math.max(1, Math.min(2, bodyW * 0.3));
  for (let i = 0; i < CANDLE_COUNT; i++) {
    const c = state.candles[i];
    const x = Math.round(candleX(i)) + 0.5;
    const isErrLast = state.stage === 'error' && i === CANDLE_COUNT - 1;
    ctx.strokeStyle = isErrLast
      ? 'rgba(242,54,69,0.55)'
      : mixRgba([255, 255, 255], c.bull ? BULL_RGB : BEAR_RGB, c.colorMix * 0.7, 0.11 + c.energy * 0.24);
    ctx.beginPath(); ctx.moveTo(x, volBaseY); ctx.lineTo(x, volBaseY - Math.max(1.5, c.energy * VOL_H)); ctx.stroke();
  }

  // Candlesticks (secondary-spring wicks + stiff-spring bodies)
  ctx.lineWidth = 1;
  for (let i = 0; i < CANDLE_COUNT; i++) {
    const c = state.candles[i];
    const cx = Math.round(candleX(i)) + 0.5;
    const yO = toY(c.o.y);
    const yC = toY(c.c.y);
    const bodyTop = Math.min(yO, yC);
    const bodyBot = Math.max(yO, yC);
    const liveBull = state.stage === 'error' && i === CANDLE_COUNT - 1 ? false : c.c.y >= c.o.y;
    const alpha = 0.58 + (i / (CANDLE_COUNT - 1)) * 0.38;

    ctx.strokeStyle = mixRgba(liveBull ? [164, 164, 164] : [108, 108, 108], liveBull ? BULL_RGB : BEAR_RGB, c.colorMix, alpha * 0.85);
    ctx.beginPath();
    ctx.moveTo(cx, Math.min(bodyTop, toY(c.h.y)));
    ctx.lineTo(cx, Math.max(bodyBot, toY(c.l.y)));
    ctx.stroke();

    ctx.fillStyle = mixRgba(liveBull ? MONO_BULL_RGB : MONO_BEAR_RGB, liveBull ? BULL_RGB : BEAR_RGB, c.colorMix, alpha);
    ctx.fillRect(Math.round(cx - bodyW / 2), bodyTop, bodyW, Math.max(1.25, bodyBot - bodyTop));
  }

  // Click liquidity shockwave rings
  for (const ring of state.rings) {
    const p = ring.age / ring.duration;
    ctx.strokeStyle = `rgba(255,255,255,${((1 - p) * 0.28).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(plotLeft + PAD_R + ring.xNorm * innerW, toY(ring.yNorm), 4 + p * 34, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Interactive hover crosshair reticle
  if (state.pointer.active) {
    const px = Math.round(plotLeft + PAD_R + state.pointer.xNorm * innerW) + 0.5;
    const py = Math.round(toY(state.pointer.yNorm)) + 0.5;
    ctx.save();
    ctx.setLineDash([2, 3]);
    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    ctx.beginPath();
    ctx.moveTo(px, plotTop + 1); ctx.lineTo(px, plotBottom - 1);
    ctx.moveTo(plotLeft + 1, py); ctx.lineTo(plotRight - 1, py);
    ctx.stroke();
    ctx.restore();
  }

  // Dotted live price line + magnetic spring-mounted right-axis pill
  const last = state.candles[CANDLE_COUNT - 1];
  const pillPy = Math.max(plotTop + 10, Math.min(plotBottom - 10, toY(state.pillY.y)));
  const isError = state.stage === 'error';
  const isReady = state.stage === 'ready';

  ctx.save();
  ctx.setLineDash([1.5, 3]);
  ctx.strokeStyle = isError ? 'rgba(242,54,69,0.55)' : isReady ? 'rgba(8,153,129,0.78)' : 'rgba(255,255,255,0.28)';
  ctx.beginPath();
  ctx.moveTo(candleX(CANDLE_COUNT - 1) + bodyW * 0.6, Math.round(pillPy) + 0.5);
  ctx.lineTo(plotRight, Math.round(pillPy) + 0.5);
  ctx.stroke();
  ctx.restore();

  const showTag = isReady || isError;
  const pillH = showTag ? 25 : 16;
  const pillTop = Math.round(pillPy - (showTag ? 9 : pillH / 2));
  ctx.fillStyle = isError ? '#f23645' : isReady ? '#089981' : mixRgba([38, 38, 38], BULL_RGB, last.colorMix * 0.85, 1);
  ctx.beginPath();
  ctx.roundRect(plotRight, pillTop, AXIS_W - 4, pillH, [0, 2, 2, 0]);
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.font = '500 9.5px "JetBrains Mono", monospace';
  ctx.fillText(toPrice(state.pillY.y).toFixed(2), plotRight + 7, pillTop + (showTag ? 9 : 8.5));
  if (showTag) {
    ctx.fillStyle = 'rgba(255,255,255,0.86)';
    ctx.font = '400 7.5px "JetBrains Mono", monospace';
    ctx.fillText(isError ? 'HALT' : 'LOCK', plotRight + 7, pillTop + 19);
  }
}
