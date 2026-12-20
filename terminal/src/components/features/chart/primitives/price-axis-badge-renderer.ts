import { CHART_THEME } from '@/constants/chart-theme';
import type { ISeriesApi } from 'lightweight-charts';

export interface PriceAxisBadgeState {
  price: number;
  priceText: string;
  countdownText: string;
  color: string;
}

const AXIS_FONT_SIZE = 12;
const TICK_LENGTH = 5;
const BORDER_SIZE = 1;
const PAD_H = (AXIS_FONT_SIZE / 12) * TICK_LENGTH;
const TEXT_X = Math.round(BORDER_SIZE + TICK_LENGTH + PAD_H);
const PRICE_ROW_H = 18;
const TIMER_ROW_H = 14;
const BOTTOM_PAD = 3;
const CROSSHAIR_PILL_H = 19;

export function priceBadgeEquals(
  a: PriceAxisBadgeState | null,
  b: PriceAxisBadgeState | null,
): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.price === b.price &&
    a.priceText === b.priceText &&
    a.countdownText === b.countdownText &&
    a.color === b.color
  );
}

/**
 * Draws a single seamless TradingView-style two-line pill (live price + next-candle countdown)
 * directly on lightweight-charts' top right price-axis canvas, prioritized above position/order labels.
 */
export function renderPriceAxisBadge(
  ctx: CanvasRenderingContext2D,
  mediaWidth: number,
  mediaHeight: number,
  series: ISeriesApi<'Candlestick'>,
  badge: PriceAxisBadgeState | null,
  crosshairY: number | null = null,
  precision = 2,
): void {
  if (mediaWidth < 24 || mediaHeight < 20) return;

  let liveTop = Infinity;
  let liveBottom = -Infinity;

  if (badge) {
    const rawY = series.priceToCoordinate(badge.price);
    if (rawY !== null) {
      const y = Number(rawY);
      if (Number.isFinite(y) && y >= -16 && y <= mediaHeight + 16) {
        const hasTimer = badge.countdownText.length > 0;
        ctx.save();
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';

        ctx.font = '500 12px "JetBrains Mono", monospace';
        const priceW = Math.ceil(ctx.measureText(badge.priceText).width);

        let timerW = 0;
        if (hasTimer) {
          ctx.font = '400 10.5px "JetBrains Mono", monospace';
          timerW = Math.ceil(ctx.measureText(badge.countdownText).width);
        }

        const contentW = Math.max(priceW, timerW);
        const pillW = Math.min(mediaWidth - 2, Math.ceil(TEXT_X + contentW + PAD_H + 1));
        const pillH = hasTimer ? PRICE_ROW_H + TIMER_ROW_H + BOTTOM_PAD : PRICE_ROW_H + 3;
        // Center the top price row vertically on the live price coordinate so the dotted line aligns cleanly
        const pillTop = Math.round(y - (hasTimer ? PRICE_ROW_H / 2 + 0.5 : pillH / 2));
        liveTop = pillTop;
        liveBottom = pillTop + pillH;

        // Subtle dark border separates the live candle pill from neighboring axis tick marks and labels
        ctx.fillStyle = badge.color;
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.82)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(0, pillTop, pillW, pillH, [0, 2, 2, 0]);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#ffffff';
        ctx.font = '500 12px "JetBrains Mono", monospace';
        ctx.fillText(badge.priceText, TEXT_X, pillTop + (hasTimer ? PRICE_ROW_H / 2 + 1 : pillH / 2 + 0.5));

        if (hasTimer) {
          ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
          ctx.font = '400 10.5px "JetBrains Mono", monospace';
          ctx.fillText(badge.countdownText, TEXT_X, pillTop + PRICE_ROW_H + TIMER_ROW_H / 2 + 0.5);
        }
        ctx.restore();
      }
    }
  }

  // Re-draw crosshair price badge on top whenever it overlaps the live candle pill so cursor price stays prioritized
  if (crosshairY === null || !Number.isFinite(crosshairY) || crosshairY < 0 || crosshairY > mediaHeight) return;
  const chTop = Math.round(crosshairY - CROSSHAIR_PILL_H / 2);
  const chBottom = chTop + CROSSHAIR_PILL_H;
  if (chBottom < liveTop - 2 || chTop > liveBottom + 2) return;

  const rawPrice = series.coordinateToPrice(crosshairY);
  if (rawPrice === null || !Number.isFinite(Number(rawPrice))) return;
  const text = Number(rawPrice).toFixed(precision);

  ctx.save();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = '500 12px "JetBrains Mono", monospace';
  const textW = Math.ceil(ctx.measureText(text).width);
  const pillW = Math.min(mediaWidth - 1, Math.ceil(TEXT_X + textW + PAD_H + 2));

  ctx.fillStyle = CHART_THEME.crosshairLabelBg;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(0, chTop, pillW, CROSSHAIR_PILL_H, [0, 2, 2, 0]);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = CHART_THEME.crosshairLabelText;
  ctx.fillText(text, TEXT_X, chTop + CROSSHAIR_PILL_H / 2 + 0.5);
  ctx.restore();
}
