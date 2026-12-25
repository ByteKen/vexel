import { AUTOSCALE_EASE_TAU_MS, easeAutoscaleBounds } from './chart-physics-utils';
import type { AutoscaleInfo, IPriceScaleApi, ISeriesApi } from 'lightweight-charts';
import type { PriceBounds } from './chart-physics-utils';

export interface AutoscaleGlideController {
  readonly active: boolean;
  step: (dtMs: number, xMoved: boolean) => boolean;
  dispose: () => void;
}

/**
 * Installs a gliding `autoscaleInfoProvider` on `series` so vertical price-axis rescaling eases
 * smoothly during pan/zoom while keeping native `autoScale: true` and margins intact.
 */
export function attachAutoscaleGlide(
  series: ISeriesApi<'Candlestick'>,
  priceScale: IPriceScaleApi,
  prefersReducedMotion: () => boolean,
  onNeedsFrame: () => void,
): AutoscaleGlideController {
  let current: PriceBounds | null = null;
  let target: PriceBounds | null = null;
  let gliding = false;

  series.applyOptions({
    autoscaleInfoProvider: (original: () => AutoscaleInfo | null) => {
      const res = original();
      if (!res?.priceRange) return res;
      const next: PriceBounds = { minValue: res.priceRange.minValue, maxValue: res.priceRange.maxValue };
      if (prefersReducedMotion() || priceScale.options().autoScale === false || !current) {
        current = next;
        target = next;
        gliding = false;
        return res;
      }
      const span = Math.max(1e-7, next.maxValue - next.minValue);
      const midCur = (current.minValue + current.maxValue) * 0.5;
      const midNext = (next.minValue + next.maxValue) * 0.5;
      if (Math.abs(midNext - midCur) / Math.max(Math.abs(midNext), span, 1e-6) > 0.35) {
        current = next;
        target = next;
        gliding = false;
        return res;
      }
      target = next;
      const eps = Math.max(1e-7, span * 0.0005);
      if (Math.max(Math.abs(next.minValue - current.minValue), Math.abs(next.maxValue - current.maxValue)) > eps) {
        gliding = true;
        onNeedsFrame();
      }
      return { ...res, priceRange: { minValue: current.minValue, maxValue: current.maxValue } };
    },
  });

  return {
    get active() { return gliding; },
    step(dtMs, xMoved) {
      if (!gliding) return false;
      if (priceScale.options().autoScale === false || !target) {
        gliding = false;
        current = null;
        return false;
      }
      const stepped = easeAutoscaleBounds(current, target, dtMs, AUTOSCALE_EASE_TAU_MS);
      current = stepped.bounds;
      gliding = !stepped.settled;
      if (!xMoved) series.applyOptions({});
      return true;
    },
    dispose() {
      gliding = false;
      current = null;
      target = null;
      try { series.applyOptions({ autoscaleInfoProvider: undefined }); } catch { /* disposed */ }
    },
  };
}
