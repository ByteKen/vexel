import { useEffect, useRef } from 'react';
import { cn } from '@/lib/utils';

export type BootSplashStage = 'welcome' | 'idle' | 'detecting' | 'locate' | 'launching' | 'handshake' | 'ready' | 'error';

interface BootLiquidCanvasProps {
  stage: BootSplashStage;
  className?: string;
}

interface Palette {
  base: [number, number, number];
  deep: [number, number, number];
  mid: [number, number, number];
  bright: [number, number, number];
  accent: [number, number, number];
}

const DEFAULT_PALETTE: Palette = {
  base: [4, 7, 15],
  deep: [12, 27, 74],
  mid: [27, 79, 214],
  bright: [56, 189, 248],
  accent: [99, 64, 219],
};

const READY_PALETTE: Palette = {
  base: [4, 10, 14],
  deep: [10, 44, 58],
  mid: [14, 134, 156],
  bright: [45, 224, 178],
  accent: [56, 189, 248],
};

const ERROR_PALETTE: Palette = {
  base: [10, 5, 8],
  deep: [48, 12, 24],
  mid: [148, 28, 56],
  bright: [244, 92, 114],
  accent: [124, 45, 118],
};

function targetPalette(stage: BootSplashStage): Palette {
  if (stage === 'ready') return READY_PALETTE;
  if (stage === 'error') return ERROR_PALETTE;
  return DEFAULT_PALETTE;
}

function lerp3(cur: [number, number, number], dst: [number, number, number], a: number): void {
  cur[0] += (dst[0] - cur[0]) * a;
  cur[1] += (dst[1] - cur[1]) * a;
  cur[2] += (dst[2] - cur[2]) * a;
}

function clonePalette(p: Palette): Palette {
  return { base: [...p.base], deep: [...p.deep], mid: [...p.mid], bright: [...p.bright], accent: [...p.accent] };
}

/**
 * Domain-warped liquid fluid abstract gradient rendered via a lightweight offscreen
 * Canvas2D field (120×74) upscaled smoothly for silky 60fps visuals across all desktop WebViews.
 */
export function BootLiquidCanvas({ stage, className }: BootLiquidCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<BootSplashStage>(stage);
  stageRef.current = stage;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    const FW = 120;
    const FH = 74;
    const field = document.createElement('canvas');
    field.width = FW;
    field.height = FH;
    const fctx = field.getContext('2d', { alpha: false });
    if (!fctx) return;
    const img = fctx.createImageData(FW, FH);
    const data = img.data;

    const cur = clonePalette(targetPalette(stageRef.current));
    const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    let mx = 0, my = 0, tx = 0, ty = 0;

    const onMove = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return;
      tx = ((e.clientX - r.left) / r.width - 0.5) * 0.45;
      ty = ((e.clientY - r.top) / r.height - 0.5) * 0.45;
    };
    window.addEventListener('pointermove', onMove, { passive: true });

    const resize = () => {
      const r = canvas.getBoundingClientRect();
      canvas.width = Math.max(1, Math.round(r.width * 0.6));
      canvas.height = Math.max(1, Math.round(r.height * 0.6));
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    const drawField = (t: number) => {
      const tgt = targetPalette(stageRef.current);
      lerp3(cur.base, tgt.base, 0.04);
      lerp3(cur.deep, tgt.deep, 0.04);
      lerp3(cur.mid, tgt.mid, 0.04);
      lerp3(cur.bright, tgt.bright, 0.04);
      lerp3(cur.accent, tgt.accent, 0.04);
      mx += (tx - mx) * 0.035;
      my += (ty - my) * 0.035;

      let p = 0;
      for (let y = 0; y < FH; y += 1) {
        const v0 = (y / (FH - 1)) * 2 - 1;
        const v = v0 + my;
        for (let x = 0; x < FW; x += 1) {
          const u0 = (x / (FW - 1)) * 2 - 1;
          const u = u0 * 1.45 + mx;

          // Two-octave domain-warped liquid flow
          const qx = Math.sin(u * 1.55 + t * 0.34) + Math.cos(v * 1.85 - t * 0.28);
          const qy = Math.cos(u * 1.4 - t * 0.25) - Math.sin(v * 2.05 + t * 0.36);

          const rx = Math.sin((u + 0.52 * qx) * 2.05 - t * 0.31) + Math.cos((v + 0.52 * qy) * 1.75 + t * 0.23);
          const ry = Math.cos((u + 0.48 * qy) * 1.85 + t * 0.27) + Math.sin((v - 0.48 * qx) * 2.15 - t * 0.24);

          const flow = 0.5 + 0.5 * Math.sin((u + 0.62 * rx) * 1.85 + (v + 0.62 * ry) * 1.65 + t * 0.19);
          const fold = Math.max(0, 1 - Math.abs(rx * 0.42 - ry * 0.38));
          const silk = fold * fold * fold;
          const violetMix = 0.5 + 0.5 * Math.sin(qx * 1.15 - ry * 0.95 + t * 0.14);

          // Soft dark radial vignette so edges dissolve smoothly into obsidian chrome
          const dist2 = u0 * u0 * 0.72 + v0 * v0 * 0.88;
          const vig = Math.max(0.18, Math.min(1.06, 1.08 - dist2 * 0.58));

          const wDeep = Math.min(1, flow * 1.25);
          const wMid = Math.max(0, Math.min(1, (flow - 0.22) * 1.35));
          const wBright = Math.min(1, silk * 0.72 + Math.max(0, flow - 0.72) * 1.1);
          const wAccent = violetMix * wMid * 0.42;

          let r = cur.base[0] + (cur.deep[0] - cur.base[0]) * wDeep;
          let g = cur.base[1] + (cur.deep[1] - cur.base[1]) * wDeep;
          let b = cur.base[2] + (cur.deep[2] - cur.base[2]) * wDeep;

          r += (cur.mid[0] - r) * wMid * 0.78;
          g += (cur.mid[1] - g) * wMid * 0.78;
          b += (cur.mid[2] - b) * wMid * 0.78;

          r += (cur.accent[0] - r) * wAccent;
          g += (cur.accent[1] - g) * wAccent;
          b += (cur.accent[2] - b) * wAccent;

          r += (cur.bright[0] - r) * wBright * 0.62;
          g += (cur.bright[1] - g) * wBright * 0.62;
          b += (cur.bright[2] - b) * wBright * 0.62;

          data[p] = Math.min(255, Math.max(0, r * vig));
          data[p + 1] = Math.min(255, Math.max(0, g * vig));
          data[p + 2] = Math.min(255, Math.max(0, b * vig));
          data[p + 3] = 255;
          p += 4;
        }
      }
      fctx.putImageData(img, 0, 0);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(field, 0, 0, canvas.width, canvas.height);
    };

    let rafId = 0;
    const t0 = performance.now();
    if (reduced) {
      drawField(2.4);
    } else {
      const loop = (now: number) => {
        drawField((now - t0) * 0.001 + 1.8);
        rafId = window.requestAnimationFrame(loop);
      };
      rafId = window.requestAnimationFrame(loop);
    }

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', onMove);
      ro.disconnect();
    };
  }, []);

  return (
    <div className={cn('pointer-events-none absolute inset-0 overflow-hidden bg-[#04070f]', className)}>
      <canvas ref={canvasRef} className="h-full w-full scale-[1.08] blur-[14px] saturate-[1.16]" />
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 74% 68% at 50% 46%, rgba(4,7,15,0.12) 0%, rgba(4,7,15,0.62) 72%, rgba(4,6,11,0.92) 100%)',
        }}
      />
    </div>
  );
}
