import { useChartAppearanceStore } from '@/stores/chart-appearance-state';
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
 * over the exact Vexel monochrome vertical gradient (#202020 -> #121212) and subtle watermark.
 */
export function renderChartPng(
  chart: IChartApi,
  symbol: SymbolCode,
  timeframe: Timeframe,
): CapturedChartPng | null {
  try {
    // addTopLayer=true includes zOrder:'top' ISeriesPrimitive layers (drawings, volume label);
    // live price badge renders on the base price-axis canvas ('normal') so it is always included below crosshair.
    // includeCrosshair=false keeps the snapshot free of transient cursor lines.
    const raw = chart.takeScreenshot(true, false);
    if (raw.width <= 0 || raw.height <= 0) return null;
    const scale = raw.width > 1280 ? 1280 / raw.width : 1;
    const w = Math.max(1, Math.round(raw.width * scale));
    const h = Math.max(1, Math.round(raw.height * scale));

    const out = document.createElement('canvas');
    out.width = w;
    out.height = h;
    const ctx = out.getContext('2d');
    if (!ctx) return null;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    const appearance = useChartAppearanceStore.getState().appearance;
    if (appearance.bgType === 'solid') {
      ctx.fillStyle = appearance.bgTop;
    } else {
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, appearance.bgTop);
      grad.addColorStop(1, appearance.bgBottom);
      ctx.fillStyle = grad;
    }
    ctx.fillRect(0, 0, w, h);

    if (appearance.showWatermark) {
      ctx.save();
      ctx.fillStyle = appearance.watermarkColor;
      ctx.font = `600 ${Math.round(Math.min(w, h) * 0.09)}px Inter, system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${symbol}, ${timeframe.replace('m', '')}`, w / 2, h / 2);
      ctx.restore();
    }

    ctx.drawImage(raw, 0, 0, w, h);

    // Subtle top-left badge identifying the snapshot for vision agents
    ctx.save();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.72)';
    ctx.fillRect(10, 10, 198, 22);
    ctx.fillStyle = '#e5e5e5';
    ctx.font = '600 11px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(`Vexel · ${symbol} · ${timeframe} · MT5`, 18, 21);
    ctx.restore();

    return { symbol, timeframe, width: w, height: h, dataUrl: out.toDataURL('image/png') };
  } catch {
    return null;
  }
}
