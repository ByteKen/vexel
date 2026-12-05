import type { IChartApi } from 'lightweight-charts';
import type { SymbolCode, Timeframe } from '@/lib/market/market.types';

export interface CapturedChartPng {
  symbol: SymbolCode;
  timeframe: Timeframe;
  width: number;
  height: number;
  dataUrl: string;
}

type CaptureFn = () => CapturedChartPng | null;

let activeCapture: CaptureFn | null = null;

export function registerChartSnapshotter(fn: CaptureFn | null): () => void {
  activeCapture = fn;
  return () => {
    if (activeCapture === fn) activeCapture = null;
  };
}

export function captureActiveChartPng(): CapturedChartPng | null {
  return activeCapture ? activeCapture() : null;
}

/**
 * Composites lightweight-charts v5 GPU screenshot (candles + indicators + ISeriesPrimitive drawings)
 * over the exact VEXEL monochrome vertical gradient (#202020 -> #121212) and subtle watermark.
 */
export function renderChartPng(
  chart: IChartApi,
  symbol: SymbolCode,
  timeframe: Timeframe,
): CapturedChartPng | null {
  try {
    const raw = chart.takeScreenshot();
    const w = raw.width;
    const h = raw.height;
    if (w <= 0 || h <= 0) return null;

    const out = document.createElement('canvas');
    out.width = w;
    out.height = h;
    const ctx = out.getContext('2d');
    if (!ctx) return null;

    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#202020');
    grad.addColorStop(1, '#121212');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
    ctx.font = `600 ${Math.round(Math.min(w, h) * 0.09)}px Inter, system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${symbol}, ${timeframe.replace('m', '')}`, w / 2, h / 2);
    ctx.restore();

    ctx.drawImage(raw, 0, 0);

    // Subtle top-left badge identifying the snapshot for vision agents
    ctx.save();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.72)';
    ctx.fillRect(10, 10, 198, 22);
    ctx.fillStyle = '#e5e5e5';
    ctx.font = '600 11px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(`VEXEL · ${symbol} · ${timeframe} · MT5`, 18, 21);
    ctx.restore();

    return { symbol, timeframe, width: w, height: h, dataUrl: out.toDataURL('image/png') };
  } catch {
    return null;
  }
}
