import taviLogoUrl from '@/assets/tavi-logo.png';

export type CardAccentTone = 'bull' | 'bear' | 'neutral';

export const SHARE_CARD_W = 1200;
export const SHARE_CARD_H = 675;

let logoPromise: Promise<HTMLImageElement | null> | null = null;
let cachedLogoImg: HTMLImageElement | null = null;

export function getCachedTaviLogoImage(): HTMLImageElement | null {
  return cachedLogoImg;
}

/** Preloads and caches the official transparent Tavi emblem for crisp Canvas 2D compositing. */
export function loadTaviLogoImage(): Promise<HTMLImageElement | null> {
  if (typeof Image === 'undefined') return Promise.resolve(null);
  if (cachedLogoImg) return Promise.resolve(cachedLogoImg);
  if (!logoPromise) {
    logoPromise = new Promise((resolve) => {
      const img = new Image();
      img.onload = () => { cachedLogoImg = img; resolve(img); };
      img.onerror = () => resolve(null);
      img.src = taviLogoUrl;
    });
  }
  return logoPromise;
}

export function createHiDpiCanvas(w = SHARE_CARD_W, h = SHARE_CARD_H): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
} | null {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  return { canvas, ctx };
}

export function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number, y: number, w: number, h: number, r: number,
): void {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

/** Paints Tavi's soft-dark obsidian backdrop, directional glow, subtle emblem watermark, and inner frame. */
export function drawShareCardBackdrop(
  ctx: CanvasRenderingContext2D,
  w: number, h: number, tone: CardAccentTone,
  logoImg: HTMLImageElement | null,
): void {
  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, '#17171b');
  bg.addColorStop(0.52, '#111114');
  bg.addColorStop(1, '#0b0b0e');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  const glowColor = tone === 'bull'
    ? 'rgba(15, 179, 151, 0.14)'
    : tone === 'bear'
      ? 'rgba(242, 54, 69, 0.13)'
      : 'rgba(228, 228, 231, 0.07)';
  const rad1 = ctx.createRadialGradient(w * 0.2, h * 0.14, 16, w * 0.2, h * 0.14, w * 0.52);
  rad1.addColorStop(0, glowColor);
  rad1.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = rad1;
  ctx.fillRect(0, 0, w, h);

  const rad2 = ctx.createRadialGradient(w * 0.88, h * 0.9, 10, w * 0.88, h * 0.9, w * 0.44);
  rad2.addColorStop(0, 'rgba(255, 255, 255, 0.04)');
  rad2.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = rad2;
  ctx.fillRect(0, 0, w, h);

  // Subtle ambient Tavi emblem watermark
  if (logoImg && logoImg.naturalWidth > 0) {
    ctx.save();
    ctx.globalAlpha = 0.035;
    ctx.drawImage(logoImg, 240, 200, 320, 320);
    ctx.restore();
  }

  // Faint micro dot grid
  ctx.fillStyle = 'rgba(255, 255, 255, 0.025)';
  for (let gx = 48; gx < w - 36; gx += 40) {
    for (let gy = 48; gy < h - 36; gy += 40) ctx.fillRect(gx, gy, 1.5, 1.5);
  }

  drawRoundedRectPath(ctx, 18, 18, w - 36, h - 36, 20);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.085)';
  ctx.lineWidth = 1.25;
  ctx.stroke();
}

export function drawTaviCardHeader(
  ctx: CanvasRenderingContext2D,
  w: number,
  categoryLabel: string,
  rightTag: string,
  logoImg: HTMLImageElement | null,
): void {
  const x = 52;
  const y = 44;

  // Official Tavi logo inside a refined soft-dark emblem frame
  drawRoundedRectPath(ctx, x, y, 38, 38, 10);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.055)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.11)';
  ctx.lineWidth = 1;
  ctx.stroke();

  if (logoImg && logoImg.naturalWidth > 0) {
    ctx.save();
    ctx.shadowColor = 'rgba(255, 255, 255, 0.16)';
    ctx.shadowBlur = 8;
    ctx.drawImage(logoImg, x + 5, y + 6, 28, 28);
    ctx.restore();
  }

  ctx.fillStyle = '#fafafa';
  ctx.font = '700 20px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('T A V I', x + 50, y + 19.5);

  ctx.fillStyle = 'rgba(255, 255, 255, 0.15)';
  ctx.fillRect(x + 126, y + 9, 1.25, 20);

  ctx.fillStyle = '#a1a1aa';
  ctx.font = '600 12px "JetBrains Mono", monospace';
  ctx.fillText(categoryLabel.toUpperCase(), x + 142, y + 19.5);

  if (rightTag) {
    ctx.font = '600 12.5px "JetBrains Mono", monospace';
    const tw = ctx.measureText(rightTag).width + 26;
    drawRoundedRectPath(ctx, w - 52 - tw, y + 4, tw, 30, 8);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = '#e4e4e7';
    ctx.textAlign = 'right';
    ctx.fillText(rightTag, w - 52 - 13, y + 19.5);
    ctx.textAlign = 'left';
  }
}

export function drawShareCardFooter(
  ctx: CanvasRenderingContext2D,
  w: number, h: number, leftNote: string, rightTag: string,
): void {
  const yLine = h - 68;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.075)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(52, yLine);
  ctx.lineTo(w - 52, yLine);
  ctx.stroke();

  ctx.font = '500 12px "JetBrains Mono", monospace';
  ctx.fillStyle = '#71717a';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(leftNote, 52, h - 43);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#a1a1aa';
  ctx.fillText(rightTag, w - 52, h - 43);
  ctx.textAlign = 'left';
}

export function drawBentoStatTile(
  ctx: CanvasRenderingContext2D,
  x: number, y: number, w: number, h: number,
  label: string, value: string, sub?: string, valueColor = '#fafafa',
  barPct?: number, barColor = '#14d4b0',
): void {
  drawRoundedRectPath(ctx, x, y, w, h, 12);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.032)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = '#71717a';
  ctx.font = '600 10.5px Inter, -apple-system, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(label.toUpperCase(), x + 16, y + 13);

  if (barPct !== undefined) {
    const bw = 44;
    const bx = x + w - 16 - bw;
    drawRoundedRectPath(ctx, bx, y + 16, bw, 4, 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.fill();
    if (barPct > 0) {
      drawRoundedRectPath(ctx, bx, y + 16, Math.max(3, (bw * Math.min(100, barPct)) / 100), 4, 2);
      ctx.fillStyle = barColor;
      ctx.fill();
    }
  }

  ctx.fillStyle = valueColor;
  ctx.font = '600 22px "JetBrains Mono", monospace';
  ctx.fillText(value, x + 16, y + 32);

  if (sub) {
    ctx.fillStyle = '#a1a1aa';
    ctx.font = '500 11px "JetBrains Mono", monospace';
    ctx.fillText(sub, x + 16, y + h - 22);
  }
}
